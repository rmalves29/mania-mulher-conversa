// Processa um evento da UAZ API (mensagem ou conexão) e grava no atendimento.
// Usado pelo webhook (eventos ao vivo) e pela importação de histórico, sem uma função chamar a outra.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { baixarMidia } from "./whatsapp-midia.ts";

const ok = (body: unknown = { ok: true }) => body;

function tipoEvento(p: any): string {
  for (const c of [p?.EventType, p?.type, p?.event]) if (typeof c === "string" && c.trim()) return c.toLowerCase();
  if (p?.message || p?.data?.message) return "messages";
  if (p?.instance?.status || p?.connection) return "connection";
  return "desconhecido";
}
const soDigitos = (s: unknown) => String(s || "").replace(/@.*/, "").replace(/:.*/, "").replace(/\D/g, "");
function normalizarFone(s: unknown) {
  let d = soDigitos(s);
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return d;
}
function texto(m: any) {
  return String(m?.text || m?.content?.text || m?.message?.conversation || m?.body || m?.caption || m?.content?.caption || "").trim();
}
function tipoMensagem(m: any): { tipo: string; rotulo: string } {
  const t = String(m?.messageType || m?.mediaType || m?.type || "").toLowerCase();
  if (t.includes("image")) return { tipo: "imagem", rotulo: "[Foto]" };
  if (t.includes("audio") || t.includes("ptt")) return { tipo: "audio", rotulo: "[Áudio]" };
  if (t.includes("video")) return { tipo: "video", rotulo: "[Vídeo]" };
  if (t.includes("document")) return { tipo: "documento", rotulo: "[Documento]" };
  if (t.includes("sticker")) return { tipo: "imagem", rotulo: "[Figurinha]" };
  return { tipo: "texto", rotulo: "" };
}

async function atendenteParaNovaConversa(conexao: any): Promise<string | null> {
  if (conexao.atendente_fixo_id) return conexao.atendente_fixo_id;
  return null; // sem dono: aparece para toda a equipe; a distribuição automática entra depois
}


type Lida = { m: any; fone: string; deMim: boolean; idExterno: string; tm: { tipo: string; rotulo: string }; conteudo: string; quando: string; nomeCliente: string | null; foto: string | null };

/** Lê os campos de uma mensagem da UAZ (texto, tipo, horário, telefone real mesmo quando o chat vem como @lid). */
function lerMensagem(p: any): Lida | { ignorado: string } {
  const m = p?.message || p?.data?.message || p?.data || p;
  const chat = String(m?.chatid || m?.chatId || m?.key?.remoteJid || "");
  if (!chat || chat.endsWith("@g.us") || chat.includes("broadcast") || chat.includes("newsletter") || m?.isGroup) return { ignorado: "grupo" };
  const deMim = !!(m?.fromMe ?? m?.fromme ?? m?.key?.fromMe);
  const idExterno = String(m?.messageid || m?.id || m?.key?.id || "");
  let fone = normalizarFone(chat);
  if (chat.endsWith("@lid")) {
    const chatPn = String(p?.chat?.wa_chatid || "").endsWith("@s.whatsapp.net") ? p.chat.wa_chatid : "";
    const real = normalizarFone(p?.chat?.phone || chatPn || m?.chatPn || m?.chat_pn || (!(m?.fromMe ?? m?.fromme) && (m?.sender_pn || m?.senderPn || m?.senderPN)) || "");
    if (real) fone = real;
  }
  if (!fone) return { ignorado: "sem telefone" };
  const tm = tipoMensagem(m);
  const ts = Number(m?.messageTimestamp || m?.timestamp || 0);
  return {
    m, fone, deMim, idExterno, tm,
    conteudo: texto(m) || tm.rotulo || "[Mensagem]",
    quando: ts ? new Date(ts > 1e12 ? ts : ts * 1000).toISOString() : new Date().toISOString(),
    nomeCliente: String((!deMim && (m?.senderName || m?.pushName)) || p?.chat?.name || p?.chat?.wa_name || "").trim() || null,
    foto: p?.chat?.imagePreview || p?.chat?.image || null,
  };
}

