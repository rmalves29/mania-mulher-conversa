// Histórico antigo do WhatsApp (UAZ API).
// A UAZ guarda só ~7 dias no /message/find; o resto vem pedindo /message/history-sync por conversa.
// As mensagens chegam depois, pelo evento "history" no webhook, e cada pedido termina com um evento "status"
// que traz o próximo pedido (next_request). Seguimos pedindo até cobrir MESES_HISTORICO.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { processarEvento } from "./whatsapp-processar.ts";

export const MESES_HISTORICO = 6;
const UAZ_URL = (Deno.env.get("UAZAPI_URL") || "").replace(/\/+$/, "");
const limiteData = () => new Date(Date.now() - MESES_HISTORICO * 30 * 24 * 3600 * 1000);

export async function uazPost(path: string, token: string, body: unknown) {
  const res = await fetch(`${UAZ_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json", token }, body: JSON.stringify(body) });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(`UAZ API ${res.status} ${path}: ${(text || res.statusText).slice(0, 200)}`);
  return data;
}

export async function pedirHistorico(token: string, corpo: Record<string, unknown>) {
  return await uazPost("/message/history-sync", token, { count: 100, ...corpo });
}

async function dadosDoChat(token: string, chatid: string) {
  try {
    const r = await uazPost("/chat/find", token, { operator: "AND", wa_chatid: chatid, limit: 1, offset: 0 });
    const lista = Array.isArray(r) ? r : r?.chats || r?.data || [];
    const c = lista.find((x: any) => x?.wa_chatid === chatid) || null;
    return c ? { name: c.wa_contactName || c.wa_name || c.name, imagePreview: c.imagePreview || c.image, phone: c.phone, wa_chatid: c.wa_chatid } : { wa_chatid: chatid };
  } catch {
    return { wa_chatid: chatid };
  }
}

/** Data mais antiga que já temos da conversa de um número (para saber se ainda falta histórico). */
async function maisAntigaDoChat(db: SupabaseClient, conexaoId: string, number: string, anchor?: string) {
  if (anchor) {
    const { data } = await db.from("atendimento_mensagens").select("enviada_em").eq("id_externo", anchor).limit(1).maybeSingle();
    if (data?.enviada_em) return new Date(data.enviada_em);
  }
  const fone = String(number).replace(/@.*/, "").replace(/\D/g, "");
  if (!fone) return null;
  const { data: contato } = await db.from("atendimento_contatos").select("id").eq("telefone", fone).limit(1).maybeSingle();
  if (!contato) return null;
  const { data: conv } = await db.from("atendimento_conversas").select("id").eq("contato_id", contato.id).eq("conexao_id", conexaoId).maybeSingle();
  if (!conv) return null;
  const { data: m } = await db.from("atendimento_mensagens").select("enviada_em").eq("conversa_id", conv.id).order("enviada_em", { ascending: true }).limit(1).maybeSingle();
  return m?.enviada_em ? new Date(m.enviada_em) : null;
}

/** Trata um evento "history" vindo do webhook. */
export async function processarHistorico(db: SupabaseClient, p: any, conexaoId: string, token: string) {
  // Importação pausada pelo administrador: ignora lotes e não pede mais histórico.
  const { data: pausa } = await db.from("atendimento_integracoes_tokens").select("chave").eq("chave", `historico_pausado:${conexaoId}`).maybeSingle();
  if (pausa) return { pausado: true };
  const sub = String(p?.event || "").toLowerCase();
  const mensagens: any[] = Array.isArray(p?.messages) ? p.messages : Array.isArray(p?.data?.messages) ? p.data.messages : [];

  if (mensagens.length) {
    const chats = new Map<string, any>();
    let gravadas = 0;
    mensagens.sort((a, b) => Number(a?.messageTimestamp || 0) - Number(b?.messageTimestamp || 0));
    for (const m of mensagens) {
      const chatid = String(m?.chatid || "");
      if (!chatid || chatid.endsWith("@g.us") || chatid.includes("broadcast") || chatid.includes("newsletter")) continue;
      const ts = Number(m?.messageTimestamp || 0);
      if (ts && new Date(ts > 1e12 ? ts : ts * 1000) < limiteData()) continue;
      if (!chats.has(chatid)) chats.set(chatid, await dadosDoChat(token, chatid));
      try {
        await processarEvento(db, { EventType: "messages", historico: true, message: m, chat: chats.get(chatid) }, conexaoId);
        gravadas++;
      } catch (e) { console.error("[historico] mensagem", e instanceof Error ? e.message : e); }
    }
    console.log("[historico] lote", p?.request_id, "recebidas", mensagens.length, "gravadas", gravadas);
    return { gravadas };
  }

  if (sub === "status") {
    const prox = p?.next_request || p?.data?.next_request;
    const fim = p?.has_more === false || p?.status === "blocked" || p?.error || p?.history_access === "unavailable";
    console.log("[historico] status", p?.request_id, JSON.stringify({ has_more: p?.has_more, status: p?.status, error: p?.error, acesso: p?.history_access, prox: !!prox }));
    if (!prox || fim) return { fim: true };
    const antiga = await maisAntigaDoChat(db, conexaoId, String(prox.number || ""), prox.messageid ? String(prox.messageid) : undefined);
    if (!antiga || antiga < limiteData()) return { fim: true, antiga };
    await pedirHistorico(token, prox);
    return { continua: true };
  }

  console.log("[historico] evento sem mensagens", sub, JSON.stringify(p).slice(0, 600));
  return { ignorado: sub };
}
