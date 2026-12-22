// Regras aprovadas de resposta automática (pedido/rastreio e troca/devolução).
// Só lógica pura (sem rede nem banco): recebe os dados já consultados e devolve a decisão.
// Devolve null quando a situação não está entre as regras aprovadas: aí segue o fluxo normal
// (sugestão no grupo de aprovação).

export type EventoRastreio = { status: string; em: string | null; mensagem: string };
export type EnvioPedido = { status: string; criadoEm: string | null; entregueEm: string | null; codigo: string | null; link: string | null; eventos: EventoRastreio[] };
export type PedidoDetalhe = {
  pedido: string; criadoEm: string; pagoEm: string | null; pagamento: string; cancelado: boolean; retirada: boolean;
  itens: string; total: number; frete: string | null; prazoEntrega: string | null; envios: EnvioPedido[];
};
export type TipoPedido = "consulta" | "urgencia" | "atraso" | "endereco" | "nao_recebido" | "extravio" | "avaria" | "outro";
export type TipoTroca = "como_funciona" | "status" | "defeito" | "erro" | "outro";
export type Intencao = { assunto: "pedido" | "troca" | "outro"; tipo: string; numero_pedido: string; reclamacao: boolean; outros_assuntos: boolean };
export type Decisao = { acao: "responder" | "encaminhar"; regra: string; texto: string; motivo: string; nota: string };
export type Troca = {
  protocol: string | null; order_number: string | null; status: string; reversa_status: string | null;
  posting_code: string | null; is_exception: boolean | null; created_at: string | null;
};
export type Contexto = { agora: Date; feriados: string[]; prazoPostagemDiasUteis: number; midiaRecente: boolean };

export const FRASE_ENCAMINHAR = "Vou encaminhar seu atendimento para uma de nossas atendentes verificar seu pedido.";
const FRASE_ENCAMINHAR_TROCA = "Vou encaminhar seu atendimento para uma de nossas atendentes verificar sua solicitação.";
const TZ = "America/Sao_Paulo";
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

// ---------- datas (sempre no horário de Brasília, como AAAA-MM-DD) ----------
export function dataLocal(d: Date | string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(typeof d === "string" ? new Date(d) : d);
}
const utc = (dia: string) => new Date(`${dia}T12:00:00Z`);
const maisUm = (dia: string) => new Date(utc(dia).getTime() + 86400000).toISOString().slice(0, 10);
const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const diaSemana = (dia: string) => DIAS[utc(dia).getUTCDay()] ?? "";

