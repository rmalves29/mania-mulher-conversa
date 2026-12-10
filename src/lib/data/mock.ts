import type {
  Atendente, Atendimento, ClienteShopify, Conexao, Conhecimento, Contato, Conversa, CrmCliente, Fluxo,
  HorarioComercial, Marcacao, Mensagem, Pagamento, PesquisaPergunta, PesquisaResposta, RespostaRapida,
} from "./types";
import { minutosAtras as m } from "./tempo";

export const atendentes: Atendente[] = [
  { id: "a1", nome: "Rafael Alves", papel: "admin", online: true },
  { id: "a2", nome: "Juliana Costa", papel: "atendente", online: true },
  { id: "a3", nome: "Camila Rocha", papel: "atendente", online: true },
  { id: "a4", nome: "Patrícia Lima", papel: "atendente", online: false },
];

export const conexoes: Conexao[] = [
  { id: "c1", canal: "whatsapp", nome: "Loja Principal", identificador: "(11) 98877-1020", status: "conectado", atendente_fixo_id: null },
  { id: "c2", canal: "whatsapp", nome: "Vendas Live", identificador: "(11) 97766-3040", status: "conectado", atendente_fixo_id: "a3" },
  { id: "c3", canal: "instagram", nome: "Instagram", identificador: "@maniademulher", status: "conectado", atendente_fixo_id: null },
];

export const marcacoes: Marcacao[] = [
  { id: "t1", nome: "Novo contato", cor: "#2563eb", automatica: true },
  { id: "t2", nome: "Aguardando pagamento", cor: "#d97706", automatica: false },
  { id: "t3", nome: "Comprou", cor: "#16a34a", automatica: false },
  { id: "t4", nome: "Troca ou devolução", cor: "#9333ea", automatica: false },
  { id: "t5", nome: "Aguardando cliente", cor: "#0891b2", automatica: true },
  { id: "t6", nome: "Finalizado", cor: "#64748b", automatica: true },
];

const c = (id: string, nome: string, tel: string | null, ig: string | null, vip: boolean, desde: string, shop: string | null): Contato =>
  ({ id, nome, telefone: tel, instagram_usuario: ig, foto_url: null, shopify_customer_id: shop, vip, primeiro_contato_em: desde });

export const contatos: Contato[] = [
  c("p1", "Fernanda Souza", "(11) 99123-4455", "@fe.souza", true, "2023-03-14T10:00:00-03:00", "7781"),
  c("p2", "Mariana Oliveira", "(21) 98456-7788", null, false, "2025-08-02T10:00:00-03:00", "7782"),
  c("p3", "Beatriz Santos", null, "@bia.santos", false, "2026-12-10T09:00:00-03:00", null),
  c("p4", "Larissa Mendes", "(31) 99654-1200", "@lari.mendes", true, "2022-11-20T10:00:00-03:00", "7784"),
  c("p5", "Aline Ferreira", "(11) 97222-8899", null, false, "2026-06-11T10:00:00-03:00", "7785"),
  c("p6", "Carolina Ribeiro", "(19) 98111-2233", null, false, "2026-12-10T08:10:00-03:00", null),
  c("p7", "Juliana Martins", null, "@jumartins", false, "2025-02-18T10:00:00-03:00", "7787"),
  c("p8", "Renata Carvalho", "(41) 99888-7766", null, true, "2021-07-05T10:00:00-03:00", "7788"),
  c("p9", "Tatiane Gomes", "(11) 96555-4433", null, false, "2026-10-01T10:00:00-03:00", "7789"),
  c("p10", "Priscila Duarte", "(85) 98222-1100", "@pri.duarte", false, "2026-12-09T18:00:00-03:00", null),
];

const cv = (id: string, contato: string, conexao: string, at: string | null, status: Conversa["status"], ultMin: number, dir: Conversa["ultima_mensagem_direcao"], aguardando: number | null): Conversa =>
  ({ id, contato_id: contato, conexao_id: conexao, atendente_id: at, status, ultima_mensagem_em: m(ultMin), ultima_mensagem_direcao: dir, aguardando_resposta_desde: aguardando === null ? null : m(aguardando) });

