// Sugestão de resposta por IA (Gemini) enviada para um grupo de WhatsApp.
// Nada é enviado para a cliente: a sugestão vai só para o grupo da equipe.
// Configuração em atendimento_integracoes_tokens, chave "sugestoes_ia":
//   { ativo: true, convite: "<código do link do grupo>", numero: "<número que posta>", grupo_jid?: "...@g.us" }
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { acharVariante, buscarProdutos, criarRascunho, type ProdutoShopify } from "./shopify.ts";
import { baixarMidia, BUCKET } from "./whatsapp-midia.ts";
import { consultarCliente } from "./consultas-cliente.ts";
import { avaliarAutomatico } from "./resposta-automatica.ts";
import type { Decisao } from "./regras-automaticas.ts";
import { faqAutomatica } from "./faq-automatica.ts";

const UAZ_URL = (Deno.env.get("UAZAPI_URL") || "").replace(/\/+$/, "");
const UAZ_ADMIN = Deno.env.get("UAZAPI_ADMIN_TOKEN") || "";
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY") || "";
// Segunda chave do Gemini (opcional): usada quando a primeira estoura a cota do dia
const GEMINI_KEY_2 = Deno.env.get("GEMINI_API_KEY_2") || "";
let chave2Ate = 0;
const chaveGemini = () => (GEMINI_KEY_2 && Date.now() < chave2Ate ? GEMINI_KEY_2 : GEMINI_KEY);
function trocarChaveSeCota(status: number, corpo: string): boolean {
  if (status === 429 && /quota/i.test(corpo) && GEMINI_KEY_2 && Date.now() >= chave2Ate) { chave2Ate = Date.now() + 6 * 3600_000; console.warn("[ia] cota da 1ª chave do Gemini esgotada, usando a 2ª"); return true; }
  return false;
}
const MODELO = Deno.env.get("GEMINI_MODELO") || "gemini-3.5-flash-lite";
const ESPERA_MS = 12_000; // junta mensagens seguidas da cliente numa sugestão só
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

// Reserva: quando a cota do Gemini acaba, as chamadas de texto vão para a Groq (precisa do segredo GROQ_API_KEY).
const GROQ_KEY = Deno.env.get("GROQ_API_KEY") || "";
// llama-3.3-70b-versatile foi desligado pela Groq em 16/08/2026; o substituto indicado é o gpt-oss-120b.
const GROQ_MODELO = Deno.env.get("GROQ_MODELO") || "openai/gpt-oss-120b";
let geminiEsgotadoAte = 0; // depois de um "quota exceeded", evita bater no Gemini por 30 min (por instância)

let groqEsgotadoAte = 0;
async function gemini(prompt: string, comoJson = false): Promise<string> {
  // Texto vai primeiro para a Groq (fotos e áudios continuam no Gemini, em geminiPartes).
  // Se a Groq falhar ou bater o limite, cai no Gemini (chave 1, chave 2).
  if (GROQ_KEY && Date.now() >= groqEsgotadoAte) {
    try { return await groqUmaVez(prompt, comoJson); }
    catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Limite por minuto (TPM/RPM): pausa 1 min; limite do dia (TPD/RPD): pausa 10 min
      if (/Groq 429/.test(msg)) groqEsgotadoAte = Date.now() + (/per day|TPD|RPD/i.test(msg) ? 10 : 1) * 60_000;
      console.warn("[ia] Groq falhou, usando o Gemini:", msg.slice(0, 400));
    }
  }
  // Tenta de novo quando o Gemini está sobrecarregado (503) ou no limite por minuto (429)
  for (let tentativa = 0; ; tentativa++) {
    try { return await geminiUmaVez(prompt, comoJson); }
    catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Cota do dia acabou: passa direto para a reserva
      if (/Gemini 429/.test(msg) && /quota/i.test(msg) && GROQ_KEY && Date.now() >= groqEsgotadoAte) {
        geminiEsgotadoAte = Date.now() + 30 * 60_000;
        console.warn("[ia] cota do Gemini esgotada, usando a Groq");
        return await groqUmaVez(prompt, comoJson);
      }
      if (tentativa >= 2 || !/Gemini (503|429|500)/.test(msg)) {
        if (GROQ_KEY && Date.now() >= groqEsgotadoAte && /Gemini (503|429|500)/.test(msg)) return await groqUmaVez(prompt, comoJson);
        throw e;
      }
      await new Promise((r) => setTimeout(r, tentativa === 0 ? 4000 : 10000));
    }
  }
}

async function groqUmaVez(prompt: string, comoJson: boolean): Promise<string> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_KEY}` },
    body: JSON.stringify({
      model: GROQ_MODELO, temperature: 0.4, max_completion_tokens: 3000,
      // gpt-oss pensa antes de responder: pouco raciocínio e sem devolver o raciocínio no texto.
      ...(/gpt-oss/.test(GROQ_MODELO) ? { reasoning_effort: "low", include_reasoning: false } : {}),
      messages: [{ role: "user", content: comoJson ? `${prompt}\n\nResponda apenas com um objeto JSON válido.` : prompt }],
      ...(comoJson ? { response_format: { type: "json_object" } } : {}),
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Groq ${res.status}: ${JSON.stringify(j).slice(0, 500)}`);
  return String(j?.choices?.[0]?.message?.content || "").trim();
}