/** Acha (ou cria) o contato pelo telefone e a conversa dele nesta conexão. */
async function contatoEConversa(db: SupabaseClient, conexao: any, fone: string, nomeCliente: string | null, foto: string | null) {
  let { data: contato } = await db.from("atendimento_contatos").select("*").eq("telefone", fone).limit(1).maybeSingle();
  if (!contato) {
    const { data: novo, error } = await db.from("atendimento_contatos").insert({
      telefone: fone, nome: nomeCliente, foto_url: foto, foto_atualizada_em: foto ? new Date().toISOString() : null,
    }).select("*").single();
    if (error) throw error;
    contato = novo;
  } else if ((!contato.nome && nomeCliente) || (foto && foto !== contato.foto_url)) {
    await db.from("atendimento_contatos").update({
      nome: contato.nome || nomeCliente, foto_url: foto || contato.foto_url, foto_atualizada_em: foto ? new Date().toISOString() : contato.foto_atualizada_em,
    }).eq("id", contato.id);
  }
  let { data: conversa } = await db.from("atendimento_conversas").select("*").eq("contato_id", contato.id).eq("conexao_id", conexao.id).maybeSingle();
  if (!conversa) {
    const { data: nova, error } = await db.from("atendimento_conversas").insert({
      contato_id: contato.id, conexao_id: conexao.id, atendente_id: await atendenteParaNovaConversa(conexao), status: "novo",
    }).select("*").single();
    if (error && error.code === "23505") {
      // outra chamada criou a mesma conversa ao mesmo tempo: usa a que já existe
      conversa = (await db.from("atendimento_conversas").select("*").eq("contato_id", contato.id).eq("conexao_id", conexao.id).single()).data;
    } else if (error) {
      throw error;
    } else {
      conversa = nova;
    }
  }
  return conversa;
}

/**
 * Histórico em lote: grava muitas mensagens de uma vez (uma consulta por conversa, não seis por mensagem).
 * Mesmo resultado de processarEvento com historico:true, só que muito mais rápido.
 */
export async function processarHistoricoEmLote(db: SupabaseClient, conexaoId: string, chat: any, mensagens: any[]) {
  const { data: conexao } = await db.from("atendimento_conexoes").select("*").eq("id", conexaoId).single();
  const porFone = new Map<string, Lida[]>();
  for (const msg of mensagens) {
    const lida = lerMensagem({ EventType: "messages", historico: true, message: msg, chat });
    if ("ignorado" in lida) continue;
    const lista = porFone.get(lida.fone) || [];
    lista.push(lida);
    porFone.set(lida.fone, lista);
  }
  let gravadas = 0;
  for (const [fone, lista] of porFone) {
    lista.sort((a, b) => a.quando.localeCompare(b.quando));
    const nome = lista.find((l) => l.nomeCliente)?.nomeCliente || null;
    const conversa = await contatoEConversa(db, conexao, fone, nome, lista[0].foto);
    const linhas = lista.map((l) => ({
      conversa_id: conversa.id, id_externo: l.idExterno || null,
      direcao: l.deMim ? "atendente" : "cliente", autor_id: l.deMim ? conversa.atendente_id : null,
      origem: l.deMim ? "celular" : "sistema", tipo: l.tm.tipo, texto: l.conteudo, enviada_em: l.quando,
    }));
    for (let i = 0; i < linhas.length; i += 500) {
      const parte = linhas.slice(i, i + 500);
      const comId = parte.filter((r) => r.id_externo);
      const semId = parte.filter((r) => !r.id_externo);
      if (comId.length) {
        const { error } = await db.from("atendimento_mensagens").upsert(comId, { onConflict: "conversa_id,id_externo", ignoreDuplicates: true });
        if (error) throw error;
      }
      if (semId.length) {
        const { error } = await db.from("atendimento_mensagens").insert(semId);
        if (error) throw error;
      }
      gravadas += parte.length;
    }
    // Estado da conversa pela mensagem mais nova do lote (mesma regra do histórico)
    const ultima = lista[lista.length - 1];
    if (!conversa.ultima_mensagem_em || ultima.quando > conversa.ultima_mensagem_em) {
      const recente = Date.now() - new Date(ultima.quando).getTime() < 24 * 3600 * 1000;
      const esperando = !ultima.deMim && recente;
      await db.from("atendimento_conversas").update({
        ultima_mensagem_em: ultima.quando, ultima_mensagem_direcao: ultima.deMim ? "atendente" : "cliente",
        aguardando_resposta_desde: esperando ? ultima.quando : null,
        status: esperando ? "novo" : ultima.deMim && recente ? "aguardando_cliente" : "finalizado",
      }).eq("id", conversa.id);
      if (esperando) {
        const { data: aberto } = await db.from("atendimento_atendimentos").select("id").eq("conversa_id", conversa.id).is("finalizado_em", null).limit(1).maybeSingle();
        if (!aberto) await db.from("atendimento_atendimentos").insert({ conversa_id: conversa.id, atendente_id: conversa.atendente_id, iniciado_em: ultima.quando });
      }
    }
  }
  return { gravadas };
}