export const conversas: Conversa[] = [
  cv("v1", "p1", "c1", "a2", "em_atendimento", 4, "cliente", 4),
  cv("v2", "p2", "c1", "a2", "em_atendimento", 255, "cliente", 255),
  cv("v3", "p3", "c3", "a3", "novo", 12, "cliente", 12),
  cv("v4", "p4", "c2", "a3", "aguardando_cliente", 95, "atendente", null),
  cv("v5", "p5", "c1", "a2", "em_atendimento", 410, "cliente", 410),
  cv("v6", "p6", "c1", null, "novo", 25, "cliente", 25),
  cv("v7", "p7", "c3", "a3", "finalizado", 300, "atendente", null),
  cv("v8", "p8", "c1", "a2", "aguardando_cliente", 60 * 30, "atendente", null),
  cv("v9", "p9", "c2", "a3", "em_atendimento", 48, "cliente", 48),
  cv("v10", "p10", "c3", "a4", "finalizado", 60 * 20, "atendente", null),
];

let seq = 0;
const msg = (conversa: string, direcao: Mensagem["direcao"], min: number, texto: string | null, extra: Partial<Mensagem> = {}): Mensagem => ({
  id: `m${++seq}`, conversa_id: conversa, direcao, autor_id: direcao === "atendente" ? "a2" : null, origem: "sistema", tipo: "texto",
  texto, midia_url: null, transcricao: null, nota_interna: false, enviada_em: m(min), ...extra,
});

export const mensagens: Mensagem[] = [
  msg("v1", "cliente", 40, "Oi! Vi o vestido midi floral na live de ontem, ainda tem no tamanho M?"),
  msg("v1", "atendente", 34, "Oi, Fernanda! Tem sim, o M está disponível na cor verde e na rosé."),
  msg("v1", "cliente", 30, null, { tipo: "audio", midia_url: "audio", transcricao: "Quero o verde. Vocês conseguem mandar para Campinas até sexta? É para um casamento no sábado." }),
  msg("v1", "atendente", 22, "Conseguimos sim! Vou gerar o link de pagamento com frete expresso.", { origem: "celular" }),
  msg("v1", "atendente", 21, "Cliente VIP, liberar frete grátis conforme política.", { nota_interna: true, autor_id: "a1" }),
  msg("v1", "cliente", 4, "Perfeito. O pedido #10482 que fiz mês passado já foi entregue, obrigada! Pode mandar o link."),
  msg("v2", "cliente", 300, "Bom dia, quero trocar a blusa do pedido #10455, ficou pequena."),
  msg("v2", "atendente", 290, "Bom dia, Mariana! Claro, qual tamanho você prefere?"),
  msg("v2", "cliente", 255, "O G, por favor. Como faço para enviar de volta?"),
  msg("v3", "cliente", 12, "Oi, vocês têm loja física? Queria experimentar o macacão de linho."),
  msg("v4", "cliente", 120, "Quero levar o conjunto de alfaiataria preto."),
  msg("v4", "atendente", 95, "Ótimo! Segue o link do Mercado Pago: https://mpago.la/2xR9k  valor R$ 389,90", { autor_id: "a3" }),
  msg("v5", "cliente", 480, "Meu pedido #10470 ainda não chegou, qual o rastreio?"),
  msg("v5", "atendente", 470, "Vou verificar com a transportadora e já te retorno."),
  msg("v5", "cliente", 410, "Alguma novidade? Já faz 8 dias."),
  msg("v6", "cliente", 25, "Olá! Vocês aceitam Pix? Quero comprar a saia plissada."),
  msg("v7", "cliente", 340, "Amei a bolsa, chegou certinho!"),
  msg("v7", "atendente", 300, "Que bom, Juliana! Obrigada pela confiança.", { autor_id: "a3" }),
  msg("v8", "cliente", 60 * 31, "Vou ver com meu marido se fecho os dois vestidos."),
  msg("v8", "atendente", 60 * 30, "Combinado, Renata! Fico no aguardo.", { origem: "celular" }),
  msg("v9", "cliente", 70, null, { tipo: "imagem", midia_url: "imagem", texto: "Esse modelo tem em azul?" }),
  msg("v9", "cliente", 48, "É o da foto, tamanho P."),
  msg("v10", "cliente", 60 * 21, "Qual o prazo para Fortaleza?"),
  msg("v10", "ia", 60 * 20.9, "Para Fortaleza o prazo é de 6 a 9 dias úteis pelo PAC ou 3 a 4 dias pelo Sedex.", { origem: "automatica" }),
  msg("v10", "atendente", 60 * 20, "Qualquer dúvida estou por aqui, Priscila!", { autor_id: "a4" }),
];

