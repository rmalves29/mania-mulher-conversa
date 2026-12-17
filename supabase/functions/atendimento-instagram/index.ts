// Instagram (API do Instagram com login do Instagram) no sistema de atendimento.
// Ações (com login): auth_url (admin), importar (admin), enviar (equipe).
// Rotas públicas: /callback (volta do login do Instagram) e ?acao=webhook (directs repassados pelo webhook do Cartzy,
// que é o endereço cadastrado no app da Meta; a assinatura da Meta é conferida aqui também).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { apagarConexao } from "../_shared/apagar-conexao.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const APP_ID = Deno.env.get("INSTAGRAM_APP_ID") || "4507736992849395"; // app OrderZap-IG (Meta 964378056246313)
const APP_SECRET = Deno.env.get("INSTAGRAM_APP_SECRET") || "";
const SEGREDOS_ASSINATURA = [Deno.env.get("INSTAGRAM_APP_SECRET"), Deno.env.get("META_APP_SECRET")].filter(Boolean) as string[];
// Endereço público fixo: o retorno do login precisa ser idêntico no pedido e na troca do código.
const FUNCAO = "https://letaopgwhwniovmwehfm.supabase.co/functions/v1/atendimento-instagram";
const REDIRECT = `${FUNCAO}/callback`;
const GRAPH = "https://graph.instagram.com/v21.0";
const BUCKET = "atendimento-midias";
const APP_PADRAO = "https://mania-mulher-conversa.lovable.app";

