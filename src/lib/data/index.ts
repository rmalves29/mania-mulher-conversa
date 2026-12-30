// Única camada de acesso ao Supabase externo. Nenhuma tabela ou política é criada aqui.
import type { PostgrestError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import type {
  Atendente, Atendimento, Canal, ClienteShopify, Conexao, CrmCliente, Conhecimento, Contato, Conversa, ConversaResumo, Direcao,
  Feriado, Fluxo, FluxoEtapa, HorarioComercial, Marcacao, Mensagem, MensagemAgendada, Origem, Pagamento,
  Pesquisa, PesquisaPergunta, PesquisaResposta, Papel, RespostaRapida, StatusConversa, TipoMensagem, TipoPergunta,
} from "./types";

export * from "./types";

type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
type AtendenteRow = Row<"atendimento_atendentes">;
type ContatoRow = Row<"atendimento_contatos">;
type ConexaoRow = Row<"atendimento_conexoes">;
type ConversaRow = Row<"atendimento_conversas">;
type MensagemRow = Row<"atendimento_mensagens">;
type AtendimentoRow = Row<"atendimento_atendimentos">;
type ConversaJoin = ConversaRow & { contato: ContatoRow; conexao: ConexaoRow; atendente: AtendenteRow | null };

async function linhas<T>(consulta: PromiseLike<{ data: T[] | null; error: PostgrestError | null }>): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return data ?? [];
}
/** Chama uma função do banco que devolve linhas (as funções novas ainda não estão nos tipos gerados). */
async function rpcLinhas<T>(nome: string, args: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await (supabase.rpc.bind(supabase) as unknown as (n: string, a: Record<string, unknown>) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>)(nome, args);
  if (error) throw new Error(error.message);
  return data ?? [];
}
/** Busca todas as linhas em páginas de 1000 (o Supabase devolve no máximo 1000 por consulta). */
async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>, maximo = 50000): Promise<T[]> {
  const tudo: T[] = [];
  for (let de = 0; de < maximo; de += 1000) {
    const parte = await linhas(pagina(de, de + 999));
    tudo.push(...parte);
    if (parte.length < 1000) break;
  }
  return tudo;
}
async function uma<T>(consulta: PromiseLike<{ data: T; error: PostgrestError | null }>): Promise<T> {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return data;
}
function erro(error: PostgrestError | null) {
  if (error) throw new Error(error.message);
}

const mapAtendente = (a: Omit<AtendenteRow, "criado_em">): Atendente => ({ ...a, papel: a.papel as Papel });
const mapContato = (c: ContatoRow): Contato => ({ ...c, nome: c.nome ?? c.telefone ?? c.instagram_usuario ?? "Cliente sem nome" });
const mapConexao = (c: ConexaoRow): Conexao => ({ ...c, canal: c.canal as Canal, status: c.status as Conexao["status"] });
const mapConversa = (c: ConversaRow): Conversa => ({ ...c, status: c.status as StatusConversa, ultima_mensagem_direcao: c.ultima_mensagem_direcao as Direcao | null });
const mapMensagem = (m: MensagemRow): Mensagem => ({
  id: m.id, conversa_id: m.conversa_id, direcao: m.direcao as Direcao, autor_id: m.autor_id,
  origem: m.origem as Origem, tipo: m.tipo as TipoMensagem, texto: m.texto, midia_url: m.midia_url,
  transcricao: m.transcricao, nota_interna: m.nota_interna, enviada_em: m.enviada_em,
  autor_nome: (m as { autor_nome?: string | null }).autor_nome ?? null,
});
const mapAtendimento = (a: AtendimentoRow): Atendimento => ({
  id: a.id, conversa_id: a.conversa_id, atendente_id: a.atendente_id, iniciado_em: a.iniciado_em,
  primeira_resposta_em: a.primeira_resposta_em, finalizado_em: a.finalizado_em,
  finalizado_automatico: a.finalizado_automatico, resolvido_pela_ia: a.resolvido_pela_ia,
  comprou: a.comprou, valor_venda: a.valor_venda, resumo: a.resumo,
});
const mapMarcacao = (m: Row<"atendimento_marcacoes">): Marcacao => ({ ...m, cor: m.cor ?? "#64748b" });
const mapPagamento = (p: Row<"atendimento_pagamentos">): Pagamento => ({
  id: p.id, conversa_id: p.conversa_id, tipo: p.tipo as Pagamento["tipo"], valor: p.valor ?? 0,
  link: p.link, status: p.status as Pagamento["status"], pago_em: p.pago_em,
});

// Shopify real pela função atendimento-shopify (usa a credencial da loja guardada no servidor).
async function chamarFuncao<T>(nome: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(nome, { body });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      const corpo = ctx ? await ctx.json() : null;
      if (corpo?.error) msg = corpo.error;
    } catch { /* mantém a mensagem original */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}
export async function shopifyCliente(contatoId: string): Promise<{ cliente: ClienteShopify | null; erro: string | null }> {
  try {
    const r = await chamarFuncao<{ cliente: ClienteShopify | null }>("atendimento-shopify", { acao: "cliente", contato_id: contatoId });
    return { cliente: r.cliente, erro: null };
  } catch (e) {
    console.warn("Shopify indisponível", e);
    return { cliente: null, erro: e instanceof Error ? e.message : String(e) };
  }
}
// Mercado Pago pela função atendimento-mercadopago.
export async function mercadoPago<T = Record<string, unknown>>(acao: "status" | "auth_url" | "criar_link" | "conferir", params: Record<string, unknown> = {}): Promise<T> {
  return chamarFuncao<T>("atendimento-mercadopago", { acao, ...params });
}
export type ProdutoShopify = { nome: string; preco: number; estoque: number | null; imagem: string | null; url: string };
export async function produtosShopify(busca: string) {
  return (await chamarFuncao<{ produtos: ProdutoShopify[] }>("atendimento-shopify", { acao: "produtos", busca })).produtos;
}
export async function statusShopify() {
  return chamarFuncao<{ conectado: boolean; loja: string; dominio: string }>("atendimento-shopify", { acao: "status" });
}