export const atendimentos: Atendimento[] = [
  { id: "at1", conversa_id: "v1", atendente_id: "a2", iniciado_em: m(60 * 24 * 30), primeira_resposta_em: m(60 * 24 * 30 - 6), finalizado_em: m(60 * 24 * 29), finalizado_automatico: false, resolvido_pela_ia: false, comprou: true, valor_venda: 459.8, resumo: "Comprou dois vestidos (pedido #10482). Pediu entrega rápida. Gosta de tons de verde." },
  { id: "at2", conversa_id: "v2", atendente_id: "a2", iniciado_em: m(60 * 24 * 12), primeira_resposta_em: m(60 * 24 * 12 - 15), finalizado_em: m(60 * 24 * 11), finalizado_automatico: false, resolvido_pela_ia: false, comprou: true, valor_venda: 129.9, resumo: "Comprou blusa de tricô P. Pagamento via link MP." },
  { id: "at3", conversa_id: "v7", atendente_id: "a3", iniciado_em: m(340), primeira_resposta_em: m(300), finalizado_em: m(290), finalizado_automatico: false, resolvido_pela_ia: false, comprou: false, valor_venda: null, resumo: "Elogio sobre a bolsa recebida." },
  { id: "at4", conversa_id: "v10", atendente_id: "a4", iniciado_em: m(60 * 21), primeira_resposta_em: m(60 * 20.9), finalizado_em: m(60 * 19), finalizado_automatico: true, resolvido_pela_ia: true, comprou: false, valor_venda: null, resumo: "Dúvida sobre prazo de entrega para Fortaleza, respondida pela IA." },
  { id: "at5", conversa_id: "v4", atendente_id: "a3", iniciado_em: m(60 * 24 * 40), primeira_resposta_em: m(60 * 24 * 40 - 3), finalizado_em: m(60 * 24 * 39), finalizado_automatico: false, resolvido_pela_ia: false, comprou: true, valor_venda: 712.5, resumo: "Comprou kit de 3 peças da coleção verão. Prefere receber no trabalho." },
];

export const conversaMarcacoes: Record<string, string[]> = {
  v1: ["t2"], v2: ["t4"], v3: ["t1"], v4: ["t2", "t5"], v5: [], v6: ["t1"], v7: ["t6"], v8: ["t5"], v9: [], v10: ["t6"],
};

export const pagamentos: Pagamento[] = [
  { id: "pg1", conversa_id: "v4", tipo: "link_mp", valor: 389.9, link: "https://mpago.la/2xR9k", status: "pendente", pago_em: null },
  { id: "pg2", conversa_id: "v2", tipo: "link_mp", valor: 129.9, link: "https://mpago.la/1aB3c", status: "pago", pago_em: m(60 * 24 * 11) },
];

export const respostasRapidas: RespostaRapida[] = [
  { atalho: "/oi", texto: "Oi, {nome_cliente}! Aqui é a {atendente} da Mania de Mulher. Como posso te ajudar?" },
  { atalho: "/rastreio", texto: "Seu código de rastreio é {codigo}. Acompanhe em https://rastreamento.correios.com.br" },
  { atalho: "/troca", texto: "Para trocas, você tem até 30 dias após o recebimento. Vou te enviar a etiqueta de postagem." },
  { atalho: "/pix", texto: "Nossa chave Pix é o CNPJ 12.345.678/0001-90 (Mania de Mulher LTDA). Me envie o comprovante, por favor." },
  { atalho: "/prazo", texto: "O prazo de envio é de até 2 dias úteis após a confirmação do pagamento." },
];

