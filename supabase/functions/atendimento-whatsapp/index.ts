// Conexões de WhatsApp (UAZ API) do sistema de atendimento.
// Ações: criar, qrcode, status, importar, desconectar (só admin), enviar e midia (equipe).
// Os tokens das instâncias ficam em atendimento_conexoes_tokens, que só o servidor lê.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { aprenderComEquipe, classificarComGemini, lerAprovacoes, sugerirResposta, transcreverLote } from "../_shared/sugestao-ia.ts";
import { avaliarAutomatico } from "../_shared/resposta-automatica.ts";
import { processarGrupo, processarHistoricoEmLote } from "../_shared/whatsapp-processar.ts";
import { baixarMidia, BUCKET } from "../_shared/whatsapp-midia.ts";
import { apagarConexao } from "../_shared/apagar-conexao.ts";
import { pedirHistorico } from "../_shared/whatsapp-historico.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const UAZ_URL = (Deno.env.get("UAZAPI_URL") || "").replace(/\/+$/, "");
const UAZ_ADMIN = Deno.env.get("UAZAPI_ADMIN_TOKEN") || "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function uaz(path: string, init: { method?: string; token?: string; admin?: boolean; body?: unknown }) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init.admin) headers.admintoken = UAZ_ADMIN;
  if (init.token) headers.token = init.token;
  const res = await fetch(`${UAZ_URL}${path}`, {
    method: init.method || "POST",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(`UAZ API ${res.status}: ${(text || res.statusText).slice(0, 200)}`);
  return data;
}

async function tokenDa(conexaoId: string) {
  const { data } = await db.from("atendimento_conexoes_tokens").select("uazapi_token").eq("conexao_id", conexaoId).maybeSingle();
  if (!data?.uazapi_token) throw new Error("Conexão sem token da UAZ API.");
  return data.uazapi_token as string;
}

async function configurarWebhook(token: string) {
  await uaz("/webhook", {
    token,
    body: {
      url: `${SUPABASE_URL}/functions/v1/atendimento-whatsapp-webhook`,
      enabled: true, events: ["messages", "connection", "history"], excludeMessages: ["wasSentByApi"],
      addUrlEvents: false, addUrlTypesMessages: false,
    },
  });
}

function lerQr(data: any) {
  const inst = data?.instance || data || {};
  return { qrcode: inst.qrcode || data?.qrcode || null, status: inst.status || data?.status || null };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    if (!UAZ_URL || !UAZ_ADMIN) return json({ error: "Faltam os segredos UAZAPI_URL e UAZAPI_ADMIN_TOKEN no Supabase." }, 500);

    // Quem está chamando
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const body = await req.json().catch(() => ({}));
    const acao = String(body.acao || "");
    // A simulação (só leitura, nada é enviado) também aceita a chave de serviço, para testes do servidor.
    // A chave só vale se conseguir usar a API de administração do Auth (exclusiva da chave de serviço).
    let servico = false;
    if (acao === "simular_automatico" && jwt.length > 20 && !(await db.auth.getUser(jwt)).data?.user) {
      const { error } = await createClient(SUPABASE_URL, jwt, { auth: { persistSession: false } }).auth.admin.listUsers({ page: 1, perPage: 1 });
      servico = !error;
    }
    const { data: u } = servico ? { data: null } : await db.auth.getUser(jwt);
    if (!servico && !u?.user) return json({ error: "Faça login novamente." }, 401);
    const { data: eu } = servico ? { data: { id: "", papel: "admin", ativo: true } }
      : await db.from("atendimento_atendentes").select("id, papel, ativo").eq("auth_user_id", u!.user!.id).maybeSingle();
    if (!eu?.ativo) return json({ error: "Usuário sem acesso ao atendimento." }, 403);
    const admin = eu.papel === "admin";

    if (["criar", "qrcode", "status", "desconectar", "importar", "historico_status", "excluir", "testar_sugestao", "simular_automatico", "ler_aprovacoes", "transcrever_audios", "reconfigurar_webhooks", "importar_grupos"].includes(acao) && !admin) {
      return json({ error: "Só o administrador gerencia conexões." }, 403);
    }

    if (acao === "criar") {
      const nome = String(body.nome || "").trim() || "WhatsApp";
      const criada = await uaz("/instance/init", { admin: true, body: { name: `atendimento-${nome}`.slice(0, 60), systemName: "atendimento-mania" } });
      const token = criada?.instance?.token || criada?.token;
      if (!token) throw new Error("A UAZ API não devolveu o token da instância.");
      const { data: conexao, error } = await db.from("atendimento_conexoes").insert({
        canal: "whatsapp", nome, identificador: `aguardando-${crypto.randomUUID().slice(0, 8)}`, status: "aguardando_qr",
      }).select("id").single();
      if (error) throw error;
      const { error: e2 } = await db.from("atendimento_conexoes_tokens").insert({ conexao_id: conexao.id, uazapi_token: token });
      if (e2) throw e2;
      await configurarWebhook(token);
      const qr = lerQr(await uaz("/instance/connect", { token, body: { history_days: 0 } }));
      return json({ conexao_id: conexao.id, ...qr });
    }

    if (acao === "qrcode") {
      const token = await tokenDa(String(body.conexao_id));
      return json(lerQr(await uaz("/instance/connect", { token, body: { history_days: 0 } })));
    }

    if (acao === "status") {
      const conexaoId = String(body.conexao_id);
      const token = await tokenDa(conexaoId);
      const data = await uaz("/instance/status", { method: "GET", token });
      const inst = data?.instance || data || {};
      const conectado = (inst.status || data?.status?.connected) === "connected" || data?.status?.connected === true;
      const fone = String(inst.owner || data?.status?.jid || "").replace(/@.*/, "").replace(/:.*/, "").replace(/\D/g, "");
      const patch: Record<string, unknown> = { status: conectado ? "conectado" : "aguardando_qr" };
      if (conectado && fone) patch.identificador = fone;
      await db.from("atendimento_conexoes").update(patch).eq("id", conexaoId);
      return json({ conectado, telefone: fone || null, qrcode: conectado ? null : inst.qrcode || null });
    }

    if (acao === "historico_status") {
      const conexaoId = String(body.conexao_id);
      if (!/^[0-9a-f-]{36}$/i.test(conexaoId)) return json({ error: "Conexão inválida." }, 400);
      const contagens: Record<string, number> = {};
      for (const prefixo of ["historico_resultado", "historico_falha"]) {
        for (let offset = 0; ; offset += 500) {
          const { data, error } = await db.from("atendimento_integracoes_tokens").select("valor, atualizado_em").like("chave", `${prefixo}:${conexaoId}:%`).order("chave").range(offset, offset + 499);
          if (error) throw error;
          for (const linha of data || []) {
            const valor = linha.valor as { estado?: string };
            // Um pedido sem resposta não equivale a sucesso; após dez minutos fica inconclusivo.
            const estado = valor.estado === "aguardando" && Date.now() - new Date(linha.atualizado_em).getTime() > 600000 ? "inconclusivo" : valor.estado || "inconclusivo";
            contagens[estado] = (contagens[estado] || 0) + 1;
          }
          if ((data?.length || 0) < 500) break;
        }
      }
      return json({ pedidos: contagens });
    }

    if (acao === "importar") {
      // Uma página de uma conversa por chamada: evita requisições longas e permite retomada.
      // Depois de esgotar as mensagens locais, o webhook continua o histórico do celular.
      const conexaoId = String(body.conexao_id);
      const token = await tokenDa(conexaoId);
      const chave = `historico_cursor:${conexaoId}`;
      const { data: pausa, error: erroPausa } = await db.from("atendimento_integracoes_tokens").select("chave").eq("chave", `historico_pausado:${conexaoId}`).maybeSingle();
      if (erroPausa) throw erroPausa;
      if (pausa) {
        if (body.retomar !== true) return json({ error: "Histórico pausado. Use Importar conversas para retomar." }, 409);
        const { error } = await db.from("atendimento_integracoes_tokens").delete().eq("chave", `historico_pausado:${conexaoId}`);
        if (error) throw error;
      }
      const { data: salvo, error: erroCursor } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", chave).maybeSingle();
      if (erroCursor) throw erroCursor;
      const cursor = salvo?.valor as { offset?: number; mensagem_offset?: number; chat?: Record<string, any> } | null;
      const offset = Math.max(0, Number(body.offset ?? cursor?.offset) || 0);
      const mensagemOffset = Math.max(0, Number(body.mensagem_offset ?? cursor?.mensagem_offset) || 0);
      const lote = 1;
      const limiteMsgs = 100;
      if (offset === 0 && mensagemOffset === 0) {
        await configurarWebhook(token);
        const { error } = await db.from("atendimento_conexoes").update({ historico_importado_em: null }).eq("id", conexaoId);
        if (error) throw error;
      }
      const r = await uaz("/chat/find", { token, body: { operator: "AND", sort: "-wa_lastMsgTimestamp", limit: lote, offset, wa_isGroup: false } });
      const encontrados = Array.isArray(r) ? r : r?.chats || r?.data || [];
      if (!Array.isArray(encontrados)) throw new Error("Formato inesperado de conversas.");
      // Novas mensagens podem reordenar /chat/find entre duas páginas da mesma conversa.
      const brutos = cursor?.chat && cursor.offset === offset && mensagemOffset > 0 ? [cursor.chat] : encontrados;
      const chats = brutos.filter((c: any) => c?.wa_chatid && !c.wa_isGroup && !String(c.wa_chatid).endsWith("@g.us")
        && !String(c.wa_chatid).includes("newsletter") && !String(c.wa_chatid).includes("broadcast"));
      let mensagens = 0, pedidos = 0;
      const erros: string[] = [];
      let maisMensagens = false;
      for (const c of chats) {
        const chatInfo = { name: c.wa_contactName || c.wa_name || c.name, imagePreview: c.imagePreview || c.image, phone: c.phone, wa_chatid: c.wa_chatid };
        try {
          const m = await uaz("/message/find", { token, body: { chatid: c.wa_chatid, limit: limiteMsgs, offset: mensagemOffset } });
          const lista: any[] = Array.isArray(m) ? m : m?.messages || m?.data || [];
          if (!Array.isArray(lista)) throw new Error("Formato inesperado de mensagens.");
          maisMensagens = lista.length >= limiteMsgs;
          // Grava a página inteira de uma vez (antes era uma mensagem por vez, com várias consultas cada)
          try {
            mensagens += (await processarHistoricoEmLote(db, conexaoId, chatInfo, lista.map((msg: any) => ({ ...msg, chatid: msg.chatid || c.wa_chatid })))).gravadas;
          } catch (e) { erros.push("Falha ao gravar mensagens do histórico."); console.error("[importar] lote", e instanceof Error ? e.message : e); }
        } catch (e) { erros.push(`find ${c.wa_chatid}: ${e instanceof Error ? e.message : e}`); }
        if (!maisMensagens && !erros.length) try {
          await pedirHistorico(db, conexaoId, token, { number: c.wa_chatid });
          pedidos++;
        } catch (e) { console.warn("[importar] pedido de histórico falhou (segue para a próxima)", c.wa_chatid, e instanceof Error ? e.message : e); }
      }
      // Nunca avança o cursor numa página com erro, nem declara o histórico assíncrono concluído.
      if (erros.length) {
        console.error("[importar] erros na página", offset, erros.slice(0, 3));
        // Conversa que falha sempre não pode travar a importação: na 3ª tentativa pula para a próxima
        const chaveFalha = `historico_falha:${conexaoId}`;
        const { data: f } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", chaveFalha).maybeSingle();
        const tent = (f?.valor as any)?.offset === offset ? Number((f?.valor as any)?.tentativas || 0) + 1 : 1;
        await db.from("atendimento_integracoes_tokens").upsert({ chave: chaveFalha, valor: { offset, tentativas: tent, erro: erros[0] }, atualizado_em: new Date().toISOString() });
        if (tent < 3) return json({ error: "Importação parcial. Tente novamente para retomar a página pendente.", detalhe: erros[0] }, 502);
        await db.from("atendimento_integracoes_tokens").upsert({ chave, valor: { offset: offset + 1, mensagem_offset: 0, chat: null, descoberta_finalizada: false }, atualizado_em: new Date().toISOString() });
        return json({ conversas: 0, mensagens: 0, pulada: true, proximo: offset + 1, mensagem_offset: 0, historico_completo: false, detalhe: erros[0] });
      }
      const proximo = brutos.length < lote ? null : maisMensagens ? offset : offset + lote;
      const proximaMensagem = maisMensagens ? mensagemOffset + limiteMsgs : 0;
      const { error: erroSalvar } = await db.from("atendimento_integracoes_tokens").upsert({
        chave, valor: { offset: proximo ?? 0, mensagem_offset: proximaMensagem, chat: maisMensagens ? chats[0] : null, descoberta_finalizada: proximo === null }, atualizado_em: new Date().toISOString(),
      });
      if (erroSalvar) throw erroSalvar;
      if (erros.length) console.error("[importar] erros", erros.slice(0, 5));
      return json({ conversas: maisMensagens ? 0 : chats.length, mensagens, pedidos_historico: pedidos, proximo, mensagem_offset: proximaMensagem, historico_completo: false });
    }

    // Gera agora a sugestão da IA de uma conversa e manda para o grupo (teste do admin)
    if (acao === "testar_sugestao") {
      const conversaId = String(body.conversa_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(conversaId)) return json({ error: "Conversa inválida." }, 400);
      return json(await sugerirResposta(db, conversaId, "", { esperar: false }));
    }

    // Simulação das respostas automáticas: consulta e decide, mas NÃO envia nem grava nada (teste do admin).
    // Com conversa_id usa a conversa real; sem ele, usa telefone + mensagens informadas.
    if (acao === "simular_automatico") {
      let telefone = body.telefone ? String(body.telefone) : null;
      let hist: any[] = Array.isArray(body.mensagens) ? body.mensagens : [];
      if (body.conversa_id) {
        const conversaId = String(body.conversa_id);
        if (!/^[0-9a-f-]{36}$/i.test(conversaId)) return json({ error: "Conversa inválida." }, 400);
        const { data: conv } = await db.from("atendimento_conversas").select("contato:atendimento_contatos(telefone)").eq("id", conversaId).maybeSingle();
        telefone = (conv as any)?.contato?.telefone || null;
        if (!hist.length) {
          const { data: ult } = await db.from("atendimento_mensagens").select("direcao, tipo, texto, transcricao, enviada_em")
            .eq("conversa_id", conversaId).eq("nota_interna", false).order("enviada_em", { ascending: false }).limit(60);
          hist = (ult || []).reverse().map((m: any) => ({ ...m, texto: m.texto || m.transcricao }));
        }
      }
      const agora = body.agora ? new Date(String(body.agora)) : new Date();
      if (Number.isNaN(agora.getTime())) return json({ error: "Data inválida." }, 400);
      const av = await avaliarAutomatico(db, { telefone, hist, classificar: classificarComGemini, agora, numeroPedido: body.numero_pedido ? String(body.numero_pedido) : "" });
      return json({ simulacao: true, enviado: false, ...av });
    }

    if (acao === "ler_aprovacoes") return json(await lerAprovacoes(db, true));
    // Traz os grupos do número com as últimas mensagens de cada um (uma página de grupos por chamada)
    if (acao === "importar_grupos") {
      const conexaoId = String(body.conexao_id);
      const token = await tokenDa(conexaoId);
      const { data: conexao } = await db.from("atendimento_conexoes").select("*").eq("id", conexaoId).single();
      const offset = Math.max(0, Number(body.offset) || 0);
      const r = await uaz("/chat/find", { token, body: { operator: "AND", sort: "-wa_lastMsgTimestamp", limit: 3, offset, wa_isGroup: true } });
      const grupos: any[] = (Array.isArray(r) ? r : r?.chats || r?.data || []).filter((c: any) => String(c?.wa_chatid || "").endsWith("@g.us"));
      let mensagens = 0;
      for (const g of grupos) {
        try {
          const m = await uaz("/message/find", { token, body: { chatid: g.wa_chatid, limit: Number(body.por_grupo) || 30 } });
          const lista: any[] = Array.isArray(m) ? m : m?.messages || m?.data || [];
          for (const msg of lista.reverse()) {
            await processarGrupo(db, conexao, { chat: { name: g.wa_name || g.name || g.wa_contactName, imagePreview: g.imagePreview || g.image } }, { ...msg, chatid: msg.chatid || g.wa_chatid }, g.wa_chatid);
            mensagens++;
          }
        } catch (e) { console.warn("[grupos]", g.wa_chatid, e instanceof Error ? e.message : e); }
      }
      return json({ grupos: grupos.length, mensagens, proximo: grupos.length < 3 ? null : offset + 3 });
    }

    // Reaplica o webhook em todos os números conectados (ex.: para passar a receber grupos)
    if (acao === "reconfigurar_webhooks") {
      const { data: cons } = await db.from("atendimento_conexoes").select("id, nome").eq("canal", "whatsapp").eq("status", "conectado");
      const feitos: string[] = [];
      for (const c of cons || []) { try { await configurarWebhook(await tokenDa(c.id)); feitos.push(c.nome); } catch (e) { console.error("[webhook]", c.nome, e instanceof Error ? e.message : e); } }
      return json({ ok: true, feitos });
    }
    if (acao === "aprender_equipe") return json(await aprenderComEquipe(db, true));
    if (acao === "transcrever_audios") return json(await transcreverLote(db, Math.min(8, Number(body.quantidade) || 4)));

    if (acao === "excluir") {
      // Desliga o número na UAZ (sem travar se já estiver fora) e apaga a conexão com todas as conversas.
      const conexaoId = String(body.conexao_id);
      const { data: tk } = await db.from("atendimento_conexoes_tokens").select("uazapi_token").eq("conexao_id", conexaoId).maybeSingle();
      if (tk?.uazapi_token) {
        try { await uaz("/instance/disconnect", { token: tk.uazapi_token }); } catch (e) { console.warn("[excluir] disconnect", e instanceof Error ? e.message : e); }
        try { await uaz("/instance", { method: "DELETE", token: tk.uazapi_token }); } catch (e) { console.warn("[excluir] delete instance", e instanceof Error ? e.message : e); }
      }
      return json({ ok: true, ...(await apagarConexao(db, conexaoId)) });
    }

    if (acao === "desconectar") {
      const conexaoId = String(body.conexao_id);
      const token = await tokenDa(conexaoId);
      await uaz("/instance/disconnect", { token });
      await db.from("atendimento_conexoes").update({ status: "desconectado" }).eq("id", conexaoId);
      return json({ ok: true });
    }

    if (acao === "enviar") {
      // A mensagem já foi gravada pelo sistema; aqui ela sai pelo WhatsApp (texto ou mídia).
      const { data: msg } = await db.from("atendimento_mensagens")
        .select("id, tipo, texto, midia_url, nota_interna, conversa_id, conversa:atendimento_conversas(atendente_id, conexao_id, contato:atendimento_contatos(telefone), conexao:atendimento_conexoes(canal))")
        .eq("id", String(body.mensagem_id)).maybeSingle();
      const midia = msg && msg.tipo !== "texto";
      if (!msg || msg.nota_interna || (midia ? !msg.midia_url : !msg.texto)) return json({ error: "Mensagem não encontrada." }, 404);
      const conv: any = msg.conversa;
      if (!admin && conv?.atendente_id && conv.atendente_id !== eu.id) return json({ error: "Conversa de outra atendente." }, 403);
      if (conv?.conexao?.canal !== "whatsapp") return json({ error: "Esta conversa não é de WhatsApp." }, 400);
      const fone = String(conv?.contato?.telefone || "").replace(/\D/g, "");
      if (!fone) return json({ error: "Cliente sem telefone." }, 400);
      const token = await tokenDa(conv.conexao_id);
      let enviada: any;
      if (midia) {
        const { data: link, error: eLink } = await db.storage.from(BUCKET).createSignedUrl(String(msg.midia_url), 3600);
        if (eLink || !link?.signedUrl) throw new Error("Não foi possível preparar o arquivo para envio.");
        const tipoUaz = { audio: "ptt", imagem: "image", video: "video", documento: "document" }[msg.tipo as string] || "document";
        const rotulo = /^\[(Áudio|Foto|Vídeo|Documento)\]$/.test(String(msg.texto || ""));
        const legenda = msg.tipo === "audio" || rotulo ? undefined : msg.texto || undefined;
        enviada = await uaz("/send/media", { token, body: {
          number: fone, type: tipoUaz, file: link.signedUrl,
          ...(msg.tipo === "documento" ? { docName: msg.texto || "documento" } : legenda ? { text: legenda } : {}),
        } });
      } else {
        enviada = await uaz("/send/text", { token, body: { number: fone, text: msg.texto } });
      }
      const idExterno = enviada?.messageid || enviada?.id || enviada?.key?.id || null;
      if (idExterno) await db.from("atendimento_mensagens").update({ id_externo: String(idExterno) }).eq("id", msg.id);
      return json({ ok: true, id_externo: idExterno });
    }

    if (acao === "midia") {
      // Mídia que ainda não foi baixada (ex.: histórico importado): baixa agora e devolve um link para tocar/ver.
      const { data: msg } = await db.from("atendimento_mensagens")
        .select("id, id_externo, tipo, midia_url, conversa_id, conversa:atendimento_conversas(atendente_id)")
        .eq("id", String(body.mensagem_id)).maybeSingle();
      if (!msg) return json({ error: "Mensagem não encontrada." }, 404);
      const dono = (msg.conversa as any)?.atendente_id;
      if (!admin && dono && dono !== eu.id) return json({ error: "Conversa de outra atendente." }, 403);
      const caminho = msg.midia_url || await baixarMidia(db, msg);
      if (!caminho) return json({ error: "Esta mensagem não tem mídia." }, 404);
      const { data: link } = await db.storage.from(BUCKET).createSignedUrl(caminho, 3600);
      return json({ ok: true, caminho, url: link?.signedUrl || null });
    }

    return json({ error: "Ação desconhecida." }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