export async function processarEvento(db: SupabaseClient, p: any, conexaoId: string): Promise<unknown> {
    const tk = { conexao_id: conexaoId };
    const { data: conexao } = await db.from("atendimento_conexoes").select("*").eq("id", tk.conexao_id).single();
    const evento = tipoEvento(p);
    if (!p?.historico) console.log("[atendimento-whatsapp-webhook] evento", evento, "conexao", conexao?.nome);

    // Conexão: atualiza status e número
    if (evento.startsWith("connection")) {
      const inst = p?.instance || p?.data || p;
      const status = String(inst?.status || p?.status || "").toLowerCase();
      const fone = soDigitos(inst?.owner || p?.owner);
      const patch: Record<string, unknown> = {
        status: status === "connected" ? "conectado" : status === "disconnected" ? "desconectado" : "aguardando_qr",
      };
      if (status === "connected" && fone) patch.identificador = fone;
      await db.from("atendimento_conexoes").update(patch).eq("id", conexao.id);
      return ok();
    }

    if (!evento.startsWith("message")) return ok({ ignorado: evento });
    // Grupos: ficam separados do atendimento (sem fila, sem relatório, sem sugestão da IA)
    {
      const mg = p?.message || p?.data?.message || p?.data || p;
      const chatG = String(mg?.chatid || mg?.chatId || mg?.key?.remoteJid || "");
      if (chatG.endsWith("@g.us")) return ok(await processarGrupo(db, conexao, p, mg, chatG));
    }
    const lida = lerMensagem(p);
    if ("ignorado" in lida) return ok(lida);
    const { m, fone, deMim, idExterno, tm, conteudo, quando, nomeCliente, foto } = lida;
    const conversa = await contatoEConversa(db, conexao, fone, nomeCliente, foto);

    // Mensagem (sem duplicar)
    if (idExterno) {
      const { data: ja } = await db.from("atendimento_mensagens").select("id").eq("conversa_id", conversa.id).eq("id_externo", idExterno).maybeSingle();
      if (ja) return ok({ duplicada: true });
    }
    const { data: gravada, error: eMsg } = await db.from("atendimento_mensagens").insert({
      conversa_id: conversa.id, id_externo: idExterno || null,
      direcao: deMim ? "atendente" : "cliente", autor_id: deMim ? conversa.atendente_id : null,
      origem: deMim ? "celular" : "sistema", tipo: tm.tipo, texto: conteudo, enviada_em: quando,
    }).select("id, id_externo, tipo, conversa_id").maybeSingle();
    if (eMsg && !String(eMsg.message).includes("duplicate")) throw eMsg;

    // Mídia ao vivo: baixa na hora (o histórico baixa quando a atendente abre a mídia)
    if (gravada && tm.tipo !== "texto" && !p?.historico) {
      try { await baixarMidia(db, gravada); } catch (e) { console.error("[midia]", idExterno, e instanceof Error ? e.message : e); }
    }

    // Histórico importado: só atualiza a última mensagem, sem abrir atendimentos antigos
    if (p?.historico) {
      if (!conversa.ultima_mensagem_em || quando > conversa.ultima_mensagem_em) {
        const recente = Date.now() - new Date(quando).getTime() < 24 * 3600 * 1000;
        const esperando = !deMim && recente;
        await db.from("atendimento_conversas").update({
          ultima_mensagem_em: quando, ultima_mensagem_direcao: deMim ? "atendente" : "cliente",
          aguardando_resposta_desde: esperando ? quando : null,
          status: esperando ? "novo" : deMim && recente ? "aguardando_cliente" : "finalizado",
        }).eq("id", conversa.id);
        if (esperando) {
          const { data: aberto } = await db.from("atendimento_atendimentos").select("id").eq("conversa_id", conversa.id).is("finalizado_em", null).limit(1).maybeSingle();
          if (!aberto) await db.from("atendimento_atendimentos").insert({ conversa_id: conversa.id, atendente_id: conversa.atendente_id, iniciado_em: quando });
        }
        conversa.ultima_mensagem_em = quando;
      }
      return ok();
    }

    // Estado da conversa e do atendimento
    if (!deMim) {
      const { data: aberto } = await db.from("atendimento_atendimentos").select("id").eq("conversa_id", conversa.id).is("finalizado_em", null).limit(1).maybeSingle();
      if (!aberto) {
        await db.from("atendimento_atendimentos").insert({ conversa_id: conversa.id, atendente_id: conversa.atendente_id, iniciado_em: quando });
      }
      await db.from("atendimento_conversas").update({
        ultima_mensagem_em: quando, ultima_mensagem_direcao: "cliente",
        aguardando_resposta_desde: conversa.aguardando_resposta_desde || quando,
        status: conversa.status === "finalizado" ? "novo" : conversa.status === "aguardando_cliente" ? "em_atendimento" : conversa.status,
      }).eq("id", conversa.id);
      if (gravada) return ok({ sugerir: { conversa_id: conversa.id, mensagem_id: gravada.id } });
    } else {
      const { data: aberto } = await db.from("atendimento_atendimentos").select("id, primeira_resposta_em").eq("conversa_id", conversa.id).is("finalizado_em", null).limit(1).maybeSingle();
      if (aberto && !aberto.primeira_resposta_em) await db.from("atendimento_atendimentos").update({ primeira_resposta_em: quando }).eq("id", aberto.id);
      await db.from("atendimento_conversas").update({
        ultima_mensagem_em: quando, ultima_mensagem_direcao: "atendente", aguardando_resposta_desde: null,
        status: conversa.status === "finalizado" ? "finalizado" : "aguardando_cliente",
      }).eq("id", conversa.id);
    }
    return ok();
}

