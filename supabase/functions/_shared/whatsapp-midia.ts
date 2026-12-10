// Baixa a mídia de uma mensagem do WhatsApp (UAZ API) e guarda no armazenamento privado "atendimento-midias".
// midia_url na tabela guarda o caminho dentro do bucket; o navegador gera um link assinado para tocar/ver.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

export const BUCKET = "atendimento-midias";
const UAZ_URL = (Deno.env.get("UAZAPI_URL") || "").replace(/\/+$/, "");

const EXT: Record<string, string> = {
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/webm": "webm", "audio/aac": "aac",
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/3gpp": "3gp", "video/webm": "webm", "application/pdf": "pdf",
};
export function extensao(mime: string, padrao = "bin") {
  const base = String(mime || "").split(";")[0].trim().toLowerCase();
  return EXT[base] || base.split("/")[1]?.replace(/[^a-z0-9]/g, "").slice(0, 5) || padrao;
}

async function pedirDownload(token: string, id: string, tipo: string) {
  const res = await fetch(`${UAZ_URL}/message/download`, {
    method: "POST",
    headers: { "Content-Type": "application/json", token },
    // generate_mp3: áudio do WhatsApp vem em ogg/opus, que o Safari não toca; em mp3 toca em qualquer navegador
    body: JSON.stringify({ id, return_link: true, return_base64: false, generate_mp3: tipo === "audio" }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`UAZ download ${res.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text || "{}");
}

/** Baixa e grava a mídia da mensagem. Devolve o caminho no bucket (ou null se não houver mídia). */
export async function baixarMidia(db: SupabaseClient, msg: { id: string; id_externo: string | null; tipo: string; conversa_id: string }) {
  if (!msg.id_externo || msg.tipo === "texto" || !UAZ_URL) return null;
  const { data: conv } = await db.from("atendimento_conversas").select("conexao_id, conexao:atendimento_conexoes(identificador)").eq("id", msg.conversa_id).single();
  const { data: tk } = await db.from("atendimento_conexoes_tokens").select("uazapi_token").eq("conexao_id", conv?.conexao_id).maybeSingle();
  if (!tk?.uazapi_token) throw new Error("Conexão sem token da UAZ API.");

  let info: any;
  try {
    info = await pedirDownload(tk.uazapi_token, msg.id_externo, msg.tipo);
  } catch (e) {
    // algumas versões da UAZ pedem o id completo "numero:idDaMensagem"
    const dono = String((conv as any)?.conexao?.identificador || "").replace(/\D/g, "");
    if (!dono || msg.id_externo.includes(":")) throw e;
    info = await pedirDownload(tk.uazapi_token, `${dono}:${msg.id_externo}`, msg.tipo);
  }

  let bytes: Uint8Array;
  let mime = String(info?.mimetype || info?.mimeType || "");
  const link = info?.fileURL || info?.fileUrl || info?.url;
  if (link) {
    const arq = await fetch(link);
    if (!arq.ok) throw new Error(`Falha ao baixar a mídia (${arq.status}).`);
    mime = mime || arq.headers.get("content-type") || "";
    bytes = new Uint8Array(await arq.arrayBuffer());
  } else if (info?.base64Data || info?.base64) {
    const b64 = String(info.base64Data || info.base64).replace(/^data:[^,]+,/, "");
    bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } else {
    throw new Error("A UAZ API não devolveu o arquivo da mídia.");
  }
  if (msg.tipo === "audio" && !mime) mime = "audio/mpeg";

  const caminho = `${msg.conversa_id}/${msg.id}.${extensao(mime)}`;
  const { error } = await db.storage.from(BUCKET).upload(caminho, bytes, { contentType: mime || "application/octet-stream", upsert: true });
  if (error) throw error;
  await db.from("atendimento_mensagens").update({ midia_url: caminho }).eq("id", msg.id);
  return caminho;
}
