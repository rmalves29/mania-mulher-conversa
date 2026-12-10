// Camada de dados. Hoje usa dados de exemplo em memória (./mock); trocar cada função
// pela consulta equivalente às tabelas atendimento_* do Supabase externo.
import * as db from "./mock";
import type { Atendente, ConversaResumo, Mensagem, Marcacao, RespostaRapida, Canal } from "./types";
import { AGORA, diffMin, minutosAtras } from "./tempo";

export * from "./types";
const espera = <T,>(v: T): Promise<T> => Promise.resolve(structuredClone(v));

export const listAtendentes = () => espera(db.atendentes);
export const listConexoes = () => espera(db.conexoes);
export const listMarcacoes = () => espera(db.marcacoes);

function resumo(id: string): ConversaResumo | null {
  const conversa = db.conversas.find((c) => c.id === id);
  if (!conversa) return null;
  const contato = db.contatos.find((c) => c.id === conversa.contato_id);
  const conexao = db.conexoes.find((c) => c.id === conversa.conexao_id);
  if (!contato || !conexao) return null;
  const msgs = db.mensagens.filter((mm) => mm.conversa_id === id && !mm.nota_interna);
  const shop = db.shopify[contato.id];
  return {
    conversa, contato, conexao,
    atendente: db.atendentes.find((a) => a.id === conversa.atendente_id) ?? null,
    ultima: msgs[msgs.length - 1] ?? null,
    marcacoes: (db.conversaMarcacoes[id] ?? []).map((t) => db.marcacoes.find((x) => x.id === t)).filter((x): x is Marcacao => !!x),
    carrinhoAberto: !!shop?.carrinho,
    jaComprou: (shop?.pedidos_total ?? 0) > 0,
  };
}

export function listConversas(opts: { atendenteId?: string; conexaoId?: string }) {
  const lista = db.conversas
    .filter((c) => (!opts.atendenteId || c.atendente_id === opts.atendenteId) && (!opts.conexaoId || c.conexao_id === opts.conexaoId))
    .map((c) => resumo(c.id)).filter((x): x is ConversaResumo => !!x)
    .sort((a, b) => b.conversa.ultima_mensagem_em.localeCompare(a.conversa.ultima_mensagem_em));
  return espera(lista);
}

export function getConversa(id: string) {
  const r = resumo(id);
  if (!r) return espera(null);
  const mensagens = db.mensagens.filter((m) => m.conversa_id === id).sort((a, b) => a.enviada_em.localeCompare(b.enviada_em));
  const ultimoAtendimento = db.atendimentos.filter((a) => a.conversa_id === id && a.finalizado_em)
    .sort((a, b) => (b.finalizado_em ?? "").localeCompare(a.finalizado_em ?? ""))[0] ?? null;
  return espera({
    ...r, mensagens, ultimoAtendimento,
    pagamentos: db.pagamentos.filter((p) => p.conversa_id === id),
    sugestaoIA: db.sugestoesIA[id] ?? null,
    shopify: db.shopify[r.contato.id] ?? null,
    crm: db.crm[r.contato.id] ?? null,
  });
}

export function enviarMensagem(conversaId: string, autor: Atendente, texto: string, nota: boolean, tipo: Mensagem["tipo"] = "texto") {
  const nova: Mensagem = {
    id: `m${Date.now()}`, conversa_id: conversaId, direcao: "atendente", autor_id: autor.id, origem: "sistema", tipo,
    texto: tipo === "audio" ? null : texto, midia_url: tipo === "texto" ? null : "midia", transcricao: tipo === "audio" ? texto : null,
    nota_interna: nota, enviada_em: new Date(AGORA + 60000).toISOString(),
  };
  db.mensagens.push(nova);
  const c = db.conversas.find((x) => x.id === conversaId);
  if (c && !nota) {
    c.ultima_mensagem_em = nova.enviada_em; c.ultima_mensagem_direcao = "atendente"; c.aguardando_resposta_desde = null;
    if (c.status === "novo") c.status = "em_atendimento";
    if (!c.atendente_id) c.atendente_id = autor.id;
  }
  delete db.sugestoesIA[conversaId];
  return espera(nova);
}

