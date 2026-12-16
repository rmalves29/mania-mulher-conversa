// Histórico antigo do WhatsApp (UAZ API).
// A UAZ guarda só ~7 dias no /message/find; o resto vem pedindo /message/history-sync por conversa.
// As mensagens chegam depois, pelo evento "history" no webhook, e cada pedido termina com um evento "status"
// que traz o próximo pedido (next_request). Não impomos corte de data.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { processarHistoricoEmLote } from "./whatsapp-processar.ts";
import { historyResult } from "./whatsapp-history-result.ts";

const UAZ_URL = (Deno.env.get("UAZAPI_URL") || "").replace(/\/+$/, "");

export async function uazPost(path: string, token: string, body: unknown) {
  const res = await fetch(`${UAZ_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json", token }, body: JSON.stringify(body) });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(`UAZ API ${res.status} ${path}: ${(text || res.statusText).slice(0, 200)}`);
  return data;
}

export async function pedirHistorico(db: SupabaseClient, conexaoId: string, token: string, corpo: Record<string, unknown>) {
  const r = await uazPost("/message/history-sync", token, { count: 100, ...corpo });
  if (!r?.request_id) throw new Error("A API não confirmou o pedido de histórico.");
  const { error } = await db.from("atendimento_integracoes_tokens").upsert({
    chave: `historico_resultado:${conexaoId}:${r.request_id}`,
    valor: { estado: "aguardando" }, atualizado_em: new Date().toISOString(),
  }, { onConflict: "chave", ignoreDuplicates: true });
  if (error) throw error;
  return r;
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

/** Trata um evento "history" vindo do webhook. */
export async function processarHistorico(db: SupabaseClient, p: any, conexaoId: string, token: string) {
  // Importação pausada pelo administrador: ignora lotes e não pede mais histórico.
  const { data: pausa, error: erroPausa } = await db.from("atendimento_integracoes_tokens").select("chave").eq("chave", `historico_pausado:${conexaoId}`).maybeSingle();
  if (erroPausa) throw erroPausa;
  if (pausa) return { pausado: true };
  const sub = String(p?.event || "").toLowerCase();
  const mensagens: any[] = Array.isArray(p?.messages) ? p.messages : Array.isArray(p?.data?.messages) ? p.data.messages : [];

  if (mensagens.length) {
    const chats = new Map<string, any>();
    let gravadas = 0;
    let falhas = 0;
    // Agrupa por conversa e grava cada grupo de uma vez
    const grupos = new Map<string, any[]>();
    for (const m of mensagens) {
      const chatid = String(m?.chatid || "");
      if (!chatid || chatid.endsWith("@g.us") || chatid.includes("broadcast") || chatid.includes("newsletter")) continue;
      const g = grupos.get(chatid) || [];
      g.push(m);
      grupos.set(chatid, g);
    }
    for (const [chatid, lista] of grupos) {
      if (!chats.has(chatid)) chats.set(chatid, await dadosDoChat(token, chatid));
      try {
        gravadas += (await processarHistoricoEmLote(db, conexaoId, chats.get(chatid), lista)).gravadas;
      } catch (e) { falhas += lista.length; console.error("[historico] lote da conversa", chatid, e instanceof Error ? e.message : e); }
    }
    console.log("[historico] lote", p?.request_id, "recebidas", mensagens.length, "gravadas", gravadas);
    if (falhas) {
      const { error } = await db.from("atendimento_integracoes_tokens").upsert({
        chave: `historico_falha:${conexaoId}:${p?.request_id || "pareamento"}`,
        valor: { estado: "parcial", falhas }, atualizado_em: new Date().toISOString(),
      });
      if (error) throw error;
      throw new Error("Lote de histórico parcialmente gravado; requer reconciliação.");
    }
    return { gravadas };
  }

  if (sub === "status") {
    const prox = p?.next_request || p?.data?.next_request;
    const estado = historyResult(p);
    // Cada pedido tem seu registro, sem sobrescrever falhas de lotes que chegaram antes/depois.
    const chave = `historico_resultado:${conexaoId}:${p?.request_id || "pareamento"}`;
    const salvar = async (valor: Record<string, unknown>) => {
      const { error } = await db.from("atendimento_integracoes_tokens").upsert({ chave, valor, atualizado_em: new Date().toISOString() });
      if (error) throw error;
    };
    await salvar({ estado, proximo: prox || null, motivo: p?.error || p?.status || null });
    console.log("[historico] status", p?.request_id, JSON.stringify({ has_more: p?.has_more, status: p?.status, error: p?.error, acesso: p?.history_access, prox: !!prox }));
    if (estado !== "continuando") return { estado };
    // Usa a âncora devolvida pela API mesmo se o lote ainda não tiver sido salvo localmente.
    try { await pedirHistorico(db, conexaoId, token, prox); }
    catch (e) {
      await salvar({ estado: "parcial", proximo: prox, motivo: "falha_ao_pedir_proximo_lote" });
      throw e;
    }
    return { continua: true };
  }

  console.log("[historico] evento sem mensagens", sub, JSON.stringify(p).slice(0, 600));
  return { ignorado: sub };
}