async function geminiPartes(partes: unknown[]): Promise<string> {
  for (let tentativa = 0; ; tentativa++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": chaveGemini() },
      body: JSON.stringify({ contents: [{ role: "user", parts: partes }], generationConfig: { temperature: 0, maxOutputTokens: 2000 } }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) return (j?.candidates?.[0]?.content?.parts || []).map((p: any) => p?.text || "").join("").trim();
    if (trocarChaveSeCota(res.status, JSON.stringify(j))) continue;
    if (tentativa >= 2 || ![429, 500, 503].includes(res.status)) throw new Error(`Gemini ${res.status}: ${JSON.stringify(j).slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, tentativa === 0 ? 4000 : 10000));
  }
}

async function geminiUmaVez(prompt: string, comoJson: boolean): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": chaveGemini() },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 1000, ...(comoJson ? { responseMimeType: "application/json" } : {}) },
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (trocarChaveSeCota(res.status, JSON.stringify(j))) return await geminiUmaVez(prompt, comoJson);
    throw new Error(`Gemini ${res.status}: ${JSON.stringify(j).slice(0, 200)}`);
  }
  return (j?.candidates?.[0]?.content?.parts || []).map((p: any) => p?.text || "").join("").trim();
}

// Data e hora em Belo Horizonte, com o próximo dia útil, para a IA responder prazos e horários certos
function statusLoja(agora = new Date()) {
  const tz = "America/Sao_Paulo";
  const ds = (d: Date) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d));
  const f = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: tz, ...o }).format(d);
  const min = Number(f(agora, { hour: "2-digit", hour12: false })) * 60 + Number(f(agora, { minute: "2-digit" }));
  const aberto = ds(agora) >= 1 && ds(agora) <= 5 && min >= 480 && min < 1020;
  let prox = new Date(agora.getTime() + 86400000);
  while ([0, 6].includes(ds(prox))) prox = new Date(prox.getTime() + 86400000);
  return { aberto, hoje: f(agora, { weekday: "long" }), proximo: f(prox, { weekday: "long" }) };
}

function agoraNaLoja(agora = new Date()) {
  const tz = "America/Sao_Paulo";
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: tz, ...o }).format(d);
  const diaSemana = (d: Date) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d));
  const dia = diaSemana(agora);
  const minutos = Number(fmt(agora, { hour: "2-digit", hour12: false })) * 60 + Number(fmt(agora, { minute: "2-digit" }));
  const util = dia >= 1 && dia <= 5;
  const aberto = util && minutos >= 8 * 60 && minutos < 17 * 60;
  const aindaPostaHoje = util && minutos < 16 * 60;
  let prox = new Date(agora.getTime() + 24 * 3600 * 1000);
  while ([0, 6].includes(diaSemana(prox))) prox = new Date(prox.getTime() + 24 * 3600 * 1000);
  return `AGORA: ${fmt(agora, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}, ${fmt(agora, { hour: "2-digit", minute: "2-digit" })} (horário de Brasília).
- Loja ${aberto ? "ABERTA agora" : "FECHADA agora"} (atendimento, separação, postagem e retirada: segunda a sexta, 8h às 17h; postagem diária até 16h; não abrimos sábado, domingo e feriado).
- ${aindaPostaHoje ? "Ainda dá para postar hoje (pedidos prontos até 16h)." : "Hoje NÃO há mais postagem."} Próximo dia útil: ${fmt(prox, { weekday: "long", day: "2-digit", month: "2-digit" })}.`;
}

export { agoraNaLoja };

function montarPrompt(conhecimento: any[], rapidas: any[], historico: any[], nome: string, consultas = "") {
  const base = conhecimento.map((k) => `- ${k.assunto}: P: ${k.pergunta} | R: ${k.resposta}`).join("\n");
  const atalhos = rapidas.map((r) => `- ${r.atalho}: ${r.texto}`).join("\n");
  const conversa = historico.map((m) => `${m.direcao === "cliente" ? "CLIENTE" : "LOJA"}: ${String(m.texto || "").replace(/https?:\/\/\S+/g, "[link]") || `[${m.tipo}]`}`).join("\n");
  return `Você é atendente da Mania de Mulher (acessórios e semijoias banhadas, fábrica em Belo Horizonte).
Escreva UMA sugestão de resposta para a atendente enviar à cliente ${nome || ""}, em português do Brasil, tom simpático e direto (como no WhatsApp, pode chamar de "amiga"), no máximo 4 frases.
${agoraNaLoja()}
Leve o dia e a hora em conta: se a cliente perguntar se posta/entrega/retira hoje e a loja estiver fechada ou já passou das 16h, diga com clareza que hoje não tem (ex.: "hoje é sábado e não trabalhamos") e quando será (próximo dia útil). Fora do horário (noite, fim de semana, feriado), RESPONDA NORMALMENTE tudo o que dá para resolver com a BASE e os DADOS CONSULTADOS: status do pedido, código de rastreio de pedido já enviado, dúvidas da base, como comprar pelo site etc. NÃO comece dizendo que a loja está fechada nesses casos. Só avise que hoje não tem atendimento e que a equipe responde no próximo dia útil quando o caso PRECISA da equipe: retirada na fábrica/showroom, algo que você não consegue consultar (pedido não encontrado, peça específica que não está na base, estoque/encomenda), negociação ou encaminhamento.

Regras:
- Use só informações da BASE abaixo. Não invente preço, prazo, estoque ou status de pedido.
- Se precisar de dado que não está na conversa (CEP, número do pedido, foto), peça.
- Se for troca, explique o processo da base. Se for urgência, diga que vai tentar priorizar sem garantir.
- Nunca use a palavra "brinde" (use "presente").
- Para combinar com roupa/vestido, siga o GUIA DE CORES da base. Se ainda não souber o tipo de peça ou dourado/prata, pergunte isso na resposta, mas já mande opções do guia.
- Em "buscar", use o NOME DO KIT + a COR indicada no guia (ex.: "Rainha Esmeralda", "Londres Oliva", "Josy Pink", "Manhattan Cristal"); todas as palavras do termo precisam estar no nome do produto. Use só a cor quando o guia não citar kit.
- Se a cliente pedir sugestão de peças (ex.: "o que combina com marsala", "tem colar dourado?", "quero algo para vestido verde"), use seu conhecimento de moda para escolher cores e tipos de peça que combinam e coloque em "buscar" de 1 a 3 termos curtos que apareçam no NOME dos produtos (ex.: "Dourado", "Nude", "Verde Oliva", "Pérola", "Kit"). Nesse caso a resposta deve dizer que vai mandar algumas opções.
- Se a última mensagem não pede resposta (ex.: "ok", "obrigada", figurinha), use "resposta": "SEM_SUGESTAO".
- Se a cliente reclamar, estiver irritada, citar Procon/Reclame Aqui/lei do consumidor, pedir reembolso/estorno, relatar defeito ou se os DADOS CONSULTADOS não resolverem a dúvida (ex.: troca aguardando análise há dias, pedido atrasado, não encontrado), marque "encaminhar": true e explique em "motivo" o que a atendente precisa ver. Mesmo assim escreva uma resposta acolhedora dizendo que vai verificar.
- LEIA A CONVERSA INTEIRA, do início ao fim, antes de responder. Primeiro identifique a situação: (a) a cliente está ESCOLHENDO/COMPRANDO (ainda não tem pedido) ou (b) fala de um PEDIDO JÁ FEITO. Na situação (a) NUNCA peça número do pedido nem e-mail para "localizar pedido": ajude a fechar a compra.
- Fechar compra: quando a cliente quiser finalizar, marque "encaminhar": true, motivo "finalizar pedido", e resuma as peças, quantidades e valores já informados. Nunca crie pedido nem envie link de pagamento. Diga apenas que vai conferir os detalhes para finalizar.
- Só cite valores que aparecem ESCRITOS na conversa ou nos dados consultados. Nunca calcule, estime ou invente preço de kit ou peça.
- Responda exatamente o que a cliente perguntou agora, de forma curta. Não misture regras de outros assuntos que ela não pediu (ex.: não fale de urgência/prioridade de envio se ela só perguntou horário).
- Se a cliente quiser retirar/buscar peça no sábado (ou domingo/feriado): diga que não abrimos aos sábados e que vai verificar com a equipe se a peça fica pronta para retirar ainda hoje; marque "encaminhar": true com motivo "retirada no sábado — ver se a peça fica pronta para retirar hoje".\n- Quando a cliente falar de um pedido/compra e os DADOS CONSULTADOS não mostrarem esse pedido, peça o NÚMERO DO PEDIDO ou o E-MAIL usado na compra para verificar antes de dar qualquer previsão (se ela disser que não sabe o número, peça o e-mail e o nome completo). Não peça CPF.
- Se os DADOS CONSULTADOS mostrarem o pedido, cite o número do pedido e a situação (ex.: "seu pedido #4902 está com o pagamento confirmado e aguardando separação").
- NUNCA diga que o pedido será enviado num dia específico. Diga quando a loja volta a trabalhar e que a postagem é feita em até 3 dias úteis após o pagamento, e que o rastreio chega no e-mail.
- Peças personalizadas não têm troca nem devolução. Peças podem ser trocadas ou devolvidas em até 7 dias corridos após o recebimento, pelo Troque Fácil.
Responda SOMENTE com JSON no formato {"resposta": "texto da mensagem", "encaminhar": false, "motivo": "", "resumo": "quando encaminhar: resumo da conversa em 2-3 frases para a atendente (o que a cliente quer, pedido/peças, o que já foi combinado)", "pedido": [{"produto": "nome no site", "quantidade": 1, "preco_combinado": null}], "buscar": [{"kit": "nome do kit ou vazio", "cor": "cor do ACESSÓRIO"}]} (buscar vazio quando não for pedido de produto). A "cor" é sempre a do acessório indicada no guia (ex.: vestido pink → {"kit": "Rainha", "cor": "Esmeralda"} e {"kit": "Scarlat", "cor": "Azul"}), nunca a cor do vestido.

BASE DE CONHECIMENTO:
${base || "(vazia)"}

RESPOSTAS RÁPIDAS DA LOJA:
${atalhos || "(nenhuma)"}

DADOS CONSULTADOS NOS SISTEMAS (use para responder status de pedido, rastreio e troca; não invente nada além disso):
${consultas || "(nenhuma consulta para esta mensagem)"}

CONVERSA (mais antiga para a mais recente):
${conversa}`;
}

// Encaminha a conversa para uma atendente cadastrada, com o resumo da IA como nota interna.
// Escolhe a atendente já responsável; senão a ativa (de preferência online) com menos conversas abertas.
async function encaminharConversa(db: SupabaseClient, conversaId: string, motivo: string, resumo: string) {
  const { data: conv } = await db.from("atendimento_conversas").select("atendente_id").eq("id", conversaId).single();
  let para: { id: string; nome: string } | null = null;
  if (conv?.atendente_id) {
    const { data } = await db.from("atendimento_atendentes").select("id, nome").eq("id", conv.atendente_id).eq("ativo", true).maybeSingle();
    para = data;
  }
  if (!para) {
    const { data: todas } = await db.from("atendimento_atendentes").select("id, nome, papel, online").eq("ativo", true);
    const cand = await Promise.all((todas || []).map(async (a: any) => {
      const { count } = await db.from("atendimento_conversas").select("id", { count: "exact", head: true }).eq("atendente_id", a.id).in("status", ["novo", "em_atendimento"]);
      return { ...a, abertas: count || 0 };
    }));
    cand.sort((a: any, b: any) => (Number(b.online) - Number(a.online)) || (Number(a.papel === "admin") - Number(b.papel === "admin")) || (a.abertas - b.abertas));
    para = cand[0] || null;
  }
  const nota = `🤖 Encaminhado pela IA — ${motivo}\n\nResumo: ${resumo}`;
  await db.from("atendimento_mensagens").insert({ conversa_id: conversaId, direcao: "ia", origem: "automatica", tipo: "texto", texto: nota, nota_interna: true, enviada_em: new Date().toISOString() });
  if (para) {
    await db.from("atendimento_conversas").update({ transferida_em: new Date().toISOString() }).eq("id", conversaId);
    if (conv?.atendente_id !== para.id) {
      await db.from("atendimento_conversas").update({ atendente_id: para.id }).eq("id", conversaId);
      await db.from("atendimento_transferencias").insert({ conversa_id: conversaId, de_atendente_id: conv?.atendente_id || null, para_atendente_id: para.id, nota });
    }
  }
  return para?.nome || null;
}

export const classificarComGemini = (prompt: string) => gemini(prompt, true);

// Resposta automática aprovada: envia direto para a cliente (sem grupo) e, se for o caso, encaminha com nota interna.
// Só entra aqui quando a regra em regras-automaticas.ts decidiu; liga-se com "automatico": true na configuração "sugestoes_ia".
async function aplicarAutomatica(db: SupabaseClient, conversaId: string, d: Decisao, ultimaClienteEm: string, regId: string, pergunta: string) {
  const { data: conv } = await db.from("atendimento_conversas")
    .select("id, status, conexao_id, contato:atendimento_contatos(telefone)").eq("id", conversaId).maybeSingle();
  const fone = soDigitos((conv as any)?.contato?.telefone);
  if (!conv || !fone) throw new Error("conversa sem telefone");
  // Alguém da equipe respondeu enquanto a IA consultava: não envia nada
  const { count } = await db.from("atendimento_mensagens").select("id", { count: "exact", head: true })
    .eq("conversa_id", conversaId).neq("direcao", "cliente").eq("nota_interna", false).gt("enviada_em", ultimaClienteEm);
  if (count) throw new Error("conversa já respondida");
  const { data: tk } = await db.from("atendimento_conexoes_tokens").select("uazapi_token").eq("conexao_id", (conv as any).conexao_id).maybeSingle();
  if (!tk?.uazapi_token) throw new Error("número da conversa sem conexão");
  const r = await uaz("/send/text", { token: tk.uazapi_token, body: { number: fone, text: d.texto } });
  // A partir daqui a cliente já recebeu: falhas de gravação só são registradas, nunca geram segunda resposta
  try {
    const enviadaEm = new Date().toISOString();
    const idExterno = r?.messageid || r?.id || r?.key?.id || null;
    await db.from("atendimento_mensagens").insert({
      conversa_id: conversaId, direcao: "ia", origem: "automatica", tipo: "texto", texto: d.texto,
      id_externo: idExterno ? String(idExterno) : null, nota_interna: false, enviada_em: enviadaEm, autor_nome: "IA (automática)",
    });
    if (d.acao === "encaminhar") {
      // Continua na fila de quem precisa responder: só atualiza a hora e encaminha com a nota
      await db.from("atendimento_conversas").update({ ultima_mensagem_em: enviadaEm }).eq("id", conversaId);
      await encaminharConversa(db, conversaId, d.motivo, d.nota);
    } else {
      await db.from("atendimento_conversas").update({
        ultima_mensagem_em: enviadaEm, ultima_mensagem_direcao: "atendente", aguardando_resposta_desde: null,
        status: (conv as any).status === "finalizado" ? "finalizado" : "aguardando_cliente",
      }).eq("id", conversaId);
    }
    await db.from("atendimento_sugestoes").update({
      pergunta, sugestao: d.texto, resposta_final: d.texto, status: "aprovada", decidido_em: enviadaEm,
    }).eq("id", regId);
  } catch (e) { console.error("[automatica] gravação após envio", e instanceof Error ? e.message : e); }
}

// Transcreve áudio da cliente com o Gemini e guarda em atendimento_mensagens.transcricao
export async function transcrever(db: SupabaseClient, m: any): Promise<string | null> {
  if (m.transcricao) return m.transcricao;
  try {
    let caminho = m.midia_url as string | null;
    if (!caminho) caminho = await baixarMidia(db, m);
    if (!caminho) return null;
    const { data: arq, error } = await db.storage.from(BUCKET).download(caminho);
    if (error || !arq) throw error || new Error("áudio não encontrado");
    const bytes = new Uint8Array(await arq.arrayBuffer());
    if (bytes.length > 15 * 1024 * 1024) return null;
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const mime = caminho.endsWith(".mp3") ? "audio/mpeg" : caminho.endsWith(".ogg") ? "audio/ogg" : (arq.type || "audio/mpeg");
    const texto = await geminiPartes([
      { text: "Transcreva este áudio em português do Brasil, exatamente como foi falado, sem comentários. Se não houver fala, responda [sem fala]." },
      { inline_data: { mime_type: mime, data: btoa(bin) } },
    ]);
    const t = texto.trim();
    if (t) await db.from("atendimento_mensagens").update({ transcricao: t }).eq("id", m.id);
    return t || null;
  } catch (e) {
    console.warn("[sugestao] transcrição", e instanceof Error ? e.message : e);
    return null;
  }
}

// Gera e envia a sugestão de uma conversa. Espera um pouco e só segue se a mensagem
// que disparou ainda for a última da cliente (evita uma sugestão por mensagem).
export async function sugerirResposta(db: SupabaseClient, conversaId: string, mensagemId: string, opts: { esperar?: boolean } = {}) {
  if (!GEMINI_KEY || !UAZ_URL || !UAZ_ADMIN) return { ignorado: "faltam segredos" };
  const cfg = await configuracao(db);
  if (!cfg?.ativo || !cfg?.convite || !cfg?.numero) return { ignorado: "sugestões desligadas" };

  if (opts.esperar !== false) await new Promise((r) => setTimeout(r, ESPERA_MS));

  const { data: ultimas } = await db.from("atendimento_mensagens")
    .select("id, id_externo, conversa_id, direcao, tipo, texto, midia_url, transcricao, enviada_em, nota_interna")
    .eq("conversa_id", conversaId).eq("nota_interna", false)
    .order("enviada_em", { ascending: false }).limit(60);
  const hist = (ultimas || []).reverse();
  const ultima = hist[hist.length - 1];
  if (!ultima || ultima.direcao !== "cliente") return { ignorado: "loja já respondeu" };
  if (opts.esperar !== false && ultima.id !== mensagemId) return { ignorado: "chegou mensagem mais nova" };
  // Áudios da cliente desde a última resposta da loja: transcreve para a IA e para quem acompanha no grupo
  // Transcreve os áudios das últimas 8 mensagens (cliente e loja), para a IA entender o contexto
  for (let i = hist.length - 1; i >= Math.max(0, hist.length - 8); i--) {
    if (hist[i].tipo === "audio") {
      const t = await transcrever(db, hist[i]);
      if (t) { hist[i].transcricao = t; hist[i].texto = `🎤 (áudio) ${t}`; }
    }
  }
  // Só figurinha/mídia sem texto nem áudio transcrito: não sugere
  const textosCliente: string[] = [];
  for (let i = hist.length - 1; i >= 0 && hist[i].direcao === "cliente"; i--) if ((hist[i].tipo === "texto" || hist[i].transcricao) && hist[i].texto) textosCliente.push(hist[i].texto);
  if (!textosCliente.length) return { ignorado: "sem texto da cliente" };
  // Trava: uma sugestão por mensagem (evita duplicar quando a varredura e o webhook disparam juntos)
  const { data: trava, error: eTrava } = await db.from("atendimento_sugestoes")
    .insert({ conversa_id: conversaId, mensagem_id: ultima.id, pergunta: "", sugestao: "" }).select("id, codigo").single();
  if (eTrava || !trava) return { ignorado: "já sugerida" };
  try {
    return await gerarEEnviar(db, cfg, conversaId, hist, trava);
  } catch (e) {
    await db.from("atendimento_sugestoes").delete().eq("id", trava.id);
    throw e;
  }
}

async function gerarEEnviar(db: SupabaseClient, cfg: any, conversaId: string, hist: any[], reg: { id: string; codigo: number }) {

  const { data: conv } = await db.from("atendimento_conversas")
    .select("id, conexao_id, contato:atendimento_contatos(nome, telefone, instagram_usuario), conexao:atendimento_conexoes(nome, canal)")
    .eq("id", conversaId).maybeSingle();
  const contato: any = (conv as any)?.contato || {};
  const conexao: any = (conv as any)?.conexao || {};
  const nome = contato.nome || contato.instagram_usuario || contato.telefone || "Cliente";

  // Perguntas simples (atacado, horário, cashback, showroom, sábado, alergia, pagamento): envia o texto aprovado da base,
  // sem IA, quando a cliente perguntou só disso. Desliga com "faq_automatico": false na configuração "sugestoes_ia".
  if (cfg.faq_automatico !== false && conexao.canal === "whatsapp") {
    try {
      const daCliente: string[] = [];
      for (let i = hist.length - 1; i >= 0 && hist[i].direcao === "cliente"; i--) {
        if (hist[i].tipo !== "texto" && !hist[i].transcricao) { daCliente.length = 0; break; } // mídia: deixa para a equipe
        if (hist[i].texto) daCliente.unshift(String(hist[i].texto).replace(/^🎤 \(áudio\) /, ""));
      }
      const faq = daCliente.length ? faqAutomatica(daCliente.join(" / ")) : null;
      if (faq) {
        const { data: k } = await db.from("atendimento_conhecimento").select("resposta").eq("assunto", faq.base).eq("status", "aprovada").limit(1).maybeSingle();
        if (k?.resposta) {
          const ult = hist[hist.length - 1];
          const d: Decisao = faq.encaminhar
            ? { acao: "encaminhar", regra: `faq_${faq.assunto}`, texto: String(k.resposta), motivo: faq.encaminhar.motivo, nota: faq.encaminhar.nota }
            : { acao: "responder", regra: `faq_${faq.assunto}`, texto: String(k.resposta), motivo: "", nota: "" };
          await aplicarAutomatica(db, conversaId, d, ult.enviada_em, reg.id, daCliente.join(" / ").slice(0, 1200));
          console.log("[faq]", conversaId, faq.assunto);
          try {
            const token = await tokenDoNumero(cfg.numero);
            const grupo = await garantirGrupo(db, cfg, token);
            await uaz("/send/text", { token, body: { number: grupo, text: `🤖 *Respondida automaticamente* (${faq.base}) · ${nome}\n*Cliente:* ${daCliente.join(" / ").slice(0, 300)}${faq.encaminhar ? `\n⚠️ Encaminhada para atendente: ${faq.encaminhar.motivo}` : ""}` } });
          } catch (e) { console.warn("[faq] aviso no grupo", e instanceof Error ? e.message : e); }
          return { automatica: true, faq: faq.assunto };
        }
      }
    } catch (e) { console.warn("[faq] não aplicada, segue normal:", e instanceof Error ? e.message : e); }
  }

  // Regras aprovadas de resposta automática (pedido/rastreio e troca). Se nenhuma se aplica, segue para o grupo.
  if (cfg.automatico === true && conexao.canal === "whatsapp") {
    let enviada = false;
    try {
      const av = await avaliarAutomatico(db, { telefone: contato.telefone || null, hist, classificar: classificarComGemini });
      console.log("[automatica]", conversaId, av.decisao ? `${av.decisao.acao}:${av.decisao.regra}` : `sem regra (${av.porque})`);
      if (av.decisao) {
        const ult = hist[hist.length - 1];
        const perguntaAuto = hist.filter((m: any, i: number) => m.direcao === "cliente" && hist.slice(i).every((x: any) => x.direcao === "cliente")).map((m: any) => m.texto || `[${m.tipo}]`).join(" / ").slice(0, 1200);
        await aplicarAutomatica(db, conversaId, av.decisao, ult.enviada_em, reg.id, perguntaAuto);
        enviada = true;
        return { automatica: true, acao: av.decisao.acao, regra: av.decisao.regra };
      }
    } catch (e) {
      console.warn("[automatica] não aplicada, segue para o grupo:", e instanceof Error ? e.message : e);
      if (enviada) return { automatica: true };
    }
  }

  const [{ data: conhecimento }, { data: rapidas }] = await Promise.all([
    db.from("atendimento_conhecimento").select("assunto, pergunta, resposta").neq("status", "rejeitada").limit(200),
    db.from("atendimento_respostas_rapidas").select("atalho, texto").eq("ativo", true).limit(100),
  ]);

  const textoRecente = hist.slice(-6).filter((m: any) => m.direcao === "cliente").map((m: any) => m.texto || "").join(" ");
  const consultas = conexao.canal === "instagram" ? "" : await consultarCliente(db, contato.telefone || null, textoRecente);
  const bruto = await gemini(montarPrompt(conhecimento || [], rapidas || [], hist, nome, consultas), true);
  let saida: { resposta?: string; encaminhar?: boolean; motivo?: string; resumo?: string; pedido?: { produto?: string; quantidade?: number; preco_combinado?: number | null }[]; buscar?: Array<string | { kit?: string; cor?: string }> } = {};
  try { saida = JSON.parse(bruto.replace(/^```(?:json)?|```$/g, "").trim()); } catch { saida = { resposta: bruto }; }
  let texto = String(saida.resposta || "").trim();
  if (!texto || texto.includes("SEM_SUGESTAO")) { await db.from("atendimento_sugestoes").update({ status: "rejeitada", pergunta: "(sem sugestão)", sugestao: "SEM_SUGESTAO" }).eq("id", reg.id); return { ignorado: "sem sugestão" }; }

  console.log("[sugestao] termos de busca:", JSON.stringify(saida.buscar || []));
  // Produtos da Shopify que combinam com o pedido da cliente (só com estoque)
  const produtos: ProdutoShopify[] = [];
  for (const item of (saida.buscar || []).slice(0, 3)) {
    const kit = typeof item === "string" ? item : String(item?.kit || "");
    const cor = typeof item === "string" ? "" : String(item?.cor || "");
    // Tenta kit + cor; se não achar, só a cor do acessório (nunca só o kit, que traz todas as cores)
    const tentativas = [[kit, cor].filter(Boolean).join(" "), cor].filter((t, i, a) => t && a.indexOf(t) === i);
    for (const termo of tentativas) try {
      const achados = await buscarProdutos(db, termo, 8);
      if (!achados.length) continue;
      let deste = 0;
      for (const p of achados) {
        if (produtos.length >= 4 || deste >= 2) break;
        if ((p.estoque === null || p.estoque > 0) && !produtos.some((x) => x.url === p.url)) { produtos.push(p); deste++; }
      }
      break;
    } catch (e) { console.warn("[sugestao] shopify", e instanceof Error ? e.message : e); }
  }
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (produtos.length) texto += "\n\n" + produtos.map((p) => `• ${p.nome} – ${brl(p.preco)}\n${p.url}`).join("\n");

  // Pedido identificado pela IA: monta rascunho na Shopify com link de pagamento; se não der, encaminha
  let rascunho: { nome?: string; link?: string; total: number } | null = null;
  // Pausa temporária: fechamento exclusivamente humano.
  const fechamentoAutomaticoAtivo = false;
  if (!fechamentoAutomaticoAtivo && Array.isArray(saida.pedido) && saida.pedido.length) {
    saida.encaminhar = true;
    saida.motivo = saida.motivo || "finalizar pedido";
    saida.resumo = saida.resumo || `Cliente quer fechar: ${saida.pedido.map(p => `${p.quantidade || 1}x ${p.produto}`).join(", ")}`;
    texto = "Vou conferir os detalhes do seu pedido para finalizar.";
  }
  if (fechamentoAutomaticoAtivo && Array.isArray(saida.pedido) && saida.pedido.length && !saida.encaminhar) {
    try {
      const itens: { variantId: string; quantidade: number }[] = [];
      const linhas: string[] = [];
      for (const it of saida.pedido.slice(0, 10)) {
        const achados = await acharVariante(db, String(it.produto || ""));
        const v = achados.length === 1 && achados[0].variantes.length === 1 ? achados[0].variantes[0] : null;
        if (!v) throw new Error(`não identifiquei com certeza: ${it.produto}`);
        if (it.preco_combinado && Math.abs(Number(it.preco_combinado) - v.preco) > 0.01) throw new Error(`preço combinado diferente do site: ${it.produto}`);
        const qtd = Math.max(1, Number(it.quantidade) || 1);
        itens.push({ variantId: v.id, quantidade: qtd });
        linhas.push(`• ${qtd}x ${achados[0].produto} – ${(v.preco * qtd).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`);
      }
      rascunho = await criarRascunho(db, itens, { telefone: contato.telefone, nome });
      texto += `\n\n${linhas.join("\n")}\nTotal: ${rascunho.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} (+ frete)\nLink para finalizar: ${rascunho.link}`;
    } catch (e) {
      console.warn("[sugestao] pedido", e instanceof Error ? e.message : e);
      saida.encaminhar = true;
      const st = statusLoja();
      texto = st.aberto
        ? "Que bom, amiga! 💖 Vou passar para a nossa atendente conferir as peças e os valores e já te mandar o total com o link de pagamento, tá bom?"
        : `Que bom, amiga! 💖 Hoje (${st.hoje}) não estamos atendendo, mas já deixei anotado: na ${st.proximo} nossa atendente confere as peças e os valores e te manda o total com o link de pagamento, tá bom?`;
      saida.motivo = `finalizar pedido (${e instanceof Error ? e.message : "conferir peças e valores"})`;
      saida.resumo = saida.resumo || `Cliente quer fechar: ${saida.pedido.map((p) => `${p.quantidade || 1}x ${p.produto}${p.preco_combinado ? ` (R$ ${p.preco_combinado})` : ""}`).join(", ")}`;
    }
  }
  let encaminhadaPara: string | null = null;
  if (saida.encaminhar) {
    try { encaminhadaPara = await encaminharConversa(db, conversaId, saida.motivo || "verificar o caso", saida.resumo || ""); }
    catch (e) { console.warn("[sugestao] encaminhar", e instanceof Error ? e.message : e); }
  }
  // Mensagens da cliente desde a última resposta da loja
  const daCliente: string[] = [];
  for (let i = hist.length - 1; i >= 0 && hist[i].direcao === "cliente"; i--) {
    const t = String(hist[i].texto || "").replace(/https?:\/\/\S+/g, "").trim();
    if (t || hist[i].tipo !== "texto") daCliente.unshift(t || `[${hist[i].tipo}]`);
  }

  const canal = conexao.canal === "instagram" ? "Instagram" : "WhatsApp";
  const pergunta = daCliente.join(" / ").slice(0, 1200);
  await db.from("atendimento_sugestoes").update({ pergunta, sugestao: texto }).eq("id", reg.id);

  const cod = codigoLetras(Number(reg?.codigo || 0));
  const msg = `💬 *${nome}* · ${canal} ${conexao.nome || ""}${contato.telefone ? `\n📱 ${contato.telefone}` : ""}
*Cliente:* ${pergunta}

${saida.encaminhar ? `⚠️ *ENCAMINHADO${encaminhadaPara ? ` PARA ${encaminhadaPara.toUpperCase()}` : " PARA ATENDENTE"}:* ${saida.motivo || "verificar o caso"}${saida.resumo ? `\n📝 *Resumo:* ${saida.resumo}` : ""}\n\n` : ""}${rascunho ? `🛒 *Pedido em rascunho criado na Shopify:* ${rascunho.nome} — confira antes de enviar o link\n\n` : ""}${consultas ? `🔎 *Consultado:* ${consultas.includes("TROQUE FÁCIL") ? "Troque Fácil " : ""}${consultas.includes("SHOPIFY") ? "Shopify" : ""}\n\n` : ""}✍️ *Sugestão de resposta:*
${texto}

👉 Responda copiando uma opção:
*${cod} sim* → envia esta sugestão para a cliente
*${cod} não* → não responde
*${cod} não (sua resposta)* → envia a sua resposta para a cliente e corrige a base`;

  const token = await tokenDoNumero(cfg.numero);
  const grupo = await garantirGrupo(db, cfg, token);
  const enviado = await uaz("/send/text", { token, body: { number: grupo, text: msg } });
  const idMsg = enviado?.messageid || enviado?.id || enviado?.key?.id || enviado?.message?.messageid || null;
  if (reg && idMsg) await db.from("atendimento_sugestoes").update({ grupo_msg_id: String(idMsg) }).eq("id", reg.id);
  // Fotos dos produtos sugeridos, para a atendente encaminhar à cliente
  for (const p of produtos) {
    const foto = p.imagemGrande || p.imagem;
    if (!foto) continue;
    await uaz("/send/media", { token, body: { number: grupo, type: "image", file: foto, text: `${cod} · ${p.nome} – ${brl(p.preco)}\n${p.url}` } })
      .catch((e) => console.warn("[sugestao] foto", e instanceof Error ? e.message : e));
  }
  return { enviada: true, codigo: reg?.codigo, produtos: produtos.length };
}

// ---------- aprovação no grupo ----------
// Código curto de 4 letras para cada sugestão (ex.: GKFC), derivado do número da sugestão.
const MOD_COD = 26 ** 4;
export function codigoLetras(n: number): string {
  let v = ((n * 7919 + 12345) % MOD_COD + MOD_COD) % MOD_COD;
  let out = "";
  for (let i = 0; i < 4; i++) { out = String.fromCharCode(65 + (v % 26)) + out; v = Math.floor(v / 26); }
  return out;
}
function numeroDoCodigo(letras: string): number {
  let v = 0;
  for (const ch of letras.toUpperCase()) v = v * 26 + (ch.charCodeAt(0) - 65);
  return Number(((BigInt(v) - 12345n) % BigInt(MOD_COD) + BigInt(MOD_COD)) * 68959n % BigInt(MOD_COD));
}
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function decisao(texto: string): { status: "aprovada" | "rejeitada" | "corrigida"; correcao?: string } | null {
  const t = texto.replace(/#S\d+/gi, "").trim();
  const n = semAcento(t);
  if (/^(aprovad|aprovo|sim\b|ok\b|pode\b|👍|✅)/.test(n)) return { status: "aprovada" };
  if (/^(nao|reprovad|rejeitad|👎|❌)/.test(n)) {
    const resto = t.replace(/^\s*(n[ãa]o|reprovad[oa]|rejeitad[oa]|👎|❌)\s*[:,\-–]?\s*/i, "").trim();
    return resto.length >= 8 ? { status: "corrigida", correcao: resto } : { status: "rejeitada" };
  }
  return null;
}

const textoDa = (m: any) => String(m?.text || m?.content?.text || m?.content || m?.body || m?.message?.conversation || "");

// Envia a resposta aprovada no grupo para a cliente, pelo mesmo número da conversa.
// Não envia se alguém da equipe já respondeu a conversa depois da sugestão.
async function enviarParaCliente(db: SupabaseClient, sug: any, texto: string): Promise<string> {
  const { data: conv } = await db.from("atendimento_conversas")
    .select("id, status, conexao_id, contato:atendimento_contatos(telefone), conexao:atendimento_conexoes(canal)")
    .eq("id", sug.conversa_id).maybeSingle();
  if (!conv) return "⚠️ conversa não encontrada, nada foi enviado.";
  if ((conv as any).conexao?.canal !== "whatsapp") return "⚠️ conversa não é de WhatsApp, nada foi enviado.";
  const { count } = await db.from("atendimento_mensagens").select("id", { count: "exact", head: true })
    .eq("conversa_id", sug.conversa_id).eq("direcao", "atendente").eq("nota_interna", false).gt("enviada_em", sug.criado_em);
  if (count) return "⚠️ a conversa já foi respondida pela equipe, então não enviei para a cliente.";
  const fone = String((conv as any).contato?.telefone || "").replace(/\D/g, "");
  if (!fone) return "⚠️ cliente sem telefone, nada foi enviado.";
  const { data: tk } = await db.from("atendimento_conexoes_tokens").select("uazapi_token").eq("conexao_id", (conv as any).conexao_id).maybeSingle();
  if (!tk?.uazapi_token) return "⚠️ número da conversa sem conexão, nada foi enviado.";
  const enviadaEm = new Date().toISOString();
  const r = await uaz("/send/text", { token: tk.uazapi_token, body: { number: fone, text: texto } });
  const idExterno = r?.messageid || r?.id || r?.key?.id || null;
  await db.from("atendimento_mensagens").insert({
    conversa_id: sug.conversa_id, direcao: "atendente", origem: "sistema", tipo: "texto", texto,
    id_externo: idExterno ? String(idExterno) : null, nota_interna: false, enviada_em: enviadaEm, autor_nome: "IA (aprovada no grupo)",
  });
  await db.from("atendimento_conversas").update({
    ultima_mensagem_em: enviadaEm, ultima_mensagem_direcao: "atendente", aguardando_resposta_desde: null,
    status: (conv as any).status === "novo" ? "em_atendimento" : (conv as any).status,
  }).eq("id", sug.conversa_id);
  return "📤 enviada para a cliente.";
}

// Lê as respostas do grupo e grava na base de conhecimento o que foi aprovado ou corrigido.
// Roda no máximo 1 vez por minuto (é chamado a cada evento do webhook).
export async function lerAprovacoes(db: SupabaseClient, forcar = false) {
  if (!UAZ_URL || !UAZ_ADMIN) return { ignorado: "faltam segredos" };
  const cfg = await configuracao(db);
  if (!cfg?.ativo || !cfg?.grupo_jid || !cfg?.numero) return { ignorado: "sem grupo" };
  const { data: ctl } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", "sugestoes_leitura").maybeSingle();
  const ultima = Number((ctl?.valor as any)?.em || 0);
  if (!forcar && Date.now() - ultima < 60_000) return { ignorado: "lido há pouco" };
  await db.from("atendimento_integracoes_tokens").upsert({ chave: "sugestoes_leitura", valor: { em: Date.now() }, atualizado_em: new Date().toISOString() });

  const desde = new Date(Date.now() - 3 * 24 * 3600_000).toISOString();
  const { data: pendentes } = await db.from("atendimento_sugestoes").select("*").in("status", ["aguardando", "respondida"]).gte("criado_em", desde);
  if (!pendentes?.length) return { pendentes: 0 };

  const token = await tokenDoNumero(cfg.numero);
  const r = await uaz("/message/find", { token, body: { chatid: cfg.grupo_jid, limit: 100 } });
  const msgs: any[] = (Array.isArray(r) ? r : (r?.messages || r?.data || [])).filter((m: any) => !m?.fromMe);
  msgs.sort((a, b) => Number(a?.messageTimestamp || 0) - Number(b?.messageTimestamp || 0));

  let decididas = 0;
  for (const m of msgs) {
    const texto = textoDa(m).trim();
    if (!texto) continue;
    const bruto = JSON.stringify(m);
    // Formato novo: "GKFC sim" | "GKFC não" | "GKFC não (resposta)"
    const novo = texto.match(/^\s*\*?([A-Za-z]{4})\*?\s+\*?(sim|n[ãa]o)\b\*?\s*([\s\S]*)$/i);
    let d: ReturnType<typeof decisao> = null;
    let alvo: any = null;
    if (novo) {
      const num = numeroDoCodigo(novo[1]);
      alvo = pendentes.find((s: any) => ["aguardando", "respondida"].includes(s.status) && Number(s.codigo) === num);
      const resto = novo[3].trim().replace(/^\((.*)\)$/s, "$1").trim();
      d = /^sim$/i.test(novo[2]) ? { status: "aprovada" } : resto.length >= 2 ? { status: "corrigida", correcao: resto } : { status: "rejeitada" };
    } else {
      d = decisao(texto);
      if (!d) continue;
      const codigo = texto.match(/#S(\d+)/i)?.[1];
      alvo = pendentes.find((s: any) => ["aguardando", "respondida"].includes(s.status) && ((s.grupo_msg_id && bruto.includes(s.grupo_msg_id)) || (codigo && String(s.codigo) === codigo)));
    }
    if (!alvo || !d) continue;
    const jaRespondida = alvo.status === "respondida";
    alvo.status = d.status;
    const cod = codigoLetras(Number(alvo.codigo));

    let conhecimentoId: string | null = jaRespondida ? alvo.conhecimento_id || null : null;
    const resposta = d.status === "corrigida" ? d.correcao! : d.status === "aprovada" ? alvo.sugestao : null;
    if (resposta && conhecimentoId) {
      // A IA já tinha aprendido com a resposta da atendente: a decisão do grupo prevalece
      await db.from("atendimento_conhecimento").update({ resposta, status: "aprovada", atualizado_em: new Date().toISOString() }).eq("id", conhecimentoId);
    } else if (resposta) {
      const { data: k } = await db.from("atendimento_conhecimento").insert({
        assunto: `Aprovada no grupo: ${String(alvo.pergunta || "").slice(0, 60)}`, pergunta: alvo.pergunta, resposta,
        exemplos_mensagem_ids: [], vezes_encontrada: 1, status: "aprovada", modo: "sugerir", atualizado_em: new Date().toISOString(),
      }).select("id").single();
      conhecimentoId = k?.id || null;
    }
    await db.from("atendimento_sugestoes").update({
      status: d.status, resposta_final: resposta, conhecimento_id: conhecimentoId, decidido_em: new Date().toISOString(),
    }).eq("id", alvo.id);
    decididas++;

    // Formato novo: "sim" e "não (resposta)" também enviam a resposta para a cliente
    let envio = "";
    if (novo && resposta && !jaRespondida) {
      try { envio = await enviarParaCliente(db, alvo, resposta); }
      catch (e) { envio = `⚠️ não consegui enviar para a cliente: ${e instanceof Error ? e.message : e}`; }
    }
    const aviso = d.status === "rejeitada"
      ? `❌ ${cod}: não será respondida.`
      : `✅ ${cod}: gravada na base${d.status === "corrigida" ? " com a sua correção" : ""}.${envio ? `\n${envio}` : ""}`;
    await uaz("/send/text", { token, body: { number: cfg.grupo_jid, text: aviso } }).catch((e) => console.warn("[sugestao] aviso", e instanceof Error ? e.message : e));
  }
  return { pendentes: pendentes.length, decididas };
}

// Reconhece, nas fotos que a atendente mandou, quais produtos da loja são (compara com as fotos do catálogo da Shopify).
async function base64DaUrl(url: string): Promise<{ mime: string; data: string } | null> {
  const r = await fetch(url); if (!r.ok) return null;
  const b = new Uint8Array(await r.arrayBuffer()); if (b.length > 4 * 1024 * 1024) return null;
  let bin = ""; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return { mime: r.headers.get("content-type") || "image/jpeg", data: btoa(bin) };
}
async function produtosDasFotos(db: SupabaseClient, fotos: any[]): Promise<ProdutoShopify[]> {
  const achados: ProdutoShopify[] = [];
  for (const m of fotos) {
    let caminho = m.midia_url as string | null;
    if (!caminho) caminho = await baixarMidia(db, m);
    if (!caminho) continue;
    const { data: arq } = await db.storage.from(BUCKET).download(caminho);
    if (!arq) continue;
    const bytes = new Uint8Array(await arq.arrayBuffer()); if (bytes.length > 6 * 1024 * 1024) continue;
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const foto = { inline_data: { mime_type: arq.type || "image/jpeg", data: btoa(bin) } };
    // 1) o que é a peça, em palavras que costumam estar no nome dos produtos da loja
    const desc = JSON.parse((await geminiPartes([{ text: 'Foto de semijoia/acessório de uma loja. Responda só JSON {"tipo": "kit|colar|brinco|pulseira|anel|conjunto|outro", "cor": "cor principal das pedras ou do acabamento, uma palavra", "busca": ["até 3 buscas curtas, ex.: kit nude, colar marsala"]}' }, foto])).replace(/^```(?:json)?|```$/g, "").trim() || "{}");
    const candidatos: ProdutoShopify[] = [];
    for (const termo of (Array.isArray(desc?.busca) ? desc.busca : []).slice(0, 3)) {
      for (const p of await buscarProdutos(db, String(termo), 4)) if (p.imagemGrande && !candidatos.some((c) => c.url === p.url)) candidatos.push(p);
      if (candidatos.length >= 6) break;
    }
    if (!candidatos.length) continue;
    // 2) compara a foto da atendente com as fotos do catálogo e só aceita quando for claramente o mesmo produto
    const imgs = (await Promise.all(candidatos.slice(0, 6).map((c) => base64DaUrl(c.imagemGrande!)))) ;
    const partes: unknown[] = [{ text: `A PRIMEIRA imagem é a foto que a atendente mandou. As seguintes são produtos do catálogo, na ordem: ${candidatos.slice(0, 6).map((c, i) => `${i + 1}) ${c.nome}`).join("; ")}. Qual é EXATAMENTE o mesmo produto da primeira foto? Responda só JSON {"numero": N} ou {"numero": 0} se nenhum for claramente o mesmo.` }, foto];
    imgs.forEach((im) => { if (im) partes.push({ inline_data: { mime_type: im.mime, data: im.data } }); });
    const esc = JSON.parse((await geminiPartes(partes)).replace(/^```(?:json)?|```$/g, "").trim() || "{}");
    const n = Number(esc?.numero || 0);
    const escolhido = n > 0 ? candidatos[n - 1] : undefined;
    if (escolhido && !achados.some((a) => a.url === escolhido.url)) achados.push(escolhido);
  }
  return achados;
}

// Aprendizado com a equipe: sugestão sem decisão no grupo há mais de 24 h e já respondida por uma atendente.
// A IA tira da resposta humana só o que vale como regra da loja (casos específicos não entram) e fecha como "respondida".
// Se depois o grupo corrigir ou aprovar, a decisão do grupo substitui o que foi aprendido (lerAprovacoes).
export async function aprenderComEquipe(db: SupabaseClient, forcar = false) {
  if (!GEMINI_KEY) return { ignorado: "sem Gemini" };
  const { data: ctl } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", "sugestoes_aprender").maybeSingle();
  if (!forcar && Date.now() - Number((ctl?.valor as any)?.em || 0) < 90_000) return { ignorado: "aprendido há pouco" };
  await db.from("atendimento_integracoes_tokens").upsert({ chave: "sugestoes_aprender", valor: { em: Date.now() }, atualizado_em: new Date().toISOString() });

  const agora = Date.now();
  const { data: lista } = await db.from("atendimento_sugestoes").select("id, codigo, conversa_id, pergunta, sugestao, criado_em")
    .eq("status", "aguardando").lt("criado_em", new Date(agora - 24 * 3600_000).toISOString())
    .gt("criado_em", new Date(agora - 30 * 24 * 3600_000).toISOString()).order("criado_em", { ascending: true }).limit(15);
  let aprendidas = 0, fechadas = 0;
  const { data: base } = await db.from("atendimento_conhecimento").select("assunto, pergunta").neq("status", "rejeitada").limit(400);
  const jaSabe = (base || []).map((k: any) => `- ${String(k.assunto || "").replace(/^(Aprendido da equipe|Aprovada no grupo): /, "")}: ${String(k.pergunta || "").slice(0, 90)}`);
  for (const sug of lista || []) {
    // Respostas da atendente depois da sugestão, até a cliente voltar a escrever
    const { data: msgs } = await db.from("atendimento_mensagens").select("id, id_externo, conversa_id, midia_url, direcao, texto, tipo, nota_interna, autor_nome, enviada_em")
      .eq("conversa_id", sug.conversa_id).gt("enviada_em", sug.criado_em).order("enviada_em", { ascending: true }).limit(40);
    const resp: string[] = [];
    const fotos: any[] = [];
    for (const m of msgs || []) {
      if (m.direcao === "cliente") { if (resp.length || fotos.length) break; else continue; }
      if (m.direcao !== "atendente" || m.nota_interna || /^IA/i.test(String(m.autor_nome || ""))) continue;
      if (m.tipo === "imagem") { fotos.push(m); continue; }
      if (m.tipo !== "texto") continue;
      if (m.texto) resp.push(String(m.texto));
    }
    // Combinação: a cliente pediu sugestão de peça para um look e a atendente mandou fotos de produtos
    if (fotos.length && /combin|vestido|look|roupa|usar com|qual (cor|peca|colar|brinco)|acessorio|festa|casamento|formatura|madrinha/.test(semAcento(String(sug.pergunta || "")))) {
      try {
        const achados = await produtosDasFotos(db, fotos.slice(0, 3));
        if (achados.length) {
          const contexto = String(sug.pergunta || "").replace(/\s+/g, " ").slice(0, 300);
          const { data: k } = await db.from("atendimento_conhecimento").insert({
            assunto: `Combinação indicada pela equipe: ${contexto.slice(0, 50)}`, pergunta: contexto,
            resposta: `Para esse look, a equipe indicou: ${achados.map((p) => `${p.nome} (${p.url})`).join("; ")}.`,
            exemplos_mensagem_ids: [], vezes_encontrada: 1, status: "pendente", modo: "sugerir", atualizado_em: new Date().toISOString(),
          }).select("id").single();
          if (k?.id) { aprendidas++; if (!resp.length) { await db.from("atendimento_sugestoes").update({ status: "respondida", resposta_final: `[fotos] ${achados.map((p) => p.nome).join(", ")}`, conhecimento_id: k.id, decidido_em: new Date().toISOString() }).eq("id", sug.id).eq("status", "aguardando"); fechadas++; continue; } }
        }
      } catch (e) { console.warn("[aprender] fotos", sug.codigo, e instanceof Error ? e.message : e); }
    }
    // Tira mensagens automáticas (saudação do celular, respostas prontas repetidas): só a resposta escrita pela atendente ensina
    const escritas: string[] = [];
    for (const t of resp) {
      if (t.length > 40) {
        const { count } = await db.from("atendimento_mensagens").select("id", { count: "exact", head: true }).eq("direcao", "atendente").eq("texto", t);
        if ((count || 0) > 5) continue;
      }
      escritas.push(t);
    }
    if (!resp.length) {
      // Ninguém respondeu: espera até 48 h; depois fecha sem aprender, para não travar a fila
      if (agora - new Date(sug.criado_em).getTime() > 48 * 3600_000) {
        await db.from("atendimento_sugestoes").update({ status: "respondida", decidido_em: new Date().toISOString() }).eq("id", sug.id).eq("status", "aguardando");
        fechadas++;
      }
      continue;
    }
    if (!escritas.length) {
      await db.from("atendimento_sugestoes").update({ status: "respondida", resposta_final: resp.join("\n").slice(0, 1500), decidido_em: new Date().toISOString() }).eq("id", sug.id).eq("status", "aguardando");
      fechadas++;
      continue;
    }
    const respostaHumana = escritas.join("\n").slice(0, 1500);
    let conhecimentoId: string | null = null;
    try {
      const out = JSON.parse(await gemini(`Você ajuda a montar a base de conhecimento do atendimento da loja Mania de Mulher (semijoias e moda).
Abaixo está a mensagem de uma cliente e a resposta que uma atendente humana deu.
NÃO aprenda (responda {"aprender": false}) quando:
- o assunto já está na base abaixo (mesmo com outras palavras);
- for preço, estoque, cor disponível, tamanho ou detalhe de UMA peça específica (isso muda e a IA consulta o site);
- prometer data de postagem ou entrega ("postado esta semana", "chega amanhã");
- for horário de atendimento, prazo de estorno ou valores de atacado (já definidos).

O QUE A BASE JÁ SABE:
${jaSabe.join("\n").slice(0, 12000)}

Decida se essa resposta contém uma REGRA ou POLÍTICA DA LOJA nova, que serve para responder outras clientes (ex.: políticas, como funciona a troca, promoções, formas de pagamento, tipos de produto que a loja trabalha ou não trabalha).
Se for só conversa do caso específico (combinar horário, pedir número de pedido, dados de uma cliente, valores de um pedido específico, cumprimentos, "ok", conversa pessoal), responda {"aprender": false}.
Se servir, responda {"aprender": true, "assunto": "até 6 palavras", "pergunta": "a pergunta típica de cliente", "resposta": "a resposta modelo, no tom carinhoso da loja (pode chamar de amiga), sem dados pessoais nem números de pedido, sem inventar nada que a atendente não disse e sem usar a palavra brinde"}.

Mensagem da cliente: ${String(sug.pergunta || "").slice(0, 800)}
Resposta da atendente: ${respostaHumana}`, true));
      if (out?.aprender && out.resposta && out.pergunta) {
        const { data: k } = await db.from("atendimento_conhecimento").insert({
          assunto: `Aprendido da equipe: ${String(out.assunto || "").slice(0, 60)}`, pergunta: String(out.pergunta).slice(0, 500),
          resposta: String(out.resposta).slice(0, 1500), exemplos_mensagem_ids: [], vezes_encontrada: 1,
          status: "pendente", modo: "sugerir", atualizado_em: new Date().toISOString(),
        }).select("id").single();
        conhecimentoId = k?.id || null;
        if (conhecimentoId) { aprendidas++; jaSabe.push(`- ${String(out.assunto || "")}: ${String(out.pergunta).slice(0, 90)}`); }
      }
    } catch (e) { console.warn("[aprender]", sug.codigo, e instanceof Error ? e.message : e); continue; }
    await db.from("atendimento_sugestoes").update({
      status: "respondida", resposta_final: respostaHumana, conhecimento_id: conhecimentoId, decidido_em: new Date().toISOString(),
    }).eq("id", sug.id).eq("status", "aguardando");
    fechadas++;
  }
  return { fechadas, aprendidas };
}

// Leitura do histórico: lê conversas inteiras (as importadas e as novas) e tira só regras da loja que a base ainda não tem.
// Tudo entra como "pendente" para o Rafael confirmar. Cada conversa é lida uma vez (e relida se tiver muita coisa nova).
export async function aprenderDoHistorico(db: SupabaseClient, porRodada = 6) {
  if (!GEMINI_KEY) return { ignorado: "sem Gemini" };
  const { data: ctl } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", "kb_historico").maybeSingle();
  if (Date.now() - Number((ctl?.valor as any)?.em || 0) < 50_000) return { ignorado: "lido há pouco" };
  await db.from("atendimento_integracoes_tokens").upsert({ chave: "kb_historico", valor: { em: Date.now() }, atualizado_em: new Date().toISOString() });

  const { data: convs } = await db.from("atendimento_conversas").select("id").is("kb_lida_em", null).neq("grupo", true)
    .order("ultima_mensagem_em", { ascending: false, nullsFirst: false }).limit(porRodada);
  if (!convs?.length) return { lidas: 0, aprendidas: 0, fim: true, combinacoes: await aprenderCombinacoes(db) };
  const { data: base } = await db.from("atendimento_conhecimento").select("assunto, pergunta").neq("status", "rejeitada").limit(500);
  const jaSabe = (base || []).map((k: any) => `- ${String(k.assunto || "").replace(/^(Aprendido da equipe|Aprendido das conversas|Aprovada no grupo): /, "")}: ${String(k.pergunta || "").slice(0, 80)}`);
  let lidas = 0, aprendidas = 0;
  for (const c of convs) {
    const { data: msgs } = await db.from("atendimento_mensagens").select("direcao, texto, transcricao, tipo, nota_interna")
      .eq("conversa_id", c.id).eq("nota_interna", false).in("direcao", ["cliente", "atendente"])
      .order("enviada_em", { ascending: false }).limit(160);
    const linhas = (msgs || []).reverse().map((m: any) => {
      const t = String(m.transcricao && m.transcricao !== "[indisponível]" ? m.transcricao : m.texto || "").replace(/\s+/g, " ").trim();
      if (!t || /Em breve você será atendida/i.test(t)) return "";
      return `${m.direcao === "cliente" ? "Cliente" : "Loja"}: ${t.slice(0, 400)}`;
    }).filter(Boolean);
    const temLoja = linhas.some((l: string) => l.startsWith("Loja:"));
    if (linhas.length >= 4 && temLoja) {
      try {
        const out = JSON.parse(await gemini(`Você monta a base de conhecimento do atendimento da loja Mania de Mulher (semijoias e moda).
Leia a conversa abaixo entre uma cliente e a loja e tire no máximo 3 REGRAS ou POLÍTICAS DA LOJA que a equipe usou e que servem para responder outras clientes (ex.: como funciona troca, conserto, frete, formas de pagamento, retirada, promoções, tipos de produto que a loja trabalha ou não, cuidados com as peças).
NÃO tire nada quando:
- o assunto já está na base abaixo (mesmo com outras palavras);
- for preço, estoque, cor, tamanho ou detalhe de UMA peça específica;
- for promessa de data de postagem ou entrega;
- for horário de atendimento, prazo de estorno ou valores de atacado (já definidos);
- for só o caso daquela cliente (dados dela, número de pedido, combinar horário, conversa pessoal, mensagem automática).
Escreva a resposta modelo no tom carinhoso da loja (pode chamar de amiga), sem dados pessoais, sem inventar nada que a loja não disse e sem usar a palavra brinde.
Responda só JSON: {"regras": [{"assunto": "até 6 palavras", "pergunta": "pergunta típica de cliente", "resposta": "resposta modelo"}]} — lista vazia se não houver nada novo.

O QUE A BASE JÁ SABE:
${jaSabe.join("\n").slice(0, 14000)}

CONVERSA:
${linhas.join("\n").slice(-12000)}`, true));
        for (const r of (Array.isArray(out?.regras) ? out.regras : []).slice(0, 3)) {
          if (!r?.pergunta || !r?.resposta) continue;
          const { data: k } = await db.from("atendimento_conhecimento").insert({
            assunto: `Aprendido das conversas: ${String(r.assunto || "").slice(0, 60)}`, pergunta: String(r.pergunta).slice(0, 500),
            resposta: String(r.resposta).slice(0, 1500), exemplos_mensagem_ids: [], vezes_encontrada: 1,
            status: "pendente", modo: "sugerir", atualizado_em: new Date().toISOString(),
          }).select("id").single();
          if (k?.id) { aprendidas++; jaSabe.push(`- ${String(r.assunto || "")}: ${String(r.pergunta).slice(0, 80)}`); }
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.warn("[historico]", c.id, msg);
        if (/429|quota/i.test(msg)) return { lidas, aprendidas, parou: "cota" };
        continue;
      }
    }
    await db.from("atendimento_conversas").update({ kb_lida_em: new Date().toISOString() }).eq("id", c.id);
    lidas++;
  }
  // Em cada rodada lê também combinações (foto da equipe) de algumas conversas
  const combinacoes = await aprenderCombinacoes(db, 2).catch((e) => ({ erro: e instanceof Error ? e.message : String(e) }));
  return { lidas, aprendidas, combinacoes };
}

// Combinações no histórico: em cada conversa antiga, acha "cliente pediu peça para um look" seguido de fotos da equipe
// (até 2 h depois), reconhece os produtos no catálogo e guarda a indicação como pendente.
const RE_COMBINACAO = /combin|vestido|look|usar com|madrinha|formatura|casamento|qual (cor|peca|colar|brinco)/;
export async function aprenderCombinacoes(db: SupabaseClient, porRodada = 3) {
  const { data: convs } = await db.from("atendimento_conversas").select("id").is("kb_comb_lida_em", null).neq("grupo", true)
    .order("ultima_mensagem_em", { ascending: false, nullsFirst: false }).limit(porRodada);
  let lidas = 0, aprendidas = 0;
  for (const c of convs || []) {
    const { data: msgs } = await db.from("atendimento_mensagens").select("id, id_externo, conversa_id, midia_url, direcao, texto, tipo, nota_interna, enviada_em")
      .eq("conversa_id", c.id).eq("nota_interna", false).order("enviada_em", { ascending: true }).limit(600);
    const lista = msgs || [];
    for (let i = 0; i < lista.length; i++) {
      const m = lista[i];
      if (m.direcao !== "cliente" || m.tipo !== "texto" || !RE_COMBINACAO.test(semAcento(String(m.texto || "")))) continue;
      const limite = new Date(m.enviada_em).getTime() + 2 * 3600_000;
      const fotos = lista.slice(i + 1).filter((f: any) => f.direcao === "atendente" && f.tipo === "imagem" && new Date(f.enviada_em).getTime() <= limite).slice(0, 3);
      if (!fotos.length) continue;
      try {
        const achados = await produtosDasFotos(db, fotos);
        if (!achados.length) continue;
        const contexto = String(m.texto).replace(/\s+/g, " ").slice(0, 300);
        const { data: k } = await db.from("atendimento_conhecimento").insert({
          assunto: `Combinação indicada pela equipe: ${contexto.slice(0, 50)}`, pergunta: contexto,
          resposta: `Para esse look, a equipe indicou: ${achados.map((p) => `${p.nome} (${p.url})`).join("; ")}.`,
          exemplos_mensagem_ids: [m.id], vezes_encontrada: 1, status: "pendente", modo: "sugerir", atualizado_em: new Date().toISOString(),
        }).select("id").single();
        if (k?.id) aprendidas++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.warn("[combinacoes]", c.id, msg);
        if (/429|quota/i.test(msg)) return { lidas, aprendidas, parou: "cota" }; // não marca: tenta de novo depois
      }
    }
    await db.from("atendimento_conversas").update({ kb_comb_lida_em: new Date().toISOString() }).eq("id", c.id);
    lidas++;
  }
  return { lidas, aprendidas };
}

// Varredura: conversas em que a cliente escreveu há mais de 20 s e menos de 15 min e ainda não têm sugestão.
// Garante a sugestão mesmo quando a tarefa em segundo plano do webhook é interrompida.
export async function varrerPendentes(db: SupabaseClient) {
  const cfg = await configuracao(db);
  if (!cfg?.ativo || !GEMINI_KEY) return { ignorado: "desligado" };
  const { data: ctl } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", "sugestoes_varredura").maybeSingle();
  if (Date.now() - Number((ctl?.valor as any)?.em || 0) < 30_000) return { ignorado: "varrido há pouco" };
  await db.from("atendimento_integracoes_tokens").upsert({ chave: "sugestoes_varredura", valor: { em: Date.now() }, atualizado_em: new Date().toISOString() });
  const agora = Date.now();
  const { data: convs } = await db.from("atendimento_conversas").select("id, conexao:atendimento_conexoes(canal)")
    .eq("ultima_mensagem_direcao", "cliente").eq("grupo", false)
    .gte("ultima_mensagem_em", new Date(agora - 15 * 60_000).toISOString())
    .lte("ultima_mensagem_em", new Date(agora - 20_000).toISOString())
    .order("ultima_mensagem_em", { ascending: false }).limit(10);
  let feitas = 0;
  for (const c of convs || []) {
    if ((c as any).conexao?.canal !== "whatsapp") continue;
    if (feitas >= 3) break;
    try {
      const r: any = await sugerirResposta(db, c.id, "", { esperar: false });
      if (r?.enviada) feitas++;
    } catch (e) { console.error("[sugestao] varredura", e instanceof Error ? e.message : e); }
  }
  return { feitas };
}

// Transcreve em lote os áudios antigos (mais novos primeiro) para alimentar a base de conhecimento.
// Áudios que não dá para baixar/transcrever ficam marcados com transcricao = "[indisponível]".
export async function transcreverLote(db: SupabaseClient, quantidade = 4) {
  if (!GEMINI_KEY) return { error: "Falta GEMINI_API_KEY" };
  const { data: lista } = await db.from("atendimento_mensagens")
    .select("id, id_externo, conversa_id, tipo, midia_url, transcricao")
    .eq("tipo", "audio").is("transcricao", null).not("id_externo", "is", null)
    .order("enviada_em", { ascending: false }).limit(quantidade);
  let feitas = 0, falhas = 0;
  for (const m of lista || []) {
    const t = await transcrever(db, m);
    if (t) feitas++;
    else { falhas++; await db.from("atendimento_mensagens").update({ transcricao: "[indisponível]" }).eq("id", m.id); }
  }
  const { count } = await db.from("atendimento_mensagens").select("id", { count: "exact", head: true }).eq("tipo", "audio").is("transcricao", null).not("id_externo", "is", null);
  return { feitas, falhas, restantes: count ?? null };
}