export function finalizarConversa(conversaId: string, comprou: boolean, valor: number | null) {
  const c = db.conversas.find((x) => x.id === conversaId);
  if (c) { c.status = "finalizado"; c.aguardando_resposta_desde = null; }
  db.atendimentos.push({ id: `at${Date.now()}`, conversa_id: conversaId, atendente_id: c?.atendente_id ?? null, iniciado_em: minutosAtras(120),
    primeira_resposta_em: minutosAtras(110), finalizado_em: new Date(AGORA).toISOString(), finalizado_automatico: false, resolvido_pela_ia: false,
    comprou, valor_venda: valor, resumo: comprou ? `Venda concluída${valor ? ` de R$ ${valor.toFixed(2)}` : ""}.` : "Atendimento finalizado sem venda." });
  const tags = db.conversaMarcacoes[conversaId] ?? [];
  db.conversaMarcacoes[conversaId] = [...new Set([...tags, "t6", ...(comprou ? ["t3"] : [])])];
  return espera(true);
}

export function transferirConversa(conversaId: string, atendenteId: string) {
  const c = db.conversas.find((x) => x.id === conversaId);
  if (c) c.atendente_id = atendenteId;
  return espera(true);
}

export function transferirEmMassa(de: string, para: string) {
  let n = 0;
  db.conversas.forEach((c) => { if (c.atendente_id === de && c.status !== "finalizado") { c.atendente_id = para; n++; } });
  return espera(n);
}

export function alternarMarcacao(conversaId: string, marcacaoId: string) {
  const atual = db.conversaMarcacoes[conversaId] ?? [];
  db.conversaMarcacoes[conversaId] = atual.includes(marcacaoId) ? atual.filter((x) => x !== marcacaoId) : [...atual, marcacaoId];
  return espera(true);
}

export function buscar(q: string, atendenteId?: string) {
  const t = q.trim().toLowerCase();
  if (t.length < 2) return espera({ contatos: [] as ConversaResumo[], mensagens: [] as { resumo: ConversaResumo; mensagem: Mensagem }[] });
  const permitidas = db.conversas.filter((c) => !atendenteId || c.atendente_id === atendenteId);
  const contatos: ConversaResumo[] = [];
  const mensagens: { resumo: ConversaResumo; mensagem: Mensagem }[] = [];
  for (const c of permitidas) {
    const r = resumo(c.id);
    if (!r) continue;
    const pedidos = (db.shopify[r.contato.id]?.ultimos ?? []).map((p) => p.numero.toLowerCase());
    const campos = [r.contato.nome, r.contato.telefone ?? "", r.contato.telefone?.replace(/\D/g, "") ?? "", r.contato.instagram_usuario ?? "", ...pedidos];
    if (campos.some((f) => f.toLowerCase().includes(t))) contatos.push(r);
    db.mensagens.filter((mm) => mm.conversa_id === c.id && `${mm.texto ?? ""} ${mm.transcricao ?? ""}`.toLowerCase().includes(t))
      .forEach((mensagem) => mensagens.push({ resumo: r, mensagem }));
  }
  return espera({ contatos, mensagens });
}

export function kpisDoDia() {
  const hoje = db.conversas;
  const respondidas = hoje.filter((c) => c.ultima_mensagem_direcao !== "cliente").length;
  return espera({ tempoMedioResposta: 14, mediaHorarioComercial: 9, novasHoje: 7, respondidas, semResposta: hoje.filter((c) => c.ultima_mensagem_direcao === "cliente" && c.status !== "finalizado").length });
}