/** Mensagem de grupo: grava numa conversa marcada como grupo, com o nome de quem enviou. */
export async function processarGrupo(db: SupabaseClient, conexao: any, p: any, m: any, jid: string) {
  const deMim = !!(m?.fromMe ?? m?.fromme ?? m?.key?.fromMe);
  const idExterno = String(m?.messageid || m?.id || m?.key?.id || "");
  const tm = tipoMensagem(m);
  const ts = Number(m?.messageTimestamp || m?.timestamp || 0);
  const quando = ts ? new Date(ts > 1e12 ? ts : ts * 1000).toISOString() : new Date().toISOString();
  const nomeGrupo = String(p?.chat?.name || p?.chat?.wa_name || p?.chat?.wa_contactName || m?.groupName || "").trim() || null;
  const foto = p?.chat?.imagePreview || p?.chat?.image || null;
  const autor = deMim ? "Você" : (String(m?.senderName || m?.pushName || "").trim() || normalizarFone(m?.sender_pn || m?.senderPn || m?.sender || "") || null);

  let { data: contato } = await db.from("atendimento_contatos").select("*").eq("telefone", jid).limit(1).maybeSingle();
  if (!contato) {
    const { data: novo, error } = await db.from("atendimento_contatos").insert({ telefone: jid, nome: nomeGrupo, foto_url: foto, foto_atualizada_em: foto ? new Date().toISOString() : null }).select("*").single();
    if (error) throw error;
    contato = novo;
  } else if ((nomeGrupo && nomeGrupo !== contato.nome) || (foto && foto !== contato.foto_url)) {
    await db.from("atendimento_contatos").update({ nome: nomeGrupo || contato.nome, foto_url: foto || contato.foto_url }).eq("id", contato.id);
  }
  let { data: conversa } = await db.from("atendimento_conversas").select("*").eq("contato_id", contato.id).eq("conexao_id", conexao.id).maybeSingle();
  if (!conversa) {
    const { data: nova, error } = await db.from("atendimento_conversas").insert({ contato_id: contato.id, conexao_id: conexao.id, status: "finalizado", grupo: true }).select("*").single();
    if (error && error.code === "23505") conversa = (await db.from("atendimento_conversas").select("*").eq("contato_id", contato.id).eq("conexao_id", conexao.id).single()).data;
    else if (error) throw error;
    else conversa = nova;
  } else if (!conversa.grupo) {
    await db.from("atendimento_conversas").update({ grupo: true }).eq("id", conversa.id);
  }
  if (idExterno) {
    const { data: ja } = await db.from("atendimento_mensagens").select("id").eq("conversa_id", conversa.id).eq("id_externo", idExterno).maybeSingle();
    if (ja) return { duplicada: true };
  }
  const { data: gravada } = await db.from("atendimento_mensagens").insert({
    conversa_id: conversa.id, id_externo: idExterno || null, direcao: deMim ? "atendente" : "cliente",
    origem: deMim ? "celular" : "sistema", tipo: tm.tipo, texto: texto(m) || tm.rotulo || "[Mensagem]", enviada_em: quando, autor_nome: autor,
  }).select("id, id_externo, tipo, conversa_id").maybeSingle();
  if (!conversa.ultima_mensagem_em || quando > conversa.ultima_mensagem_em) {
    await db.from("atendimento_conversas").update({ ultima_mensagem_em: quando, ultima_mensagem_direcao: deMim ? "atendente" : "cliente" }).eq("id", conversa.id);
  }
  return { grupo: true };
}