export async function notaNoPedido(orderId: string, nota: string) {
  return chamarFuncao<{ ok: boolean; nota: string }>("atendimento-shopify", { acao: "nota", order_id: orderId, nota });
}

export async function getAtendentePorAuthUserId(authUserId: string) {
  const atendente = await uma(supabase.from("atendimento_atendentes").select("id, auth_user_id, nome, papel, online, ativo")
    .eq("auth_user_id", authUserId).maybeSingle());
  return atendente ? mapAtendente(atendente) : null;
}
export async function listAtendentes() {
  return (await linhas(supabase.from("atendimento_atendentes").select("*").order("nome").limit(500))).map(mapAtendente);
}
export async function listConexoes() {
  return (await linhas(supabase.from("atendimento_conexoes").select("*").order("nome").limit(100))).map(mapConexao);
}
export async function listMarcacoes() {
  return (await linhas(supabase.from("atendimento_marcacoes").select("*").order("nome").limit(100))).map(mapMarcacao);
}

async function montarResumos(registros: ConversaJoin[]): Promise<ConversaResumo[]> {
  if (!registros.length) return [];
  const ids = registros.map((r) => r.id);
  const [mensagens, atendimentos, alertaConfig] = await Promise.all([
    // Só a última mensagem e o último atendimento de cada conversa (funções no banco; não traz o histórico inteiro)
    rpcLinhas<MensagemRow>("atendimento_ultimas_mensagens", { ids }),
    rpcLinhas<AtendimentoRow>("atendimento_ultimos_atendimentos", { ids }),
    uma(supabase.from("atendimento_config").select("valor").eq("chave", "alerta_sem_resposta_horas").maybeSingle()),
  ]);
  const alertaHoras = typeof alertaConfig?.valor === "number" ? alertaConfig.valor : 3;
  const ultimaPorConversa = new Map<string, MensagemRow>();
  mensagens.forEach((m) => { if (!m.nota_interna && !ultimaPorConversa.has(m.conversa_id)) ultimaPorConversa.set(m.conversa_id, m); });
  const atendimentoPorConversa = new Map<string, AtendimentoRow>();
  atendimentos.forEach((a) => { if (!atendimentoPorConversa.has(a.conversa_id)) atendimentoPorConversa.set(a.conversa_id, a); });
  const atendimentoIds = [...atendimentoPorConversa.values()].map((a) => a.id);
  const vinculos: { atendimento_id: string; marcacao: Row<"atendimento_marcacoes"> | null }[] = [];
  for (let i = 0; i < atendimentoIds.length; i += 150) {
    vinculos.push(...await linhas(supabase.from("atendimento_marcacoes_atendimento")
      .select("atendimento_id, marcacao:atendimento_marcacoes(*)").in("atendimento_id", atendimentoIds.slice(i, i + 150)).limit(1000)));
  }
  const marcacoesPorAtendimento = new Map<string, Marcacao[]>();
  vinculos.forEach((v) => {
    const atual = marcacoesPorAtendimento.get(v.atendimento_id) ?? [];
    if (v.marcacao) atual.push(mapMarcacao(v.marcacao));
    marcacoesPorAtendimento.set(v.atendimento_id, atual);
  });
  return registros.map((r) => {
    const atendimento = atendimentoPorConversa.get(r.id);
    return {
      conversa: mapConversa(r), contato: mapContato(r.contato), conexao: mapConexao(r.conexao),
      atendente: r.atendente ? mapAtendente(r.atendente) : null,
      ultima: ultimaPorConversa.has(r.id) ? mapMensagem(ultimaPorConversa.get(r.id)!) : null,
      marcacoes: atendimento ? marcacoesPorAtendimento.get(atendimento.id) ?? [] : [],
      // Integrações ainda simuladas não alimentam etiquetas ou a ordenação da fila real.
      carrinhoAberto: false, jaComprou: false, alertaHoras,
    };
  });
}

export async function listConversas(opts: { conexaoId?: string; canal?: "whatsapp" | "instagram" } = {}) {
  // Não filtramos por atendente no navegador: a RLS já libera as próprias conversas e as sem dono.
  let consulta = supabase.from("atendimento_conversas").select(`
    *, contato:atendimento_contatos!inner(*), conexao:atendimento_conexoes!inner(*), atendente:atendimento_atendentes(*)
  `).order("ultima_mensagem_em", { ascending: false, nullsFirst: false }).limit(1000);
  if (opts.conexaoId) consulta = consulta.eq("conexao_id", opts.conexaoId);
  else if (opts.canal) consulta = consulta.eq("conexao.canal", opts.canal);
  return montarResumos(await linhas(consulta) as ConversaJoin[]);
}