// Feriados nacionais (fixos + Sexta-feira Santa). Os demais vêm do cadastro de feriados do Admin.
export function feriadosNacionais(ano: number): string[] {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  const pascoa = Date.UTC(ano, mes - 1, dia, 12);
  const sextaSanta = new Date(pascoa - 2 * 86400000).toISOString().slice(0, 10);
  return [...["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map((x) => `${ano}-${x}`), sextaSanta];
}

export function diaUtil(dia: string, feriados: string[]): boolean {
  const s = utc(dia).getUTCDay();
  if (s === 0 || s === 6) return false;
  return !feriados.includes(dia) && !feriadosNacionais(Number(dia.slice(0, 4))).includes(dia);
}

// Soma dias úteis a partir do dia seguinte (pagamento na segunda + 3 dias úteis = quinta).
export function somarDiasUteis(dia: string, n: number, feriados: string[]): string {
  let atual = dia;
  for (let faltam = n; faltam > 0;) { atual = maisUm(atual); if (diaUtil(atual, feriados)) faltam--; }
  return atual;
}

export function limitePostagem(pagoEm: string, ctx: Contexto): string {
  return somarDiasUteis(dataLocal(pagoEm), ctx.prazoPostagemDiasUteis, ctx.feriados);
}

// ---------- pedido vindo da Shopify ----------
export function detalharPedido(o: any): PedidoDetalhe {
  const pago = (o?.transactions || []).filter((t: any) => ["SALE", "CAPTURE"].includes(String(t?.kind)) && String(t?.status) === "SUCCESS" && t?.processedAt)
    .map((t: any) => String(t.processedAt)).sort()[0] as string | undefined;
  const pagamento = String(o?.displayFinancialStatus || "");
  const codigoFrete = String(o?.shippingLine?.code || "");
  const envios: EnvioPedido[] = (o?.fulfillments || [])
    .filter((f: any) => !["CANCELLED", "ERROR"].includes(String(f?.status || "")))
    .map((f: any) => ({
      status: String(f?.displayStatus || ""), criadoEm: f?.createdAt ? String(f.createdAt) : null, entregueEm: f?.deliveredAt ? String(f.deliveredAt) : null,
      codigo: f?.trackingInfo?.[0]?.number ? String(f.trackingInfo[0].number) : null, link: f?.trackingInfo?.[0]?.url ? String(f.trackingInfo[0].url) : null,
      eventos: (f?.events?.nodes || []).map((e: any) => ({ status: String(e?.status || ""), em: e?.happenedAt ? String(e.happenedAt) : null, mensagem: String(e?.message || "") }))
        .sort((x: EventoRastreio, y: EventoRastreio) => String(y.em || "").localeCompare(String(x.em || ""))),
    }))
    .sort((x: EnvioPedido, y: EnvioPedido) => String(y.criadoEm || "").localeCompare(String(x.criadoEm || "")));
  return {
    pedido: String(o?.name || ""), criadoEm: String(o?.createdAt || ""), pagamento, cancelado: !!o?.cancelledAt,
    pagoEm: pago ?? (pagamento === "PAID" && o?.processedAt ? String(o.processedAt) : null),
    retirada: /retir/i.test(String(o?.shippingLine?.title || "")),
    itens: (o?.lineItems?.nodes || []).map((i: any) => `${i?.quantity}x ${i?.title}`).join(", "),
    total: Number(o?.totalPriceSet?.shopMoney?.amount || 0), frete: o?.shippingLine?.title ? String(o.shippingLine.title) : null,
    prazoEntrega: codigoFrete.match(/~(\d{4}-\d{2}-\d{2})$/)?.[1] ?? null, envios,
  };
}

const entregue = (p: PedidoDetalhe) => p.envios.some((e) => e.status === "DELIVERED");

// Escolhe o pedido de que a cliente fala. Sem número e com mais de um pedido em aberto, não decide sozinha.
export function escolherPedido(pedidos: PedidoDetalhe[], numero: string): PedidoDetalhe | null {
  const n = numero.replace(/\D/g, "");
  if (n) return pedidos.find((p) => p.pedido.replace(/\D/g, "") === n) ?? null;
  const validos = pedidos.filter((p) => !p.cancelado);
  const abertos = validos.filter((p) => p.pagamento === "PAID" && !entregue(p));
  if (abertos.length > 1) return null;
  return abertos[0] ?? validos[0] ?? null;
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function partesEvento(e: EventoRastreio | undefined) {
  const bruto = e?.mensagem || "";
  const i = bruto.indexOf(" — ");
  return { local: i > 0 ? bruto.slice(0, i).trim() : "", descricao: (i > 0 ? bruto.slice(i + 3) : bruto).trim(), quando: e?.em ? ddmm(dataLocal(e.em)) : "" };
}
const RE_RETORNO = /(devolvid|devolucao|retorn|remetente)/;
const RE_ENDERECO = /(endereco (incorreto|insuficiente|incompleto|errado|nao encontrado|nao localizado)|desconhecido|mudou-se|mudou se|numero inexistente)/;
const RE_EXTRAVIO = /(extravi|roub|furt|avaria|danific|sinistr|apreend)/;
const RE_RETIRADA = /(aguardando retirada|disponivel para retirada)/;

function dadosPedido(p: PedidoDetalhe, ctx: Contexto): string {
  const envio = p.envios[0];
  const ult = partesEvento(envio?.eventos[0]);
  const linhas = [
    `Pedido ${p.pedido} · R$ ${p.total.toFixed(2)} · frete ${p.frete || "?"}`,
    `Itens: ${p.itens || "?"}`,
    `Pagamento: ${p.pagamento}${p.pagoEm ? ` em ${ddmm(dataLocal(p.pagoEm))}` : ""}`,
  ];
  if (!envio && p.pagoEm) linhas.push(`Ainda não postado · data limite de postagem (${ctx.prazoPostagemDiasUteis} dias úteis): ${ddmm(limitePostagem(p.pagoEm, ctx))} · hoje: ${ddmm(dataLocal(ctx.agora))}`);
  if (envio) {
    linhas.push(`Enviado em ${envio.criadoEm ? ddmm(dataLocal(envio.criadoEm)) : "?"} · rastreio: ${envio.codigo || "sem código"} · situação: ${envio.status}`);
    if (ult.descricao) linhas.push(`Última atualização${ult.quando ? ` (${ult.quando})` : ""}: ${ult.descricao}${ult.local ? ` — ${ult.local}` : ""}`);
    linhas.push(`Prazo de entrega: ${p.prazoEntrega ? `até ${ddmm(p.prazoEntrega)}` : "não disponível"}`);
  }
  return linhas.join("\n");
}

function encaminhar(regra: string, motivo: string, p: PedidoDetalhe, ctx: Contexto, extra = "", texto = FRASE_ENCAMINHAR): Decisao {
  return { acao: "encaminhar", regra, texto, motivo, nota: `${extra ? `${extra}\n` : ""}${dadosPedido(p, ctx)}` };
}
const responder = (regra: string, texto: string): Decisao => ({ acao: "responder", regra, texto, motivo: "", nota: "" });

// ---------- regras de pedido e rastreio ----------
export function decidirPedido(p: PedidoDetalhe, tipo: string, ctx: Contexto): Decisao | null {
  if (tipo === "outro" || p.cancelado || p.pagamento !== "PAID" || p.retirada) return null;
  const hoje = dataLocal(ctx.agora);

  if (tipo === "endereco") return encaminhar("endereco", "endereço incorreto/incompleto", p, ctx, "Cliente fala de endereço incorreto ou incompleto. Nenhuma alteração foi prometida.");
  if (tipo === "extravio") return encaminhar("extravio", "possível extravio", p, ctx, "Cliente relata extravio do pedido.");
  if (tipo === "avaria") {
    return encaminhar("avaria", "pedido chegou com dano", p, ctx,
      ctx.midiaRecente ? "Cliente relata dano no pedido. Foto/vídeo: já enviado pela cliente nesta conversa (ver mídia acima)." : "Cliente relata dano no pedido. Foto/vídeo: ainda não enviado (a IA pediu).",
      ctx.midiaRecente ? `Recebi sua foto/vídeo. ${FRASE_ENCAMINHAR}` : `Sinto muito por isso. Por favor, envie uma foto ou um vídeo mostrando o dano. ${FRASE_ENCAMINHAR}`);
  }

  const envio = p.envios[0];
  if (!envio) {
    if (!p.pagoEm) return null;
    const limite = limitePostagem(p.pagoEm, ctx);
    if (hoje > limite) return encaminhar("postagem_atrasada", "postagem fora do prazo", p, ctx, `Postagem ATRASADA: a data limite era ${ddmm(limite)} e o pedido ainda não foi postado. A IA não mencionou o atraso à cliente.`);
    if (tipo === "urgencia") return encaminhar("urgencia", "cliente com urgência (pedido ainda no prazo de postagem)", p, ctx, "Cliente informou urgência. Nenhuma antecipação foi prometida.");
    return responder("prazo_postagem", `Seu pedido ${p.pedido} está com o pagamento confirmado e em preparação. O prazo de postagem é de até ${ctx.prazoPostagemDiasUteis} dias úteis após a confirmação do pagamento, então a data limite para a postagem é ${ddmm(limite)} (${diaSemana(limite)}). Assim que for postado, o código de rastreio é enviado por WhatsApp e e-mail. Você tem alguma urgência para receber?`);
  }

  if (!envio.codigo) {
    if (envio.status === "DELIVERED" || !envio.criadoEm) return null;
    const horas = (ctx.agora.getTime() - new Date(envio.criadoEm).getTime()) / 3600000;
    if (horas > 24) return encaminhar("sem_codigo_24h", "enviado há mais de 24h sem código de rastreio", p, ctx, `Pedido marcado como enviado há ${Math.floor(horas)}h e ainda sem código de rastreio.`);
    return responder("enviado_sem_codigo", `Seu pedido ${p.pedido} já foi enviado. O código de rastreio pode demorar até 24h para ficar disponível e, assim que recebermos, ele será enviado por WhatsApp e e-mail.`);
  }

  const ult = partesEvento(envio.eventos[0]);
  const desc = semAcento(ult.descricao);
  const tentativas = envio.eventos.filter((e) => e.status === "ATTEMPTED_DELIVERY").length;
  const link = envio.link ? `\nAcompanhe: ${envio.link}` : "";
  const ident = `${p.pedido} (rastreio ${envio.codigo})`;

  if (RE_RETORNO.test(desc)) {
    const tent = tentativas === 0 ? "" : tentativas === 1 ? "consta 1 tentativa de entrega não concluída e " : `constam ${tentativas} tentativas de entrega não concluídas e `;
    return encaminhar("retorno", "objeto retornando à fábrica", p, ctx, `Rastreio indica retorno ao remetente${tentativas ? ` após ${tentativas} tentativa(s) de entrega` : ""}.`,
      `Consultei o rastreio do seu pedido ${ident}: ${tent}o objeto está retornando para a nossa fábrica. ${FRASE_ENCAMINHAR}`);
  }
  if (RE_ENDERECO.test(desc)) return encaminhar("endereco_rastreio", "rastreio indica problema de endereço", p, ctx, "Rastreio indica endereço incorreto/incompleto. Nenhuma alteração foi prometida.");
  if (RE_EXTRAVIO.test(desc) || envio.status === "FAILURE") return encaminhar("extravio_rastreio", "rastreio indica extravio/avaria ou falha na entrega", p, ctx, "Rastreio indica extravio, avaria ou falha na entrega.");

  if (envio.status === "DELIVERED" || envio.eventos[0]?.status === "DELIVERED") {
    if (tipo === "nao_recebido" || tipo === "atraso") return encaminhar("entregue_nao_recebido", "rastreio consta entregue e a cliente diz que não recebeu", p, ctx, "Cliente diz que não recebeu, mas o rastreio consta como entregue.");
    const quando = envio.entregueEm ? ddmm(dataLocal(envio.entregueEm)) : ult.quando;
    return responder("entregue", `Seu pedido ${ident} consta como entregue${quando ? ` em ${quando}` : ""} no rastreio dos Correios.${link}`);
  }
  if (envio.status === "READY_FOR_PICKUP" || RE_RETIRADA.test(desc)) {
    const prazo = ult.descricao.match(/at[eé] (?:o dia )?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|em at[eé] \d+ dias(?: [uú]teis| corridos)?/i)?.[0] ?? "";
    const falta = ult.local && prazo ? "" : ` Para ${ult.local ? "confirmar a unidade e o prazo de retirada" : "localizar o objeto"}, por favor entre em contato com os Correios informando o código de rastreio.`;
    return responder("retirada", `Seu pedido ${ident} está aguardando retirada${ult.local ? ` em ${ult.local}` : ""}${prazo ? `, ${prazo}` : ""}.${falta}${link}`);
  }
  if (envio.status === "ATTEMPTED_DELIVERY" || envio.eventos[0]?.status === "ATTEMPTED_DELIVERY") {
    return responder("tentativa", `O rastreio do seu pedido ${ident} registra uma tentativa de entrega não concluída${ult.quando ? ` em ${ult.quando}` : ""}: "${ult.descricao}"${ult.local ? ` (${ult.local})` : ""}. Por favor, acompanhe as próximas atualizações pelo rastreio${envio.link ? `: ${envio.link}` : "."}`);
  }

  // Em trânsito (inclui rastreio parado): informa dentro do prazo de entrega; depois do vencimento, encaminha.
  if (p.prazoEntrega && hoje > p.prazoEntrega) return encaminhar("entrega_atrasada", "prazo de entrega vencido", p, ctx, `Prazo de entrega venceu em ${ddmm(p.prazoEntrega)} e o pedido ainda não consta como entregue.`);
  if (!p.prazoEntrega && (tipo === "atraso" || tipo === "nao_recebido")) return encaminhar("prazo_indisponivel", "cliente reclama de demora e o prazo de entrega não está disponível", p, ctx, "Não foi possível confirmar o prazo de entrega deste pedido.");
  const enviadoEm = envio.criadoEm ? ` em ${ddmm(dataLocal(envio.criadoEm))}` : "";
  const atual = ult.descricao ? `\nÚltima atualização${ult.quando ? ` (${ult.quando})` : ""}: ${ult.descricao}${ult.local ? ` — ${ult.local}` : ""}.` : "";
  const prazo = p.prazoEntrega ? `\nPrazo de entrega previsto: até ${ddmm(p.prazoEntrega)}.` : "";
  return responder("em_transito", `Seu pedido ${p.pedido} foi enviado${enviadoEm}. Código de rastreio: ${envio.codigo}.${atual}${prazo}${link}`);
}

// ---------- regras de troca e devolução (Troque Fácil) ----------
// textoProcedimento: a resposta já aprovada na base de conhecimento (assunto "Troca"); sem ela, não responde sozinha.
export function decidirTroca(trocas: Troca[], tipo: string, ctx: Contexto, textoProcedimento: string): Decisao | null {
  const lista = trocas.map((r) => `Protocolo ${r.protocol || "?"} · pedido ${r.order_number || "?"} · ${r.status}${r.reversa_status ? ` · devolução: ${r.reversa_status}` : ""}`).join("\n") || "Nenhuma solicitação encontrada no Troque Fácil para este telefone.";
  if (tipo === "defeito") {
    return {
      acao: "encaminhar", regra: "defeito", motivo: "peça com defeito",
      texto: ctx.midiaRecente ? "Recebi sua foto/vídeo. Vou encaminhar seu atendimento para uma de nossas atendentes verificar." : "Sinto muito por isso. Por favor, envie uma foto ou um vídeo mostrando o defeito. Vou encaminhar seu atendimento para uma de nossas atendentes verificar.",
      nota: `Cliente relata defeito. Foto/vídeo: ${ctx.midiaRecente ? "já enviado pela cliente nesta conversa (ver mídia acima)" : "ainda não enviado (a IA pediu)"}. Nenhuma troca ou reembolso foi prometido.\n${lista}`,
    };
  }
  if (tipo === "erro") return { acao: "encaminhar", regra: "troca_erro", motivo: "erro ou exceção na troca/devolução", texto: FRASE_ENCAMINHAR_TROCA, nota: `Cliente relata erro, dificuldade ou pede exceção no Troque Fácil.\n${lista}` };
  if (tipo === "como_funciona") return textoProcedimento.trim() ? responder("troca_procedimento", textoProcedimento.trim()) : null;
  if (tipo !== "status") return null;

  const r = trocas.find((t) => !["rascunho", "cancelada"].includes(t.status));
  if (!r) return null;
  if (r.is_exception || r.reversa_status === "problema") {
    return { acao: "encaminhar", regra: "troca_excecao", motivo: r.reversa_status === "problema" ? "devolução com problema na entrega" : "troca marcada como exceção", texto: FRASE_ENCAMINHAR_TROCA, nota: `Cliente perguntou pela troca/devolução.\n${lista}` };
  }
  const prot = r.protocol ? ` (protocolo ${r.protocol})` : "";
  const chegou = r.status === "recebida" || (r.status === "aprovada" && r.reversa_status === "entregue");
  if (chegou) return responder("troca_recebida", `Sua devolução${prot} já chegou e está aguardando a conferência das peças pelo financeiro. Depois da conferência, seguimos com a troca/estorno no prazo normal.`);
  if (r.status !== "aprovada") return null; // aguardando análise e concluída (cupom/estorno): regras ainda não validadas
  if (r.reversa_status === "em_transito") return responder("troca_em_transito", `Sua devolução${prot} consta como postada e a caminho. Ainda não recebemos; quando chegar, conferimos as peças e depois seguimos com a troca/estorno.`);
  const codigo = /^AP\d{9}BR$/.test(String(r.posting_code || "")) ? ` Seu código de postagem nos Correios é ${r.posting_code}.` : "";
  return responder("troca_aprovada", `Sua solicitação${prot} está aprovada e ainda não recebemos a devolução.${codigo} Quando chegar, conferimos as peças e depois seguimos com a troca/estorno.`);
}

// ---------- classificação da fala da cliente (feita pela IA, só para escolher a regra) ----------
export function lerIntencao(bruto: string): Intencao | null {
  try {
    const j = JSON.parse(bruto.replace(/^```(?:json)?|```$/g, "").trim());
    const assunto = String(j?.assunto || "");
    if (assunto !== "pedido" && assunto !== "troca" && assunto !== "outro") return null;
    return { assunto, tipo: String(j?.tipo || "outro"), numero_pedido: String(j?.numero_pedido || "").replace(/\D/g, ""), reclamacao: j?.reclamacao === true, outros_assuntos: j?.outros_assuntos === true };
  } catch { return null; }
}

export function promptClassificar(conversa: string): string {
  return `Você classifica a ÚLTIMA fala da CLIENTE numa conversa de WhatsApp da loja Mania de Mulher (semijoias). Não responda à cliente. Devolva SOMENTE JSON:
{"assunto": "pedido" | "troca" | "outro", "tipo": "...", "numero_pedido": "só dígitos, ou vazio", "reclamacao": false, "outros_assuntos": false}

assunto "pedido" = fala de um pedido JÁ FEITO e pago (envio, rastreio, entrega). Tipos:
- "consulta": quer saber a situação do pedido, se já foi enviado, o código de rastreio, onde está, quando chega
- "urgencia": diz que tem urgência ou precisa receber até uma data/evento, ou responde SIM quando a loja perguntou se há urgência
- "atraso": reclama que está demorando, atrasado, rastreio parado ou sem atualização
- "endereco": endereço errado ou incompleto, ou quer mudar o endereço de entrega
- "nao_recebido": o rastreio diz entregue mas ela não recebeu
- "extravio": pedido extraviado, perdido ou roubado
- "avaria": o pacote ou a peça chegou danificada/quebrada pelo transporte
- "outro": qualquer outra coisa sobre pedido (cancelar, pagamento, nota fiscal, peça faltando, retirada na fábrica, responder que NÃO tem urgência, agradecer)

assunto "troca" = troca ou devolução. Tipos:
- "como_funciona": quer saber como trocar/devolver, prazo ou condições
- "status": quer saber o andamento de uma troca/devolução já aberta ou o código de postagem
- "defeito": peça com defeito (escureceu, descascou, quebrou, soltou pedra, alergia)
- "erro": não consegue usar o Troque Fácil, deu erro, ou pede exceção (fora do prazo, peça personalizada)
- "outro": reembolso, estorno, cupom ou vale-troca, prazo de análise, ou qualquer outra coisa sobre troca

assunto "outro" = compra nova, produtos, preços, dúvidas gerais, cumprimentos (use tipo "outro").
"reclamacao": true se a cliente está irritada, ofende, ou cita Procon, Reclame Aqui, advogado ou processo.
"outros_assuntos": true se a mesma fala também traz outro tema que precisa de resposta.
Na dúvida, use "outro".

CONVERSA (mais antiga para a mais recente):
${conversa}`;
}