export const horarios: HorarioComercial[] = [
  { dia_semana: 0, abre: null, fecha: null }, { dia_semana: 1, abre: "09:00", fecha: "18:00" }, { dia_semana: 2, abre: "09:00", fecha: "18:00" },
  { dia_semana: 3, abre: "09:00", fecha: "18:00" }, { dia_semana: 4, abre: "09:00", fecha: "18:00" }, { dia_semana: 5, abre: "09:00", fecha: "18:00" },
  { dia_semana: 6, abre: "09:00", fecha: "13:00" },
];
export const feriados: string[] = ["2026-12-25", "2027-01-01"];

export const conhecimento: Conhecimento[] = [
  { id: "k1", assunto: "Prazo de entrega", pergunta: "Qual o prazo para minha cidade?", resposta: "Capitais do Sudeste: 2 a 4 dias úteis. Demais regiões: 5 a 9 dias úteis.", status: "aprovado", modo: "responder_sozinha" },
  { id: "k2", assunto: "Trocas", pergunta: "Como faço para trocar?", resposta: "Trocas em até 30 dias, com etiqueta e sem uso. A primeira troca é grátis.", status: "aprovado", modo: "sugerir" },
  { id: "k3", assunto: "Pagamento", pergunta: "Posso parcelar?", resposta: "Parcelamos em até 6x sem juros no cartão pelo link do Mercado Pago.", status: "pendente", modo: "sugerir" },
  { id: "k4", assunto: "Loja física", pergunta: "Vocês têm loja física?", resposta: "Sim, na Rua Augusta, 1200, São Paulo, de segunda a sábado.", status: "pendente", modo: "sugerir" },
];

export const fluxos: Fluxo[] = [
  { id: "f1", nome: "Link de pagamento não pago", gatilho: "Link Mercado Pago enviado", ativo: true, etapas: [
    { id: "e1", ordem: 1, espera_horas: 2, mensagem: "Oi, {nome_cliente}! Conseguiu finalizar o pagamento de {valor}? O link é {link_pagamento}" },
    { id: "e2", ordem: 2, espera_horas: 24, mensagem: "{nome_cliente}, separei o {produto} para você. Posso ajudar em algo?" },
  ] },
  { id: "f2", nome: "Carrinho abandonado", gatilho: "Carrinho aberto há 3h na Shopify", ativo: false, etapas: [
    { id: "e3", ordem: 1, espera_horas: 3, mensagem: "Oi, {nome_cliente}! Aqui é a {atendente}. Vi que o {produto} ficou no seu carrinho. Quer ajuda?" },
  ] },
];

export const perguntas: PesquisaPergunta[] = [
  { id: "q1", ordem: 1, texto: "De 1 a 5, como você avalia o atendimento?", tipo: "nota_1_5", opcoes: null, mostrar_se_pergunta_id: null, mostrar_se_resposta: null },
  { id: "q2", ordem: 2, texto: "Você finalizou sua compra?", tipo: "sim_nao", opcoes: null, mostrar_se_pergunta_id: null, mostrar_se_resposta: null },
  { id: "q3", ordem: 3, texto: "O que mais influenciou sua compra?", tipo: "escolha", opcoes: ["Preço", "Atendimento", "Qualidade", "Prazo"], mostrar_se_pergunta_id: "q2", mostrar_se_resposta: "Sim" },
  { id: "q4", ordem: 4, texto: "O que impediu a compra?", tipo: "escolha", opcoes: ["Preço", "Frete", "Tamanho indisponível", "Ainda decidindo"], mostrar_se_pergunta_id: "q2", mostrar_se_resposta: "Não" },
];

export const respostasPesquisa: PesquisaResposta[] = [
  { id: "r1", conversa_id: "v7", atendente_id: "a3", nota: 5, comprou: true, motivo: "Atendimento", comentario: "Muito atenciosa!" },
  { id: "r2", conversa_id: "v10", atendente_id: "a4", nota: 4, comprou: false, motivo: "Frete", comentario: null },
  { id: "r3", conversa_id: "v2", atendente_id: "a2", nota: 5, comprou: true, motivo: "Qualidade", comentario: "Troca rápida." },
  { id: "r4", conversa_id: "v4", atendente_id: "a3", nota: 4, comprou: true, motivo: "Atendimento", comentario: null },
  { id: "r5", conversa_id: "v8", atendente_id: "a2", nota: 3, comprou: false, motivo: "Preço", comentario: "Achei caro o frete." },
];