export const listRespostasRapidas = () => espera(db.respostasRapidas);
export function salvarRespostaRapida(r: RespostaRapida, atalhoAntigo?: string) {
  const i = db.respostasRapidas.findIndex((x) => x.atalho === (atalhoAntigo ?? r.atalho));
  if (i >= 0) db.respostasRapidas[i] = r; else db.respostasRapidas.push(r);
  return espera(true);
}
export function excluirRespostaRapida(atalho: string) {
  const i = db.respostasRapidas.findIndex((x) => x.atalho === atalho);
  if (i >= 0) db.respostasRapidas.splice(i, 1);
  return espera(true);
}

export function getAdmin() {
  const abertasPor = (id: string) => db.conversas.filter((c) => c.atendente_id === id && c.status !== "finalizado").length;
  return espera({
    atendentes: db.atendentes.map((a) => ({ ...a, abertas: abertasPor(a.id) })),
    conexoes: db.conexoes, horarios: db.horarios, feriados: db.feriados, conhecimento: db.conhecimento, fluxos: db.fluxos,
    perguntas: db.perguntas, respostasPesquisa: db.respostasPesquisa, vip: db.vipCriterio, config: db.config,
  });
}
export function atualizarConhecimento(id: string, patch: Partial<{ status: "pendente" | "aprovado" | "rejeitado"; modo: "sugerir" | "responder_sozinha" }>) {
  const k = db.conhecimento.find((x) => x.id === id);
  if (k) Object.assign(k, patch);
  return espera(true);
}

export function getRelatorio(f: { atendenteId: string; canal: Canal | "todos"; periodo: string }) {
  const fator = f.periodo === "hoje" ? 1 : f.periodo === "7d" ? 6.4 : 26;
  const n = (v: number) => Math.round(v * fator);
  const lista = db.atendentes.filter((a) => f.atendenteId === "todos" || a.id === f.atendenteId);
  const linhas = lista.map((a, i) => {
    const vendas = n([2, 3, 4, 1][i] ?? 1);
    const atend = n([6, 11, 9, 4][i] ?? 3);
    return { atendente: a, atendimentos: atend, mensagens: atend * 7, primeiraComercial: [6, 11, 8, 15][i] ?? 10, primeiraFora: [38, 52, 41, 70][i] ?? 45,
      duracao: [42, 55, 37, 61][i] ?? 45, finalizados: Math.max(atend - 1, 0), vendas, valor: vendas * 312.4, porVenda: vendas ? +(atend / vendas).toFixed(1) : 0,
      alertas: [0, 2, 1, 1][i] ?? 0, celular: n([1, 4, 2, 0][i] ?? 0) };
  });
  const soma = (k: "atendimentos" | "vendas" | "valor") => linhas.reduce((s, l) => s + l[k], 0);
  const horas = Array.from({ length: 24 }, (_, h) => ({ hora: `${String(h).padStart(2, "0")}h`, conversas: n(Math.max(0, Math.round(4 * Math.sin(((h - 6) / 18) * Math.PI)) + (h === 20 || h === 21 ? 2 : 0))), fora: h < 9 || h >= 18 }));
  const esperando = db.conversas.filter((c) => c.aguardando_resposta_desde && c.status !== "finalizado")
    .map((c) => ({ resumo: resumo(c.id)!, minutos: diffMin(c.aguardando_resposta_desde!) })).sort((a, b) => b.minutos - a.minutos);
  return espera({
    cards: { novas: n(7), respondidas: n(5), semResposta: n(2), primeiraComercial: 9, primeiraFora: 47, esperaMedia: 18, duracaoMedia: 48,
      vendas: soma("vendas"), valorVendas: soma("valor"), porVenda: soma("vendas") ? +(soma("atendimentos") / soma("vendas")).toFixed(1) : 0, ia: n(1) },
    linhas, horas, esperando,
    motivos: [{ motivo: "Dúvida de produto", total: n(9) }, { motivo: "Compra", total: n(7) }, { motivo: "Rastreio", total: n(5) }, { motivo: "Troca", total: n(3) }, { motivo: "Pagamento", total: n(2) }],
  });
}