export async function getConversa(id: string) {
  if (!id) return null;
  const conversa = await uma(supabase.from("atendimento_conversas").select(`
    *, contato:atendimento_contatos!inner(*), conexao:atendimento_conexoes!inner(*), atendente:atendimento_atendentes(*)
  `).eq("id", id).maybeSingle());
  if (!conversa) return null;
  const resumo = (await montarResumos([conversa as ConversaJoin]))[0];
  if (!resumo) return null;
  const [mensagensRows, atendimentosRows, pagamentosRows, agendadasRows] = await Promise.all([
    // As 1000 mais recentes (em ordem de envio depois do reverse)
    linhas(supabase.from("atendimento_mensagens").select("*").eq("conversa_id", id).order("enviada_em", { ascending: false }).limit(1000)).then((r) => r.reverse()),
    linhas(supabase.from("atendimento_atendimentos").select("*").eq("conversa_id", id).order("iniciado_em", { ascending: false }).limit(100)),
    linhas(supabase.from("atendimento_pagamentos").select("*").eq("conversa_id", id).order("criado_em", { ascending: false }).limit(100)),
    linhas(supabase.from("atendimento_mensagens_agendadas").select("*").eq("conversa_id", id).order("enviar_em").limit(100)),
  ]);
  const ultimo = atendimentosRows.find((a) => a.finalizado_em);
  const { cliente: shopify, erro: shopifyErro } = await shopifyCliente(resumo.contato.id);
  return {
    ...resumo,
    mensagens: mensagensRows.map(mapMensagem),
    ultimoAtendimento: ultimo ? mapAtendimento(ultimo) : null,
    pagamentos: pagamentosRows.map(mapPagamento),
    agendadas: agendadasRows.map((m): MensagemAgendada => ({ ...m })),
    // TODO: sugestões automáticas serão ligadas à IA; nenhuma sugestão fictícia é exibida no chat.
    sugestaoIA: null as string | null,
    shopify, shopifyErro,
    // TODO: dados do CRM entram quando a base de clientes do CRM estiver preenchida.
    crm: null as CrmCliente | null,
  };
}

async function atendimentoAberto(conversaId: string, autorId: string) {
  const existente = await uma(supabase.from("atendimento_atendimentos").select("*").eq("conversa_id", conversaId)
    .is("finalizado_em", null).order("iniciado_em", { ascending: false }).limit(1).maybeSingle());
  const agora = new Date().toISOString();
  if (existente) {
    if (!existente.primeira_resposta_em) {
      const { error } = await supabase.from("atendimento_atendimentos").update({ primeira_resposta_em: agora, atendente_id: autorId }).eq("id", existente.id);
      erro(error);
    }
    return existente;
  }
  const primeira = await uma(supabase.from("atendimento_mensagens").select("enviada_em").eq("conversa_id", conversaId)
    .eq("direcao", "cliente").order("enviada_em").limit(1).maybeSingle());
  const criado = await uma(supabase.from("atendimento_atendimentos").insert({
    conversa_id: conversaId, atendente_id: autorId, iniciado_em: primeira?.enviada_em ?? agora, primeira_resposta_em: agora,
  }).select("*").single());
  if (!criado) throw new Error("Não foi possível iniciar o atendimento.");
  return criado;
}

// Conexões de WhatsApp pela UAZ API (função atendimento-whatsapp no Supabase).
export async function whatsapp<T = Record<string, unknown>>(acao: "criar" | "qrcode" | "status" | "desconectar" | "enviar" | "importar" | "historico_status" | "midia" | "excluir", params: Record<string, unknown> = {}): Promise<T> {
  return chamarFuncao<T>("atendimento-whatsapp", { acao, ...params });
}

export async function enviarMensagem(conversaId: string, autor: Atendente, texto: string, nota: boolean, tipo: Mensagem["tipo"] = "texto") {
  const enviadaEm = new Date().toISOString();
  const nova = await uma(supabase.from("atendimento_mensagens").insert({
    conversa_id: conversaId, direcao: "atendente", autor_id: autor.id, origem: "sistema", tipo,
    texto: tipo === "audio" ? null : texto, midia_url: null, transcricao: tipo === "audio" ? texto : null,
    nota_interna: nota, enviada_em: enviadaEm,
  }).select("*").single());
  if (!nova) throw new Error("Não foi possível enviar a mensagem.");
  if (!nota && tipo === "texto") {
    const conv = await uma(supabase.from("atendimento_conversas").select("conexao:atendimento_conexoes(canal)").eq("id", conversaId).single());
    const canal = (conv as { conexao: { canal: string } | null } | null)?.conexao?.canal;
    await enviarPeloCanal(canal, nova.id, "A mensagem");
  }
  if (!nota) await aposEnviar(conversaId, autor, enviadaEm);
  return mapMensagem(nova);
}

export async function instagram<T = Record<string, unknown>>(acao: "auth_url" | "importar" | "enviar" | "excluir", params: Record<string, unknown> = {}): Promise<T> {
  return chamarFuncao<T>("atendimento-instagram", { acao, ...params });
}