// ---------- utilidades ----------
async function graph(path: string, token: string, init: { method?: string; body?: unknown } = {}) {
  const url = path.startsWith("http") ? path : `${GRAPH}${path}`;
  const res = await fetch(url, {
    method: init.method || "GET",
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) throw new Error(`Instagram ${res.status}: ${data?.error?.message || JSON.stringify(data).slice(0, 200)}`);
  return data;
}

async function hmacHex(segredo: string, corpo: string) {
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const assinatura = await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(corpo));
  return Array.from(new Uint8Array(assinatura)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function assinaturaValida(corpo: string, cabecalho: string | null) {
  if (!cabecalho?.startsWith("sha256=")) return false;
  const recebida = cabecalho.slice(7).toLowerCase();
  for (const s of SEGREDOS_ASSINATURA) if (recebida === await hmacHex(s, corpo)) return true;
  return false;
}

async function lerToken(conexaoId: string) {
  const { data } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", `instagram:${conexaoId}`).maybeSingle();
  const v = data?.valor as { token?: string; expira_em?: string } | null;
  if (!v?.token) throw new Error("Instagram sem token. Conecte de novo no Admin.");
  // Token de longa duração vale 60 dias: renova quando faltar menos de 10.
  if (v.expira_em && new Date(v.expira_em).getTime() - Date.now() < 10 * 864e5) {
    try {
      const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(v.token)}`).then((x) => x.json());
      if (r?.access_token) {
        const novo = { ...v, token: r.access_token, expira_em: new Date(Date.now() + Number(r.expires_in || 5184000) * 1000).toISOString() };
        await db.from("atendimento_integracoes_tokens").upsert({ chave: `instagram:${conexaoId}`, valor: novo, atualizado_em: new Date().toISOString() });
        return novo.token as string;
      }
    } catch (e) { console.warn("[instagram] renovar token", e instanceof Error ? e.message : e); }
  }
  return v.token;
}

function tipoDoAnexo(t: string) {
  const x = String(t || "").toLowerCase();
  if (x.includes("image") || x === "story_mention" || x === "sticker") return { tipo: "imagem", rotulo: "[Foto]" };
  if (x.includes("audio")) return { tipo: "audio", rotulo: "[Áudio]" };
  if (x.includes("video") || x === "reel" || x === "ig_reel") return { tipo: "video", rotulo: "[Vídeo]" };
  if (x.includes("pdf") || x.includes("application/") || x === "file") return { tipo: "documento", rotulo: "[Documento]" };
  return { tipo: "texto", rotulo: "[Anexo]" };
}

// Anexo vindo da API de conversas (importação): image_data, video_data, audio pelo mime_type, arquivo.
function anexoDaApi(a: any) {
  const mime = String(a?.mime_type || "").toLowerCase();
  const url = a?.image_data?.url || a?.video_data?.url || a?.file_url || a?.url || a?.payload?.url;
  const type = a?.image_data ? "image" : a?.video_data ? (mime.startsWith("audio") ? "audio" : "video") : mime || (url ? "file" : "desconhecido");
  return { type, payload: { url } };
}

// Texto de mensagens sem texto: post/reels compartilhado, resposta ou menção a story.
function textoEspecial(m: any): string | null {
  const share = m?.shares?.data?.[0];
  if (share) return `[Publicação compartilhada]${share.link ? " " + share.link : ""}${share.name ? " – " + share.name : ""}`;
  if (m?.story?.reply_to) return `[Respondeu ao seu story]${m.story.reply_to.link ? " " + m.story.reply_to.link : ""}`;
  if (m?.story?.mention) return `[Mencionou você no story]${m.story.mention.link ? " " + m.story.mention.link : ""}`;
  if (m?.is_unsupported) return "[Mensagem não suportada pela API do Instagram]";
  return null;
}

async function guardarMidia(url: string, conversaId: string, mensagemId: string) {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const mime = (r.headers.get("content-type") || "application/octet-stream").split(";")[0];
    const ext = (mime.split("/")[1] || "bin").replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
    const caminho = `${conversaId}/${mensagemId}.${ext}`;
    const { error } = await db.storage.from(BUCKET).upload(caminho, new Uint8Array(await r.arrayBuffer()), { contentType: mime, upsert: true });
    return error ? null : caminho;
  } catch { return null; }
}

// Perfil de quem mandou (nome, @ e foto). A API só libera para quem já conversou com a conta.
async function perfil(igsid: string, token: string) {
  try {
    const p = await graph(`/${igsid}?fields=name,username,profile_pic`, token);
    return { nome: p.name || p.username || null, usuario: p.username || null, foto: p.profile_pic || null };
  } catch { return { nome: null, usuario: null, foto: null }; }
}

type Recebida = {
  igsid: string; mid: string; texto: string | null; anexos: Array<{ type: string; payload?: { url?: string } }>;
  quando: string; deMim: boolean; historico: boolean; usuario?: string | null; nome?: string | null;
};

/** Grava uma mensagem de direct (ao vivo ou importada), criando contato, conversa e atendimento como no WhatsApp. */
async function gravar(conexao: { id: string; atendente_fixo_id: string | null }, token: string, m: Recebida) {
  // Contato pelo ID do Instagram
  let { data: contato } = await db.from("atendimento_contatos").select("*").eq("instagram_id", m.igsid).limit(1).maybeSingle();
  if (!contato) {
    const pf = await perfil(m.igsid, token);
    const p = { nome: pf.nome || m.nome || m.usuario, usuario: pf.usuario || m.usuario, foto: pf.foto };
    const { data: novo, error } = await db.from("atendimento_contatos").insert({
      instagram_id: m.igsid, instagram_usuario: p.usuario ? `@${String(p.usuario).replace(/^@/, "")}` : null,
      nome: p.nome || (p.usuario ? `@${p.usuario}` : "Cliente do Instagram"), foto_url: p.foto, foto_atualizada_em: p.foto ? new Date().toISOString() : null,
    }).select("*").single();
    if (error) throw error;
    contato = novo;
  } else if (!contato.foto_url && !contato.foto_atualizada_em) {
    // Contato antigo sem foto: tenta uma vez trazer foto e nome do perfil
    const pf = await perfil(m.igsid, token);
    const agora = new Date().toISOString();
    await db.from("atendimento_contatos").update({ foto_url: pf.foto || null, foto_atualizada_em: agora, nome: pf.nome || contato.nome }).eq("id", contato.id);
    contato.foto_url = pf.foto || null;
    contato.foto_atualizada_em = agora;
  }

  // Conversa
  let { data: conversa } = await db.from("atendimento_conversas").select("*").eq("contato_id", contato.id).eq("conexao_id", conexao.id).maybeSingle();
  if (!conversa) {
    const { data: nova, error } = await db.from("atendimento_conversas").insert({
      contato_id: contato.id, conexao_id: conexao.id, atendente_id: conexao.atendente_fixo_id, status: "novo",
    }).select("*").single();
    if (error?.code === "23505") {
      conversa = (await db.from("atendimento_conversas").select("*").eq("contato_id", contato.id).eq("conexao_id", conexao.id).single()).data;
    } else if (error) throw error;
    else conversa = nova;
  }

  // Sem duplicar (o eco da mensagem que o próprio sistema enviou também chega aqui)
  const anexo = m.anexos?.[0];
  const ta = anexo ? tipoDoAnexo(anexo.type) : { tipo: "texto", rotulo: "" };
  const { data: ja } = await db.from("atendimento_mensagens").select("id, texto, tipo, midia_url").eq("conversa_id", conversa.id).eq("id_externo", m.mid).maybeSingle();
  if (ja) {
    // Importação de novo: conserta o que antes ficou como "[Mensagem]" ou mídia sem arquivo.
    const generico = ["[Mensagem]", "[Documento]", "[Anexo]", "[Foto]", "[Vídeo]", "[Áudio]"].includes(String(ja.texto));
    if (generico && (m.texto || anexo)) {
      const patch: Record<string, unknown> = { tipo: ta.tipo, texto: m.texto || ta.rotulo || ja.texto };
      if (!ja.midia_url && anexo?.payload?.url) patch.midia_url = await guardarMidia(anexo.payload.url, conversa.id, ja.id);
      await db.from("atendimento_mensagens").update(patch).eq("id", ja.id);
    }
    return { duplicada: true };
  }
  const { data: gravada, error: eMsg } = await db.from("atendimento_mensagens").insert({
    conversa_id: conversa.id, id_externo: m.mid, direcao: m.deMim ? "atendente" : "cliente", autor_id: m.deMim ? conversa.atendente_id : null,
    origem: m.deMim ? "celular" : "sistema", tipo: ta.tipo, texto: m.texto || ta.rotulo || "[Mensagem]", enviada_em: m.quando,
  }).select("id").single();
  if (eMsg) { if (String(eMsg.message).includes("duplicate")) return { duplicada: true }; throw eMsg; }
  if (anexo?.payload?.url && gravada) {
    const caminho = await guardarMidia(anexo.payload.url, conversa.id, gravada.id);
    if (caminho) await db.from("atendimento_mensagens").update({ midia_url: caminho }).eq("id", gravada.id);
  }

  // Estado da conversa (mesma regra do WhatsApp)
  if (m.historico) {
    if (!conversa.ultima_mensagem_em || m.quando > conversa.ultima_mensagem_em) {
      const recente = Date.now() - new Date(m.quando).getTime() < 24 * 3600 * 1000;
      const esperando = !m.deMim && recente;
      await db.from("atendimento_conversas").update({
        ultima_mensagem_em: m.quando, ultima_mensagem_direcao: m.deMim ? "atendente" : "cliente",
        aguardando_resposta_desde: esperando ? m.quando : null,
        status: esperando ? "novo" : m.deMim && recente ? "aguardando_cliente" : "finalizado",
      }).eq("id", conversa.id);
      if (esperando) {
        const { data: aberto } = await db.from("atendimento_atendimentos").select("id").eq("conversa_id", conversa.id).is("finalizado_em", null).limit(1).maybeSingle();
        if (!aberto) await db.from("atendimento_atendimentos").insert({ conversa_id: conversa.id, atendente_id: conversa.atendente_id, iniciado_em: m.quando });
      }
      conversa.ultima_mensagem_em = m.quando;
    }
    return { ok: true };
  }
  if (!m.deMim) {
    const { data: aberto } = await db.from("atendimento_atendimentos").select("id").eq("conversa_id", conversa.id).is("finalizado_em", null).limit(1).maybeSingle();
    if (!aberto) await db.from("atendimento_atendimentos").insert({ conversa_id: conversa.id, atendente_id: conversa.atendente_id, iniciado_em: m.quando });
    await db.from("atendimento_conversas").update({
      ultima_mensagem_em: m.quando, ultima_mensagem_direcao: "cliente",
      aguardando_resposta_desde: conversa.aguardando_resposta_desde || m.quando,
      status: conversa.status === "finalizado" ? "novo" : conversa.status === "aguardando_cliente" ? "em_atendimento" : conversa.status,
    }).eq("id", conversa.id);
  } else {
    const { data: aberto } = await db.from("atendimento_atendimentos").select("id, primeira_resposta_em").eq("conversa_id", conversa.id).is("finalizado_em", null).limit(1).maybeSingle();
    if (aberto && !aberto.primeira_resposta_em) await db.from("atendimento_atendimentos").update({ primeira_resposta_em: m.quando }).eq("id", aberto.id);
    await db.from("atendimento_conversas").update({
      ultima_mensagem_em: m.quando, ultima_mensagem_direcao: "atendente", aguardando_resposta_desde: null,
      status: conversa.status === "finalizado" ? "finalizado" : "aguardando_cliente",
    }).eq("id", conversa.id);
  }
  return { ok: true };
}

// ---------- rotas públicas ----------
async function callback(url: URL) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") || "";
  const { data: st } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", "instagram_state").maybeSingle();
  const salvo = st?.valor as { state?: string; volta?: string } | null;
  const volta = salvo?.volta || APP_PADRAO;
  const ir = (q: string) => Response.redirect(`${volta}/admin?ig=${q}`, 302);
  if (!code || !salvo?.state || salvo.state !== state) return ir("erro");
  try {
    const form = new URLSearchParams({ client_id: APP_ID, client_secret: APP_SECRET, grant_type: "authorization_code", redirect_uri: REDIRECT, code: code.replace(/#_$/, "") });
    const curto = await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body: form }).then((r) => r.json());
    const tk = curto?.access_token || curto?.data?.[0]?.access_token;
    if (!tk) {
      // Diagnóstico sem expor o segredo: impressão digital (igual à do painel de Secrets) e se a Meta aceita o par ID + segredo.
      const dig = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(APP_SECRET)))).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 8);
      const teste = await fetch(`https://graph.facebook.com/oauth/access_token?client_id=${APP_ID}&client_secret=${encodeURIComponent(APP_SECRET)}&grant_type=client_credentials`).then((r) => r.json()).catch(() => ({}));
      throw new Error(`troca do código (segredo ${dig}…, par ID+segredo ${teste?.access_token ? "aceito" : "recusado: " + JSON.stringify(teste?.error?.message || teste).slice(0, 120)}): ${JSON.stringify(curto).slice(0, 200)}`);
    }
    const longo = await fetch(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(APP_SECRET)}&access_token=${encodeURIComponent(tk)}`).then((r) => r.json());
    const token = longo?.access_token || tk;
    const eu = await graph("/me?fields=user_id,username,name,profile_picture_url", token);
    const contaId = String(eu.user_id || eu.id);

    // Conexão (uma por conta do Instagram)
    let { data: conexao } = await db.from("atendimento_conexoes").select("id").eq("canal", "instagram").eq("identificador", contaId).maybeSingle();
    if (!conexao) {
      const { data: nova, error } = await db.from("atendimento_conexoes").insert({
        canal: "instagram", nome: eu.username ? `@${eu.username}` : "Instagram", identificador: contaId, status: "conectado",
      }).select("id").single();
      if (error) throw error;
      conexao = nova;
    } else {
      await db.from("atendimento_conexoes").update({ status: "conectado", nome: eu.username ? `@${eu.username}` : "Instagram" }).eq("id", conexao.id);
    }
    await db.from("atendimento_integracoes_tokens").upsert({
      chave: `instagram:${conexao.id}`, atualizado_em: new Date().toISOString(),
      valor: { token, user_id: contaId, usuario: eu.username || null, expira_em: new Date(Date.now() + Number(longo?.expires_in || 5184000) * 1000).toISOString() },
    });
    await db.from("atendimento_integracoes_tokens").delete().eq("chave", "instagram_state");
    // Inscreve a conta para receber directs. Mantém comentários e comentários de live, que o Cartzy usa.
    try {
      await graph(`/me/subscribed_apps?subscribed_fields=comments,live_comments,messages`, token, { method: "POST" });
    } catch (e) { console.warn("[instagram] subscribed_apps", e instanceof Error ? e.message : e); }
    return ir("conectado");
  } catch (e) {
    console.error("[instagram] callback", e instanceof Error ? e.message : e);
    return ir("erro");
  }
}

async function webhook(req: Request) {
  const corpo = await req.text();
  if (!(await assinaturaValida(corpo, req.headers.get("x-hub-signature-256")))) {
    console.warn("[instagram] webhook com assinatura inválida ou ausente");
    return json({ error: "assinatura inválida" }, 401);
  }
  const p = JSON.parse(corpo || "{}");
  let gravadas = 0;
  for (const entry of p?.entry || []) {
    const contaId = String(entry?.id || "");
    const { data: conexao } = await db.from("atendimento_conexoes").select("id, atendente_fixo_id").eq("canal", "instagram").eq("identificador", contaId).maybeSingle();
    if (!conexao) continue;
    const token = await lerToken(conexao.id).catch(() => "");
    for (const ev of entry?.messaging || []) {
      const msg = ev?.message;
      if (!msg?.mid || msg?.is_deleted || msg?.is_unsupported) continue;
      const deMim = !!msg.is_echo || String(ev?.sender?.id) === contaId;
      const igsid = String(deMim ? ev?.recipient?.id : ev?.sender?.id);
      try {
        await gravar(conexao, token, {
          igsid, mid: String(msg.mid), anexos: (msg.attachments || []).filter((a: any) => a?.type !== "share"),
          texto: msg.text || (msg.attachments?.[0]?.type === "share" ? `[Publicação compartilhada] ${msg.attachments[0].payload?.url || ""}`.trim()
            : msg.reply_to?.story ? `[Respondeu ao seu story] ${msg.reply_to.story.url || ""}`.trim() : null),
          quando: new Date(Number(ev.timestamp) || Date.now()).toISOString(), deMim, historico: false,
        });
        gravadas++;
      } catch (e) { console.error("[instagram] gravar", e instanceof Error ? e.message : e); }
    }
  }
  return json({ ok: true, gravadas });
}

// ---------- servidor ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  try {
    if (url.pathname.endsWith("/callback")) return await callback(url);
    if (url.searchParams.get("acao") === "webhook") return await webhook(req);

    // Daqui para baixo: só a equipe logada
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(jwt);
    if (!u?.user) return json({ error: "Faça login novamente." }, 401);
    const { data: eu } = await db.from("atendimento_atendentes").select("id, papel, ativo").eq("auth_user_id", u.user.id).maybeSingle();
    if (!eu?.ativo) return json({ error: "Usuário sem acesso ao atendimento." }, 403);
    const admin = eu.papel === "admin";
    const body = await req.json().catch(() => ({}));
    const acao = String(body.acao || "");

    // Legendas das publicações do perfil (só leitura), para montar a base de conhecimento
    if (acao === "publicacoes") {
      if (!admin) return json({ error: "Só o administrador." }, 403);
      const { data: c } = await db.from("atendimento_conexoes").select("id").eq("canal", "instagram").limit(1).maybeSingle();
      if (!c) return json({ error: "Instagram não conectado." }, 404);
      const token = await lerToken(c.id);
      const itens: unknown[] = [];
      let url: string | null = `/me/media?fields=id,caption,media_type,permalink,timestamp&limit=100`;
      while (url && itens.length < Number(body.limite || 600)) {
        const r = await graph(url, token);
        itens.push(...(r.data || []));
        url = r.paging?.next || null;
      }
      return json({ total: itens.length, itens });
    }

    if (acao === "excluir") {
      // Só apaga no atendimento. A inscrição da conta na Meta fica como está (o Cartzy usa a mesma conta e app).
      if (!admin) return json({ error: "Só o administrador exclui conexões." }, 403);
      const conexaoId = String(body.conexao_id);
      const { data: c } = await db.from("atendimento_conexoes").select("canal").eq("id", conexaoId).maybeSingle();
      if (c?.canal !== "instagram") return json({ error: "Conexão do Instagram não encontrada." }, 404);
      return json({ ok: true, ...(await apagarConexao(db, conexaoId)) });
    }

    if (acao === "auth_url") {
      if (!admin) return json({ error: "Só o administrador conecta o Instagram." }, 403);
      if (!APP_SECRET) return json({ error: "Falta o segredo INSTAGRAM_APP_SECRET no Supabase." }, 500);
      const state = crypto.randomUUID();
      const origem = req.headers.get("origin") || APP_PADRAO;
      await db.from("atendimento_integracoes_tokens").upsert({ chave: "instagram_state", valor: { state, volta: origem }, atualizado_em: new Date().toISOString() });
      const q = new URLSearchParams({
        client_id: APP_ID, redirect_uri: REDIRECT, response_type: "code", state,
        scope: "instagram_business_basic,instagram_business_manage_messages",
      });
      return json({ url: `https://www.instagram.com/oauth/authorize?${q}` });
    }

    if (acao === "importar") {
      // Conversas das caixas que a API libera (Principal e Geral), com as mensagens mais recentes de cada uma.
      if (!admin) return json({ error: "Só o administrador importa conversas." }, 403);
      const conexaoId = String(body.conexao_id);
      const { data: conexao } = await db.from("atendimento_conexoes").select("id, atendente_fixo_id, identificador").eq("id", conexaoId).single();
      const token = await lerToken(conexaoId);
      const pagina = body.proxima ? String(body.proxima) : `/me/conversations?platform=instagram&fields=id,updated_time,participants&limit=5`;
      const r = await graph(pagina, token);
      let conversas = 0, mensagens = 0;
      for (const c of r?.data || []) {
        const cliente = (c.participants?.data || []).find((x: any) => String(x.id) !== String(conexao!.identificador)) || {};
        if (!cliente.id) continue;
        // Mensagens da mais nova para a mais antiga, paginando até 6 meses atrás.
        const limite = Date.now() - 180 * 864e5;
        const todas: any[] = [];
        let url: string | null = `/${c.id}/messages?fields=id,created_time,from,to,message,is_unsupported,attachments{mime_type,name,image_data,video_data,file_url},shares{link,name},story&limit=50`;
        try {
          while (url && todas.length < 1000) {
            const pg: any = await graph(url, token);
            todas.push(...(pg?.data || []));
            const maisVelha = pg?.data?.[pg.data.length - 1]?.created_time;
            url = pg?.paging?.next && maisVelha && new Date(maisVelha).getTime() > limite ? pg.paging.next : null;
          }
        } catch (e) { console.error("[instagram] mensagens da conversa", c.id, e instanceof Error ? e.message : e); }
        const lista = todas.filter((m) => new Date(m.created_time).getTime() >= limite).reverse();
        for (const m of lista) {
          const deMim = String(m?.from?.id) === String(conexao!.identificador);
          const anexos = (m?.attachments?.data || []).map(anexoDaApi);
          try {
            await gravar(conexao!, token, {
              igsid: String(cliente.id), usuario: cliente.username || null, nome: cliente.username || null,
              mid: String(m.id), texto: m.message || textoEspecial(m), anexos, quando: new Date(m.created_time).toISOString(), deMim, historico: true,
            });
            mensagens++;
          } catch (e) { console.error("[instagram] importar msg", e instanceof Error ? e.message : e); }
        }
        conversas++;
      }
      const proxima = r?.paging?.next || null;
      if (!proxima) await db.from("atendimento_conexoes").update({ historico_importado_em: new Date().toISOString() }).eq("id", conexaoId);
      return json({ conversas, mensagens, proxima });
    }

    if (acao === "enviar") {
      const { data: msg } = await db.from("atendimento_mensagens")
        .select("id, tipo, texto, midia_url, nota_interna, conversa:atendimento_conversas(atendente_id, conexao_id, contato:atendimento_contatos(instagram_id))")
        .eq("id", String(body.mensagem_id)).maybeSingle();
      if (!msg || msg.nota_interna) return json({ error: "Mensagem não encontrada." }, 404);
      const conv: any = msg.conversa;
      if (!admin && conv?.atendente_id && conv.atendente_id !== eu.id) return json({ error: "Conversa de outra atendente." }, 403);
      const igsid = conv?.contato?.instagram_id;
      if (!igsid) return json({ error: "Cliente sem ID do Instagram." }, 400);
      const token = await lerToken(conv.conexao_id);
      let mensagem: Record<string, unknown>;
      if (msg.tipo !== "texto" && msg.midia_url) {
        const { data: link } = await db.storage.from(BUCKET).createSignedUrl(String(msg.midia_url), 3600);
        if (!link?.signedUrl) throw new Error("Não foi possível preparar o arquivo.");
        const tipo = { imagem: "image", audio: "audio", video: "video", documento: "file" }[msg.tipo as string] || "file";
        mensagem = { attachment: { type: tipo, payload: { url: link.signedUrl } } };
      } else {
        if (!msg.texto) return json({ error: "Mensagem vazia." }, 400);
        mensagem = { text: msg.texto };
      }
      const r = await graph("/me/messages", token, { method: "POST", body: { recipient: { id: igsid }, message: mensagem } });
      if (r?.message_id) await db.from("atendimento_mensagens").update({ id_externo: String(r.message_id) }).eq("id", msg.id);
      return json({ ok: true, id_externo: r?.message_id || null });
    }

    return json({ error: "Ação desconhecida." }, 400);
  } catch (e) {
    console.error("[atendimento-instagram]", e instanceof Error ? e.message : e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
