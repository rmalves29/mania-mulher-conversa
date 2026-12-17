// Sugestão de resposta por IA (Gemini) enviada para um grupo de WhatsApp.
// Nada é enviado para a cliente: a sugestão vai só para o grupo da equipe.
// Configuração em atendimento_integracoes_tokens, chave "sugestoes_ia":
//   { ativo: true, convite: "<código do link do grupo>", numero: "<número que posta>", grupo_jid?: "...@g.us" }
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const UAZ_URL = (Deno.env.get("UAZAPI_URL") || "").replace(/\/+$/, "");
const UAZ_ADMIN = Deno.env.get("UAZAPI_ADMIN_TOKEN") || "";
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY") || "";
const MODELO = Deno.env.get("GEMINI_MODELO") || "gemini-3.5-flash-lite";
const ESPERA_MS = 25_000; // junta mensagens seguidas da cliente numa sugestão só
const CHAVE = "sugestoes_ia";

const soDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

async function uaz(path: string, init: { method?: string; body?: unknown; token?: string; admin?: boolean } = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (init.admin) headers.admintoken = UAZ_ADMIN;
  if (init.token) headers.token = init.token;
  const res = await fetch(`${UAZ_URL}${path}`, {
    method: init.method || (init.body ? "POST" : "GET"), headers,
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`UAZ ${path} ${res.status}: ${text.slice(0, 200)}`);
  try { return JSON.parse(text); } catch { return text; }
}

let tokenCache: { numero: string; token: string; em: number } | null = null;

// Acha a instância do número que posta (ex.: o do pós-venda) pela chave de administrador da UAZ.
async function tokenDoNumero(numero: string): Promise<string> {
  if (tokenCache && tokenCache.numero === numero && Date.now() - tokenCache.em < 10 * 60_000) return tokenCache.token;
  const lista = await uaz("/instance/all", { admin: true });
  const itens: any[] = Array.isArray(lista) ? lista : (lista?.instances || lista?.data || []);
  const alvo = soDigitos(numero);
  const doNumero = itens.filter((i) => {
    const dono = soDigitos(i?.owner || i?.jid || i?.phone || i?.number);
    return dono && (dono === alvo || dono.endsWith(alvo.slice(-8)) && dono.slice(0, 4) === alvo.slice(0, 4));
  });
  console.log("[sugestao] instâncias do número:", doNumero.map((i) => `${i?.name || "?"}:${i?.status}`).join(", "));
  const achada = doNumero.find((i) => String(i?.status || "").toLowerCase() === "connected") || doNumero[0];
  if (!achada?.token) throw new Error(`Número ${numero} não encontrado entre as instâncias da UAZ.`);
  if (String(achada.status || "").toLowerCase() !== "connected") console.warn("[sugestao] instância do número não está conectada:", achada.status);
  tokenCache = { numero, token: achada.token, em: Date.now() };
  return achada.token;
}

function jidDe(r: any): string | null {
  const cands = [r?.JID, r?.jid, r?.group?.JID, r?.group?.jid, r?.groupInfo?.JID, r?.id, r?.gid];
  for (const c of cands) if (typeof c === "string" && c.includes("@g.us")) return c;
  const s = JSON.stringify(r || {});
  const m = s.match(/\d{10,}(?:-\d+)?@g\.us/);
  return m ? m[0] : null;
}

// Entra no grupo pelo link (uma vez) e guarda o identificador do grupo.
export async function garantirGrupo(db: SupabaseClient, cfg: any, token: string): Promise<string> {
  if (cfg.grupo_jid) return cfg.grupo_jid;
  const link = `https://chat.whatsapp.com/${cfg.convite}`;
  let jid: string | null = null;
  try { jid = jidDe(await uaz("/group/inviteInfo", { token, body: { invitecode: link } })); } catch (e) { console.warn("[sugestao] inviteInfo", e instanceof Error ? e.message : e); }
  try { const r = await uaz("/group/join", { token, body: { invitecode: link } }); jid = jid || jidDe(r); }
  catch (e) { console.warn("[sugestao] join (pode já estar no grupo)", e instanceof Error ? e.message : e); }
  if (!jid) throw new Error("Não consegui identificar o grupo pelo link.");
  cfg.grupo_jid = jid;
  await db.from("atendimento_integracoes_tokens").upsert({ chave: CHAVE, valor: cfg, atualizado_em: new Date().toISOString() });
  return jid;
}

async function configuracao(db: SupabaseClient) {
  const { data } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", CHAVE).maybeSingle();
  return (data?.valor as any) || null;
}

async function gemini(prompt: string): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 1000 },
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${JSON.stringify(j).slice(0, 200)}`);
  return (j?.candidates?.[0]?.content?.parts || []).map((p: any) => p?.text || "").join("").trim();
}

function montarPrompt(conhecimento: any[], rapidas: any[], historico: any[], nome: string) {
  const base = conhecimento.map((k) => `- ${k.assunto}: P: ${k.pergunta} | R: ${k.resposta}`).join("\n");
  const atalhos = rapidas.map((r) => `- ${r.atalho}: ${r.texto}`).join("\n");
  const conversa = historico.map((m) => `${m.direcao === "cliente" ? "CLIENTE" : "LOJA"}: ${m.texto || `[${m.tipo}]`}`).join("\n");
  return `Você é atendente da Mania de Mulher (acessórios e semijoias banhadas, fábrica em Belo Horizonte).