const ped = (n: string, dias: number, valor: number, status: ClienteShopify["ultimos"][number]["status"], nota: string | null = null) =>
  ({ id: n, numero: `#${n}`, data: m(60 * 24 * dias), valor, status, nota, admin_url: `https://admin.shopify.com/store/maniademulher/orders/${n}` });

export const shopify: Record<string, ClienteShopify> = {
  p1: { pedidos_total: 9, total_gasto: 3180.4, ultimos: [ped("10482", 30, 459.8, "EN", "Embalar para presente."), ped("10311", 75, 289.9, "PG")],
    carrinho: { itens: [{ nome: "Vestido Midi Floral Verde M", qtd: 1, preco: 279.9 }, { nome: "Cinto Couro Caramelo", qtd: 1, preco: 89.9 }], total: 369.8, atualizado_em: m(55), link: "https://maniademulher.com.br/cart/c/abc123" } },
  p2: { pedidos_total: 3, total_gasto: 498.7, ultimos: [ped("10455", 12, 129.9, "PG"), ped("10201", 120, 189.4, "EN")], carrinho: null },
  p4: { pedidos_total: 14, total_gasto: 5820, ultimos: [ped("10490", 1, 389.9, "NP"), ped("10377", 40, 712.5, "EN", "Entregar no endereço comercial.")],
    carrinho: null },
  p5: { pedidos_total: 2, total_gasto: 319.8, ultimos: [ped("10470", 8, 199.9, "E"), ped("10102", 160, 119.9, "EN")], carrinho: null },
  p7: { pedidos_total: 4, total_gasto: 1020, ultimos: [ped("10460", 6, 349, "EN"), ped("10250", 90, 159, "C")],
    carrinho: { itens: [{ nome: "Bolsa Tiracolo Off-white", qtd: 1, preco: 219.9 }], total: 219.9, atualizado_em: m(60 * 26), link: "https://maniademulher.com.br/cart/c/def456" } },
  p8: { pedidos_total: 21, total_gasto: 8740.3, ultimos: [ped("10475", 5, 559.8, "P"), ped("10402", 33, 420, "EN")], carrinho: null },
  p9: { pedidos_total: 1, total_gasto: 149.9, ultimos: [ped("10420", 25, 149.9, "EN")], carrinho: null },
};

export const crm: Record<string, CrmCliente> = {
  p1: { segmento: "Cliente fiel", cidade: "Campinas/SP", aniversario: "14/03", tamanho: "M / 38", preferencias: "Vestidos midi, tons de verde" },
  p4: { segmento: "Top 50", cidade: "Belo Horizonte/MG", aniversario: "02/09", tamanho: "P / 36", preferencias: "Alfaiataria, preto e off-white" },
  p8: { segmento: "Top 10", cidade: "Curitiba/PR", aniversario: "21/07", tamanho: "G / 42", preferencias: "Vestidos longos para festa" },
};

export const sugestoesIA: Record<string, string> = {
  v1: "Claro, Fernanda! Segue o link com frete expresso grátis para Campinas: https://mpago.la/3vD7q. Chega até sexta.",
  v3: "Oi, Beatriz! Temos sim, na Rua Augusta, 1200, São Paulo, de segunda a sábado. O macacão de linho está disponível do P ao G.",
  v6: "Olá, Carolina! Aceitamos Pix sim. A saia plissada sai por R$ 159,90. Posso gerar o pedido para você?",
};

export const vipCriterio = { pedidosMin: 8, gastoMin: 3000 };
export const config = {
  foraHorario: { ativo: true, mensagem: "Oi, {nome_cliente}! Nosso atendimento funciona de segunda a sexta, das 9h às 18h, e sábado das 9h às 13h. Responderemos assim que possível." },
  aguardandoCliente: { lembreteDias: 2, lembreteMensagem: "Oi, {nome_cliente}, tudo bem? Conseguiu verificar?", finalizarDias: 7 },
  alertaHoras: 3,
  pesquisaHorasApos: 2,
  roteamento: { menosAbertas: true, mesmaAtendente: true, redistribuirAusente: true, numeroFixo: true },
};