async function enviarPeloCanal(canal: string | undefined, mensagemId: string, oque: string) {
  if (canal !== "whatsapp" && canal !== "instagram") return;
  try {
    if (canal === "whatsapp") await whatsapp("enviar", { mensagem_id: mensagemId });
    else await instagram("enviar", { mensagem_id: mensagemId });
  } catch (e) {
    throw new Error(`${oque} ficou salvo, mas não saiu pelo ${canal === "whatsapp" ? "WhatsApp" : "Instagram"}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function aposEnviar(conversaId: string, autor: Atendente, enviadaEm: string) {
  const atual = await uma(supabase.from("atendimento_conversas").select("status, atendente_id").eq("id", conversaId).single());
  const { error } = await supabase.from("atendimento_conversas").update({
    ultima_mensagem_em: enviadaEm, ultima_mensagem_direcao: "atendente", aguardando_resposta_desde: null,
    status: atual?.status === "novo" ? "em_atendimento" : atual?.status ?? "em_atendimento",
    atendente_id: atual?.atendente_id ?? autor.id,
  }).eq("id", conversaId);
  erro(error);
  await atendimentoAberto(conversaId, autor.id);
}

export const BUCKET_MIDIAS = "atendimento-midias";
const ROTULO_MIDIA: Record<string, string> = { audio: "[Áudio]", imagem: "[Foto]", video: "[Vídeo]", documento: "[Documento]" };

/** Envia áudio gravado ou arquivo anexado: guarda no armazenamento privado, grava a mensagem e manda pelo WhatsApp. */
export async function enviarMidia(conversaId: string, autor: Atendente, arquivo: Blob, tipo: Exclude<Mensagem["tipo"], "texto">, nome?: string) {
  const mime = arquivo.type || "application/octet-stream";
  const ext = (nome?.split(".").pop() || (mime.split(";")[0] ?? "").split("/")[1] || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 5).toLowerCase();
  const caminho = `${conversaId}/${crypto.randomUUID()}.${ext}`;
  const { error: eUp } = await supabase.storage.from(BUCKET_MIDIAS).upload(caminho, arquivo, { contentType: mime.split(";")[0] ?? mime });
  if (eUp) throw new Error(`Não foi possível subir o arquivo: ${eUp.message}`);
  const enviadaEm = new Date().toISOString();
  const nova = await uma(supabase.from("atendimento_mensagens").insert({
    conversa_id: conversaId, direcao: "atendente", autor_id: autor.id, origem: "sistema", tipo,
    texto: tipo === "documento" && nome ? nome : ROTULO_MIDIA[tipo] ?? null, midia_url: caminho, nota_interna: false, enviada_em: enviadaEm,
  }).select("*").single());
  if (!nova) throw new Error("Não foi possível gravar a mensagem.");
  const conv = await uma(supabase.from("atendimento_conversas").select("conexao:atendimento_conexoes(canal)").eq("id", conversaId).single());
  await enviarPeloCanal((conv as { conexao: { canal: string } | null } | null)?.conexao?.canal, nova.id, "O arquivo");
  await aposEnviar(conversaId, autor, enviadaEm);
  return mapMensagem(nova);
}

/** Link temporário para tocar/ver a mídia. Se ainda não foi baixada do WhatsApp, baixa agora. */
export async function linkMidia(m: Pick<Mensagem, "id" | "midia_url">): Promise<string> {
  if (m.midia_url?.startsWith("http")) return m.midia_url;
  if (m.midia_url) {
    const { data, error } = await supabase.storage.from(BUCKET_MIDIAS).createSignedUrl(m.midia_url, 3600);
    if (!error && data?.signedUrl) return data.signedUrl;
  }
  const r = await whatsapp<{ url: string | null }>("midia", { mensagem_id: m.id });
  if (!r.url) throw new Error("Mídia indisponível.");
  return r.url;
}

async function marcar(atendimentoId: string, nome: string) {
  const tag = await uma(supabase.from("atendimento_marcacoes").select("id").ilike("nome", nome).limit(1).maybeSingle());
  if (!tag) return;
  const { error } = await supabase.from("atendimento_marcacoes_atendimento").upsert({ atendimento_id: atendimentoId, marcacao_id: tag.id });
  erro(error);
}

export async function finalizarConversa(conversaId: string, autor: Atendente, comprou: boolean, valor: number | null) {
  const atendimento = await atendimentoAberto(conversaId, autor.id);
  const agora = new Date().toISOString();
  const { error: erroAtendimento } = await supabase.from("atendimento_atendimentos").update({
    finalizado_em: agora, finalizado_automatico: false, comprou, valor_venda: valor,
    resumo: comprou ? `Venda concluída${valor ? ` de R$ ${valor.toFixed(2)}` : ""}.` : "Atendimento finalizado sem venda.",
  }).eq("id", atendimento.id);
  erro(erroAtendimento);
  const { error: erroConversa } = await supabase.from("atendimento_conversas").update({ status: "finalizado", aguardando_resposta_desde: null }).eq("id", conversaId);
  erro(erroConversa);
  await marcar(atendimento.id, "Finalizado");
  if (comprou) await marcar(atendimento.id, "Comprou");
  return true;
}

export async function transferirConversa(conversaId: string, atendenteId: string, feitaPor: string) {
  const atual = await uma(supabase.from("atendimento_conversas").select("atendente_id").eq("id", conversaId).single());
  const { error: erroTransferencia } = await supabase.from("atendimento_transferencias").insert({
    conversa_id: conversaId, de_atendente_id: atual?.atendente_id ?? null, para_atendente_id: atendenteId, feita_por: feitaPor,
  });
  erro(erroTransferencia);
  const { error } = await supabase.from("atendimento_conversas").update({ atendente_id: atendenteId }).eq("id", conversaId);
  erro(error);
  return true;
}

export async function transferirEmMassa(de: string, para: string, feitaPor: string) {
  const conversas = await linhas(supabase.from("atendimento_conversas").select("id").eq("atendente_id", de).neq("status", "finalizado").limit(1000));
  if (!conversas.length) return 0;
  const { error: erroTransferencias } = await supabase.from("atendimento_transferencias").insert(conversas.map((c) => ({
    conversa_id: c.id, de_atendente_id: de, para_atendente_id: para, feita_por: feitaPor,
  })));
  erro(erroTransferencias);
  const { error } = await supabase.from("atendimento_conversas").update({ atendente_id: para }).in("id", conversas.map((c) => c.id));
  erro(error);
  return conversas.length;
}

export async function alternarMarcacao(conversaId: string, marcacaoId: string, autorId: string) {
  let atendimento = await uma(supabase.from("atendimento_atendimentos").select("*").eq("conversa_id", conversaId)
    .order("iniciado_em", { ascending: false }).limit(1).maybeSingle());
  if (!atendimento) {
    const conversa = await uma(supabase.from("atendimento_conversas").select("atendente_id, status").eq("id", conversaId).single());
    const agora = new Date().toISOString();
    atendimento = await uma(supabase.from("atendimento_atendimentos").insert({
      conversa_id: conversaId, atendente_id: conversa?.atendente_id ?? autorId, iniciado_em: agora,
      finalizado_em: conversa?.status === "finalizado" ? agora : null,
    }).select("*").single());
  }
  if (!atendimento) throw new Error("Não foi possível iniciar o atendimento para marcar.");
  const vinculo = await uma(supabase.from("atendimento_marcacoes_atendimento").select("marcacao_id")
    .eq("atendimento_id", atendimento.id).eq("marcacao_id", marcacaoId).maybeSingle());
  const resultado = vinculo
    ? await supabase.from("atendimento_marcacoes_atendimento").delete().eq("atendimento_id", atendimento.id).eq("marcacao_id", marcacaoId)
    : await supabase.from("atendimento_marcacoes_atendimento").insert({ atendimento_id: atendimento.id, marcacao_id: marcacaoId });
  erro(resultado.error);
  return true;
}

function textoILike(valor: string) {
  return valor.replace(/[%,()]/g, " ").replace(/[_]/g, " ").trim();
}
export async function buscar(q: string) {
  const termo = q.trim();
  if (termo.length < 2) return { contatos: [] as ConversaResumo[], mensagens: [] as { resumo: ConversaResumo; mensagem: Mensagem }[] };
  const like = textoILike(termo);
  const [contatos, mensagens] = await Promise.all([
    linhas(supabase.from("atendimento_contatos").select("id").or(`nome.ilike.%${like}%,telefone.ilike.%${like}%,instagram_usuario.ilike.%${like}%`).limit(50)),
    linhas(supabase.from("atendimento_mensagens").select("*").textSearch("busca", termo, { config: "portuguese", type: "websearch" }).order("enviada_em", { ascending: false }).limit(50)),
  ]);
  const todas = await listConversas();
  const porContato = new Map(todas.map((r) => [r.contato.id, r]));
  const porConversa = new Map(todas.map((r) => [r.conversa.id, r]));
  const resultadosContatos = contatos.map((c) => porContato.get(c.id)).filter((r): r is ConversaResumo => !!r);
  const resultadosMensagens = mensagens.map((mensagem) => {
    const resumo = porConversa.get(mensagem.conversa_id);
    return resumo ? { resumo, mensagem: mapMensagem(mensagem) } : null;
  }).filter((r): r is { resumo: ConversaResumo; mensagem: Mensagem } => !!r);
  return { contatos: resultadosContatos, mensagens: resultadosMensagens };
}

export async function agendarMensagem(conversaId: string, autorId: string, texto: string, enviarEm: string) {
  const criada = await uma(supabase.from("atendimento_mensagens_agendadas").insert({
    conversa_id: conversaId, autor_id: autorId, texto, enviar_em: new Date(enviarEm).toISOString(), status: "pendente",
  }).select("*").single());
  if (!criada) throw new Error("Não foi possível agendar a mensagem.");
  return criada as MensagemAgendada;
}

export async function listRespostasRapidas() {
  return (await linhas(supabase.from("atendimento_respostas_rapidas").select("*").eq("ativo", true).order("atalho").limit(200)))
    .map((r): RespostaRapida => ({ ...r }));
}
export async function salvarRespostaRapida(r: RespostaRapida, idAntigo?: string) {
  const id = idAntigo ?? r.id;
  const resultado = id
    ? await supabase.from("atendimento_respostas_rapidas").update({ atalho: r.atalho, texto: r.texto, ativo: r.ativo }).eq("id", id)
    : await supabase.from("atendimento_respostas_rapidas").insert({ atalho: r.atalho, texto: r.texto, ativo: true });
  erro(resultado.error);
  return true;
}
export async function excluirRespostaRapida(id: string) {
  const { error } = await supabase.from("atendimento_respostas_rapidas").delete().eq("id", id);
  erro(error);
  return true;
}

function numeroConfig(config: Map<string, Json>, chave: string, padrao: number) {
  const valor = config.get(chave);
  return typeof valor === "number" ? valor : padrao;
}
function objetoConfig(config: Map<string, Json>, chave: string) {
  const valor = config.get(chave);
  return valor && typeof valor === "object" && !Array.isArray(valor) ? valor : {};
}

export async function getAdmin() {
  const [atendentesRows, conexoesRows, conversas, horariosRows, feriadosRows, conhecimentoRows, fluxosRows,
    etapasRows, pesquisasRows, perguntasRows, respostasRows, configRows] = await Promise.all([
    linhas(supabase.from("atendimento_atendentes").select("*").order("nome").limit(500)),
    linhas(supabase.from("atendimento_conexoes").select("*").order("nome").limit(100)),
    listConversas(),
    linhas(supabase.from("atendimento_horario_comercial").select("*").order("dia_semana").limit(7)),
    linhas(supabase.from("atendimento_feriados").select("*").order("data").limit(200)),
    linhas(supabase.from("atendimento_conhecimento").select("*").order("assunto").limit(500)),
    linhas(supabase.from("atendimento_fluxos").select("*").order("nome").limit(100)),
    linhas(supabase.from("atendimento_fluxo_etapas").select("*").order("ordem").limit(500)),
    linhas(supabase.from("atendimento_pesquisas").select("*").order("nome").limit(20)),
    linhas(supabase.from("atendimento_pesquisa_perguntas").select("*").order("ordem").limit(200)),
    linhas(supabase.from("atendimento_pesquisa_respostas").select("*").order("respondida_em", { ascending: false }).limit(1000)),
    linhas(supabase.from("atendimento_config").select("*").order("chave").limit(100)),
  ]);
  const atendentes = atendentesRows.map(mapAtendente);
  const config = new Map(configRows.map((c) => [c.chave, c.valor]));
  const fora = objetoConfig(config, "fora_do_horario");
  const vipConfig = objetoConfig(config, "vip_criterio");
  const perguntas = perguntasRows.map((p): PesquisaPergunta => ({ ...p, tipo: p.tipo as TipoPergunta }));
  const perguntaPorId = new Map(perguntas.map((p) => [p.id, p]));
  const atendimentoIds = [...new Set(respostasRows.map((r) => r.atendimento_id))];
  const atendimentosRespostas = atendimentoIds.length ? await linhas(supabase.from("atendimento_atendimentos").select("*").in("id", atendimentoIds).limit(1000)) : [];
  const atendimentoPorId = new Map(atendimentosRespostas.map((a) => [a.id, a]));
  const grupos = new Map<string, Row<"atendimento_pesquisa_respostas">[]>();
  respostasRows.forEach((r) => grupos.set(r.atendimento_id, [...grupos.get(r.atendimento_id) ?? [], r]));
  const respostasPesquisa: PesquisaResposta[] = [...grupos.entries()].map(([atendimentoId, respostas]) => {
    const atendimento = atendimentoPorId.get(atendimentoId);
    const nota = respostas.find((r) => r.nota !== null)?.nota ?? 0;
    const compra = respostas.find((r) => perguntaPorId.get(r.pergunta_id)?.tipo === "sim_nao" && perguntaPorId.get(r.pergunta_id)?.texto.toLowerCase().includes("compra"));
    const comprou = atendimento?.comprou ?? (compra?.resposta?.toLowerCase() === "sim");
    const escolhas = respostas.filter((r) => perguntaPorId.get(r.pergunta_id)?.tipo === "escolha" && r.resposta);
    const motivo = escolhas.find((r) => perguntaPorId.get(r.pergunta_id)?.texto.toLowerCase().includes(comprou ? "influenciou" : "impediu"))?.resposta ?? escolhas[0]?.resposta ?? "-";
    const comentario = respostas.find((r) => perguntaPorId.get(r.pergunta_id)?.tipo === "texto" && r.resposta)?.resposta ?? null;
    return { id: atendimentoId, conversa_id: atendimento?.conversa_id ?? "", atendente_id: respostas[0]?.atendente_id ?? atendimento?.atendente_id ?? null, nota, comprou, motivo, comentario };
  });
  const fluxos: Fluxo[] = fluxosRows.map((f) => ({
    ...f,
    etapas: etapasRows.filter((e) => e.fluxo_id === f.id).map((e): FluxoEtapa => ({
      id: e.id, ordem: e.ordem, espera_horas: e.esperar_minutos / 60, mensagem: e.mensagem, so_em_horario_comercial: e.so_em_horario_comercial,
    })),
  }));
  const pesquisa = pesquisasRows[0];
  return {
    atendentes: atendentes.map((a) => ({ ...a, abertas: conversas.filter((c) => c.conversa.atendente_id === a.id && c.conversa.status !== "finalizado").length })),
    conexoes: conexoesRows.map(mapConexao),
    horarios: horariosRows as HorarioComercial[],
    feriados: feriadosRows as Feriado[],
    conhecimento: conhecimentoRows.map((k): Conhecimento => ({ ...k, status: k.status as Conhecimento["status"], modo: k.modo as Conhecimento["modo"] })),
    fluxos,
    pesquisas: pesquisasRows as Pesquisa[],
    perguntas,
    respostasPesquisa,
    vip: { pedidosMin: typeof vipConfig["pedidos_minimos"] === "number" ? vipConfig["pedidos_minimos"] : 3, gastoMin: typeof vipConfig["gasto_minimo"] === "number" ? vipConfig["gasto_minimo"] : 0 },
    config: {
      foraHorario: { ativo: fora["ativa"] !== false, mensagem: typeof fora["mensagem"] === "string" ? fora["mensagem"] : "" },
      aguardandoCliente: {
        lembreteDias: numeroConfig(config, "aguardando_cliente_lembrete_dias", 2),
        lembreteMensagem: "Oi, {nome_cliente}, tudo bem? Conseguiu verificar?",
        finalizarDias: numeroConfig(config, "aguardando_cliente_finalizar_dias", 7),
      },
      alertaHoras: numeroConfig(config, "alerta_sem_resposta_horas", 3),
      prazoEnvioDias: numeroConfig(config, "prazo_envio_dias_uteis", 3),
      pesquisaHorasApos: pesquisa ? pesquisa.enviar_apos_minutos / 60 : 2,
      roteamento: { menosAbertas: true, mesmaAtendente: true, redistribuirAusente: true, numeroFixo: true },
    },
  };
}

export async function salvarConfig(chave: string, valor: NonNullable<Json>) {
  const { error } = await supabase.from("atendimento_config").upsert({ chave, valor });
  erro(error);
}
export async function salvarHorarioComercial(h: HorarioComercial) {
  const { error } = await supabase.from("atendimento_horario_comercial").upsert(h);
  erro(error);
}
export async function adicionarFeriado(data: string) {
  const { error } = await supabase.from("atendimento_feriados").insert({ data });
  erro(error);
}
export async function removerFeriado(data: string) {
  const { error } = await supabase.from("atendimento_feriados").delete().eq("data", data);
  erro(error);
}
export async function atualizarConhecimento(id: string, patch: Partial<{ status: Conhecimento["status"]; modo: Conhecimento["modo"] }>) {
  const { error } = await supabase.from("atendimento_conhecimento").update({ ...patch, atualizado_em: new Date().toISOString() }).eq("id", id);
  erro(error);
  return true;
}
export async function salvarFluxoAtivo(id: string, ativo: boolean) {
  const { error } = await supabase.from("atendimento_fluxos").update({ ativo }).eq("id", id);
  erro(error);
}
export async function criarFluxo(nome: string, gatilho: string) {
  const { error } = await supabase.from("atendimento_fluxos").insert({ nome, gatilho, ativo: true });
  erro(error);
}
export async function adicionarEtapaFluxo(fluxoId: string, ordem: number, esperarMinutos: number, mensagem: string) {
  const { error } = await supabase.from("atendimento_fluxo_etapas").insert({ fluxo_id: fluxoId, ordem, esperar_minutos: esperarMinutos, mensagem });
  erro(error);
}
export async function criarPesquisa() {
  const { error } = await supabase.from("atendimento_pesquisas").insert({ nome: "Pesquisa de satisfação", ativa: true, enviar_apos_minutos: 120 });
  erro(error);
}
export async function salvarPesquisa(id: string, patch: { ativa?: boolean; enviar_apos_minutos?: number }) {
  const { error } = await supabase.from("atendimento_pesquisas").update(patch).eq("id", id);
  erro(error);
}
export async function adicionarPerguntaPesquisa(pesquisaId: string, ordem: number, texto: string) {
  const { error } = await supabase.from("atendimento_pesquisa_perguntas").insert({ pesquisa_id: pesquisaId, ordem, texto, tipo: "texto" });
  erro(error);
}

function inicioPeriodo(periodo: string) {
  const agora = new Date();
  if (periodo === "hoje") {
    const partes = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
    return new Date(`${partes}T00:00:00-03:00`);
  }
  const inicio = new Date(agora);
  inicio.setUTCDate(inicio.getUTCDate() - (periodo === "7d" ? 6 : 29));
  return inicio;
}
const media = (valores: number[]) => valores.length ? Math.round(valores.reduce((a, b) => a + b, 0) / valores.length) : 0;
function emHorarioComercial(iso: string, horarios: HorarioComercial[], feriados: Feriado[]) {
  const data = new Date(iso);
  const diaData = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(data);
  if (feriados.some((f) => f.data === diaData)) return false;
  const semana = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const diaSemana = semana.indexOf(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short" }).format(data));
  const horario = horarios.find((h) => h.dia_semana === diaSemana);
  if (!horario?.abre || !horario.fecha) return false;
  const hm = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(data);
  return hm >= horario.abre.slice(0, 5) && hm < horario.fecha.slice(0, 5);
}

export async function getRelatorio(f: { atendenteId: string; canal: Canal | "todos"; periodo: string }) {
  const inicio = inicioPeriodo(f.periodo);
  const fim = new Date();
  const [atendimentosRows, mensagensRows, atendentes, conversasRows, horarios, feriados, alertaConfig] = await Promise.all([
    todas((de, ate) => supabase.from("atendimento_atendimentos").select("*").gte("iniciado_em", inicio.toISOString()).lte("iniciado_em", fim.toISOString()).order("iniciado_em").range(de, ate)),
    todas((de, ate) => supabase.from("atendimento_mensagens").select("id, conversa_id, direcao, autor_id, origem, tipo, nota_interna, enviada_em").gte("enviada_em", inicio.toISOString()).lte("enviada_em", fim.toISOString()).order("enviada_em").range(de, ate), 200000),
    listAtendentes(),
    todas((de, ate) => supabase.from("atendimento_conversas").select("*, conexao:atendimento_conexoes(canal)").order("id").range(de, ate)),
    linhas(supabase.from("atendimento_horario_comercial").select("*").limit(7)),
    linhas(supabase.from("atendimento_feriados").select("*").limit(200)),
    uma(supabase.from("atendimento_config").select("valor").eq("chave", "alerta_sem_resposta_horas").maybeSingle()),
  ]);
  const alertaMinutos = (typeof alertaConfig?.valor === "number" ? alertaConfig.valor : 3) * 60;
  const conversaPorId = new Map(conversasRows.map((c) => [c.id, c]));
  const permitida = (conversaId: string) => {
    const c = conversaPorId.get(conversaId);
    return !!c && (f.canal === "todos" || c.conexao?.canal === f.canal);
  };
  const atendimentos = atendimentosRows.filter((a) => permitida(a.conversa_id) && (f.atendenteId === "todos" || a.atendente_id === f.atendenteId));
  const mensagens = mensagensRows.filter((m) => permitida(m.conversa_id) && (f.atendenteId === "todos" || m.direcao === "cliente" || m.autor_id === f.atendenteId));
  const atendentesFiltrados = atendentes.filter((a) => f.atendenteId === "todos" || a.id === f.atendenteId);
  const primeiraPorConversa = new Map<string, string>();
  mensagensRows.forEach((m) => {
    if (m.direcao !== "cliente" || !permitida(m.conversa_id)) return;
    if (f.atendenteId !== "todos" && conversaPorId.get(m.conversa_id)?.atendente_id !== f.atendenteId) return;
    if (!primeiraPorConversa.has(m.conversa_id)) primeiraPorConversa.set(m.conversa_id, m.enviada_em);
  });
  const candidatosIds = [...primeiraPorConversa.keys()];
  const anteriores: { conversa_id: string }[] = [];
  for (let i = 0; i < candidatosIds.length; i += 150) {
    anteriores.push(...await linhas(supabase.from("atendimento_mensagens").select("conversa_id")
      .in("conversa_id", candidatosIds.slice(i, i + 150)).eq("direcao", "cliente").lt("enviada_em", inicio.toISOString()).limit(1000)));
  }
  const jaExistiam = new Set(anteriores.map((m) => m.conversa_id));
  const novas = [...primeiraPorConversa.entries()].filter(([id]) => !jaExistiam.has(id));
  const novasSet = new Set(novas.map(([id]) => id));
  const novasRespondidas = new Set(mensagens.filter((m) => novasSet.has(m.conversa_id) && m.direcao !== "cliente" && !m.nota_interna).map((m) => m.conversa_id));
  const atendimentoIds = atendimentos.map((a) => a.id);
  const tags: { atendimento_id: string; marcacao: { nome: string } | null }[] = [];
  for (let i = 0; i < atendimentoIds.length; i += 150) {
    tags.push(...await linhas(supabase.from("atendimento_marcacoes_atendimento")
      .select("atendimento_id, marcacao:atendimento_marcacoes(nome)").in("atendimento_id", atendimentoIds.slice(i, i + 150)).limit(5000)));
  }
  const motivosMap = new Map<string, number>();
  atendimentos.forEach((a) => {
    const nomes = tags.filter((t) => t.atendimento_id === a.id).map((t) => t.marcacao?.nome).filter((n): n is string => !!n);
    (nomes.length ? nomes : ["Sem marcação"]).forEach((n) => motivosMap.set(n, (motivosMap.get(n) ?? 0) + 1));
  });
  const respostasPorAtendimento = new Map<string, number>();
  atendimentos.forEach((a) => {
    if (a.primeira_resposta_em) respostasPorAtendimento.set(a.id, Math.max(0, Math.round((new Date(a.primeira_resposta_em).getTime() - new Date(a.iniciado_em).getTime()) / 60000)));
  });
  const esperas: number[] = [];
  const blocoCliente = new Map<string, string>();
  mensagens.forEach((m) => {
    if (m.nota_interna) return;
    if (m.direcao === "cliente") {
      if (!blocoCliente.has(m.conversa_id)) blocoCliente.set(m.conversa_id, m.enviada_em);
    } else if (blocoCliente.has(m.conversa_id)) {
      esperas.push(Math.max(0, Math.round((new Date(m.enviada_em).getTime() - new Date(blocoCliente.get(m.conversa_id)!).getTime()) / 60000)));
      blocoCliente.delete(m.conversa_id);
    }
  });
  const linhasRelatorio = atendentesFiltrados.map((atendente) => {
    const daPessoa = atendimentos.filter((a) => a.atendente_id === atendente.id);
    const enviadas = mensagens.filter((m) => m.autor_id === atendente.id && m.direcao === "atendente" && !m.nota_interna);
    const tempos = daPessoa.map((a) => respostasPorAtendimento.get(a.id)).filter((v): v is number => v !== undefined);
    const comercial = daPessoa.filter((a) => a.primeira_resposta_em && emHorarioComercial(a.primeira_resposta_em, horarios, feriados)).map((a) => respostasPorAtendimento.get(a.id) ?? 0);
    const fora = daPessoa.filter((a) => a.primeira_resposta_em && !emHorarioComercial(a.primeira_resposta_em, horarios, feriados)).map((a) => respostasPorAtendimento.get(a.id) ?? 0);
    const finalizados = daPessoa.filter((a) => a.finalizado_em);
    const duracoes = finalizados.filter((a) => !a.finalizado_automatico).map((a) => Math.max(0, Math.round((new Date(a.finalizado_em!).getTime() - new Date(a.iniciado_em).getTime()) / 60000)));
    const vendas = daPessoa.filter((a) => a.comprou);
    return {
      atendente, atendimentos: daPessoa.length, mensagens: enviadas.length, primeiraComercial: media(comercial), primeiraFora: media(fora),
      duracao: media(duracoes), finalizados: finalizados.length, vendas: vendas.length, valor: vendas.reduce((s, a) => s + (a.valor_venda ?? 0), 0),
      porVenda: vendas.length ? +(daPessoa.length / vendas.length).toFixed(1) : 0,
      alertas: tempos.filter((t) => t >= alertaMinutos).length, celular: enviadas.filter((m) => m.origem === "celular").length,
    };
  });
  const todasPrimeiras = [...respostasPorAtendimento.values()];
  const comerciais = atendimentos.filter((a) => a.primeira_resposta_em && emHorarioComercial(a.primeira_resposta_em, horarios, feriados)).map((a) => respostasPorAtendimento.get(a.id) ?? 0);
  const fora = atendimentos.filter((a) => a.primeira_resposta_em && !emHorarioComercial(a.primeira_resposta_em, horarios, feriados)).map((a) => respostasPorAtendimento.get(a.id) ?? 0);
  const finalizados = atendimentos.filter((a) => a.finalizado_em && !a.finalizado_automatico);
  const vendas = atendimentos.filter((a) => a.comprou);
  const horas = Array.from({ length: 24 }, (_, h) => ({ hora: `${String(h).padStart(2, "0")}h`, conversas: novas.filter(([, iso]) => Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(new Date(iso))) === h).length,
    fora: novas.some(([, iso]) => Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(new Date(iso))) === h && !emHorarioComercial(iso, horarios, feriados)) }));
  const esperando = (await listConversas()).filter((r) => r.conversa.aguardando_resposta_desde && r.conversa.status !== "finalizado")
    .filter((r) => f.canal === "todos" || r.conexao.canal === f.canal)
    .filter((r) => f.atendenteId === "todos" || r.conversa.atendente_id === f.atendenteId)
    .map((resumo) => ({ resumo, minutos: Math.max(0, Math.round((Date.now() - new Date(resumo.conversa.aguardando_resposta_desde!).getTime()) / 60000)) }))
    .sort((a, b) => b.minutos - a.minutos);
  return {
    cards: {
      novas: novas.length, respondidas: novasRespondidas.size, semResposta: novas.length - novasRespondidas.size,
      primeiraComercial: media(comerciais), primeiraFora: media(fora), esperaMedia: media(esperas),
      duracaoMedia: media(finalizados.map((a) => Math.max(0, Math.round((new Date(a.finalizado_em!).getTime() - new Date(a.iniciado_em).getTime()) / 60000)))),
      vendas: vendas.length, valorVendas: vendas.reduce((s, a) => s + (a.valor_venda ?? 0), 0),
      porVenda: vendas.length ? +(atendimentos.length / vendas.length).toFixed(1) : 0,
      ia: atendimentos.filter((a) => a.resolvido_pela_ia).length,
    },
    linhas: linhasRelatorio,
    horas,
    esperando,
    motivos: [...motivosMap.entries()].map(([motivo, total]) => ({ motivo, total })).sort((a, b) => b.total - a.total),
    tempoMedioResposta: media(todasPrimeiras),
  };
}

export async function kpisDoDia() {
  const r = await getRelatorio({ periodo: "hoje", atendenteId: "todos", canal: "todos" });
  return { tempoMedioResposta: r.tempoMedioResposta, mediaHorarioComercial: r.cards.primeiraComercial, novasHoje: r.cards.novas, respondidas: r.cards.respondidas, semResposta: r.cards.semResposta };
}