Escreva UMA sugestão de resposta para a atendente enviar à cliente ${nome || ""}, em português do Brasil, tom simpático e direto (como no WhatsApp, pode chamar de "amiga"), no máximo 4 frases.
Regras:
- Use só informações da BASE abaixo. Não invente preço, prazo, estoque ou status de pedido.
- Se precisar de dado que não está na conversa (CEP, número do pedido, foto), peça.
- Se for troca, explique o processo da base. Se for urgência, diga que vai tentar priorizar sem garantir.
- Nunca use a palavra "brinde" (use "presente").
- Se a última mensagem não pede resposta (ex.: "ok", "obrigada", figurinha), responda apenas: SEM_SUGESTAO
Responda só com o texto da mensagem, sem aspas e sem explicações.

BASE DE CONHECIMENTO:
${base || "(vazia)"}

RESPOSTAS RÁPIDAS DA LOJA:
${atalhos || "(nenhuma)"}

CONVERSA (mais antiga para a mais recente):
${conversa}`;
}

// Gera e envia a sugestão de uma conversa. Espera um pouco e só segue se a mensagem
// que disparou ainda for a última da cliente (evita uma sugestão por mensagem).
export async function sugerirResposta(db: SupabaseClient, conversaId: string, mensagemId: string, opts: { esperar?: boolean } = {}) {
  if (!GEMINI_KEY || !UAZ_URL || !UAZ_ADMIN) return { ignorado: "faltam segredos" };
  const cfg = await configuracao(db);
  if (!cfg?.ativo || !cfg?.convite || !cfg?.numero) return { ignorado: "sugestões desligadas" };

  if (opts.esperar !== false) await new Promise((r) => setTimeout(r, ESPERA_MS));

  const { data: ultimas } = await db.from("atendimento_mensagens")
    .select("id, direcao, tipo, texto, enviada_em, nota_interna")
    .eq("conversa_id", conversaId).eq("nota_interna", false)
    .order("enviada_em", { ascending: false }).limit(20);
  const hist = (ultimas || []).reverse();
  const ultima = hist[hist.length - 1];
  if (!ultima || ultima.direcao !== "cliente") return { ignorado: "loja já respondeu" };
  if (opts.esperar !== false && ultima.id !== mensagemId) return { ignorado: "chegou mensagem mais nova" };

  const { data: conv } = await db.from("atendimento_conversas")
    .select("id, conexao_id, contato:atendimento_contatos(nome, telefone, instagram_usuario), conexao:atendimento_conexoes(nome, canal)")
    .eq("id", conversaId).maybeSingle();
  const contato: any = (conv as any)?.contato || {};
  const conexao: any = (conv as any)?.conexao || {};
  const nome = contato.nome || contato.instagram_usuario || contato.telefone || "Cliente";

  const [{ data: conhecimento }, { data: rapidas }] = await Promise.all([
    db.from("atendimento_conhecimento").select("assunto, pergunta, resposta").neq("status", "rejeitada").limit(200),
    db.from("atendimento_respostas_rapidas").select("atalho, texto").eq("ativo", true).limit(100),
  ]);

  const texto = await gemini(montarPrompt(conhecimento || [], rapidas || [], hist, nome));
  if (!texto || texto.includes("SEM_SUGESTAO")) return { ignorado: "sem sugestão" };

  // Mensagens da cliente desde a última resposta da loja
  const daCliente: string[] = [];
  for (let i = hist.length - 1; i >= 0 && hist[i].direcao === "cliente"; i--) daCliente.unshift(hist[i].texto || `[${hist[i].tipo}]`);

  const canal = conexao.canal === "instagram" ? "Instagram" : "WhatsApp";
  const msg = `💬 *${nome}* · ${canal} ${conexao.nome || ""}${contato.telefone ? `\n📱 ${contato.telefone}` : ""}
*Cliente:* ${daCliente.join(" / ").slice(0, 700)}

✍️ *Sugestão de resposta:*
${texto}`;

  const token = await tokenDoNumero(cfg.numero);
  const grupo = await garantirGrupo(db, cfg, token);
  await uaz("/send/text", { token, body: { number: grupo, text: msg } });
  return { enviada: true };
}
