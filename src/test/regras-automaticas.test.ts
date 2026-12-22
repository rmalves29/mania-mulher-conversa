import { describe, expect, it } from "vitest";
import {
  decidirPedido, decidirTroca, detalharPedido, escolherPedido, FRASE_ENCAMINHAR, lerIntencao, somarDiasUteis,
  type Contexto, type PedidoDetalhe, type Troca,
} from "../../supabase/functions/_shared/regras-automaticas";

const ctx = (agora: string, extra: Partial<Contexto> = {}): Contexto => ({ agora: new Date(agora), feriados: [], prazoPostagemDiasUteis: 3, midiaRecente: false, ...extra });
const pedido = (extra: Partial<PedidoDetalhe> = {}): PedidoDetalhe => ({
  pedido: "#5001", criadoEm: "2026-12-14T13:00:00Z", pagoEm: "2026-12-14T13:00:00Z", pagamento: "PAID", cancelado: false, retirada: false,
  itens: "1x Kit Rainha", total: 199.9, frete: "Expresso", prazoEntrega: "2026-12-29", envios: [], ...extra,
});
const envio = (status: string, mensagem: string, extra: Record<string, unknown> = {}) => ({
  status, criadoEm: "2026-12-16T18:00:00Z", entregueEm: null, codigo: "AA123456789BR", link: "https://rastreio/AA123456789BR",
  eventos: [{ status, em: "2026-12-17T12:00:00Z", mensagem }], ...extra,
});
const SEG = "2026-12-14T13:00:00Z"; // segunda-feira

describe("data limite de postagem", () => {
  it("conta 3 dias úteis após o pagamento", () => {
    expect(somarDiasUteis("2026-12-14", 3, [])).toBe("2026-12-17"); // seg -> qui
    expect(somarDiasUteis("2026-12-18", 3, [])).toBe("2026-12-23"); // sex -> qua (pula fim de semana)
  });
  it("pula feriado nacional e feriado cadastrado", () => {
    expect(somarDiasUteis("2026-12-23", 3, [])).toBe("2026-12-29"); // Natal na sexta
    expect(somarDiasUteis("2026-12-14", 3, ["2026-12-16"])).toBe("2026-12-18");
    expect(somarDiasUteis("2026-04-01", 3, [])).toBe("2026-04-07"); // Sexta-feira Santa 03/04/2026
  });
});

describe("pedido ainda não postado", () => {
  it("dentro do prazo: informa a data limite e pergunta se há urgência", () => {
    const d = decidirPedido(pedido(), "consulta", ctx("2026-12-15T15:00:00Z"));
    expect(d?.acao).toBe("responder");
    expect(d?.texto).toContain("17/12 (quinta-feira)");
    expect(d?.texto).toContain("Você tem alguma urgência");
  });
  it("urgência: encaminha com nota, sem prometer antecipação", () => {
    const d = decidirPedido(pedido(), "urgencia", ctx("2026-12-15T15:00:00Z"));
    expect(d?.acao).toBe("encaminhar");
    expect(d?.texto).toBe(FRASE_ENCAMINHAR);
    expect(d?.nota).toContain("Nenhuma antecipação foi prometida");
    expect(d?.nota).toContain("#5001");
  });
  it("postagem atrasada: só a frase de encaminhamento, sem citar atraso; nota com dados", () => {
    const d = decidirPedido(pedido(), "consulta", ctx("2026-12-18T15:00:00Z"));
    expect(d?.acao).toBe("encaminhar");
    expect(d?.texto).toBe("Vou encaminhar seu atendimento para uma de nossas atendentes verificar seu pedido.");
    expect(d?.texto).not.toMatch(/atras/i);
    expect(d?.nota).toContain("ATRASADA");
    expect(d?.nota).toContain("17/12");
  });
  it("no dia limite ainda está dentro do prazo", () => {
    expect(decidirPedido(pedido(), "consulta", ctx("2026-12-17T22:00:00Z"))?.regra).toBe("prazo_postagem");
  });
});

describe("pedido enviado", () => {
  it("sem código até 24h: informa; acima de 24h: encaminha", () => {
    const p = pedido({ envios: [envio("FULFILLED", "", { codigo: null, link: null, eventos: [] })] });
    const ate = decidirPedido(p, "consulta", ctx("2026-12-17T10:00:00Z"));
    expect(ate?.acao).toBe("responder");
    expect(ate?.texto).toContain("até 24h");
    expect(ate?.texto).toContain("WhatsApp e e-mail");
    expect(decidirPedido(p, "consulta", ctx("2026-12-17T19:00:00Z"))?.acao).toBe("encaminhar");
  });
  it("em trânsito dentro do prazo informa código e status; após o vencimento encaminha", () => {
    const p = pedido({ envios: [envio("IN_TRANSIT", "BELO HORIZONTE - MG — Objeto em transferência - por favor aguarde")] });
    const d = decidirPedido(p, "atraso", ctx("2026-12-22T15:00:00Z"));
    expect(d?.acao).toBe("responder");
    expect(d?.texto).toContain("AA123456789BR");
    expect(d?.texto).toContain("Objeto em transferência");
    const v = decidirPedido(p, "consulta", ctx("2026-12-30T15:00:00Z"));
    expect(v?.acao).toBe("encaminhar");
    expect(v?.regra).toBe("entrega_atrasada");
    expect(v?.texto).toBe(FRASE_ENCAMINHAR);
  });
  it("tentativa sem sucesso: informa e orienta acompanhar", () => {
    const p = pedido({ envios: [envio("ATTEMPTED_DELIVERY", "SAO PAULO - SP — Objeto não entregue - carteiro não atendido")] });
    const d = decidirPedido(p, "consulta", ctx("2026-12-22T15:00:00Z"));
    expect(d?.acao).toBe("responder");
    expect(d?.texto).toContain("carteiro não atendido");
    expect(d?.texto).toContain("acompanhe");
  });
  it("retirada: informa o local e orienta contato com os Correios quando falta o prazo", () => {
    const p = pedido({ envios: [envio("OUT_FOR_DELIVERY", "CURITIBA - PR — Objeto aguardando retirada no endereço indicado")] });
    const d = decidirPedido(p, "consulta", ctx("2026-12-22T15:00:00Z"));
    expect(d?.regra).toBe("retirada");
    expect(d?.texto).toContain("CURITIBA - PR");
    expect(d?.texto).toContain("contato com os Correios");
    const semLocal = decidirPedido(pedido({ envios: [envio("READY_FOR_PICKUP", "Objeto aguardando retirada no endereço indicado")] }), "consulta", ctx("2026-12-22T15:00:00Z"));
    expect(semLocal?.texto).toContain("localizar o objeto");
  });
  it("endereço: encaminha sem prometer alteração (pela cliente ou pelo rastreio)", () => {
    const d = decidirPedido(pedido(), "endereco", ctx("2026-12-15T15:00:00Z"));
    expect(d?.acao).toBe("encaminhar");
    expect(d?.texto).toBe(FRASE_ENCAMINHAR);
    expect(d?.nota).toContain("Nenhuma alteração foi prometida");
    const r = decidirPedido(pedido({ envios: [envio("ATTEMPTED_DELIVERY", "RIO - RJ — Objeto não entregue - cliente desconhecido no local")] }), "consulta", ctx("2026-12-22T15:00:00Z"));
    expect(r?.regra).toBe("endereco_rastreio");
  });
  it("retorno: informa tentativas e retorno à fábrica, depois encaminha", () => {
    const e = envio("IN_TRANSIT", "RIO - RJ — Objeto em devolução ao remetente");
    e.eventos.push({ status: "ATTEMPTED_DELIVERY", em: "2026-12-16T12:00:00Z", mensagem: "RIO - RJ — Objeto não entregue - carteiro não atendido" });
    e.eventos.push({ status: "ATTEMPTED_DELIVERY", em: "2026-12-15T12:00:00Z", mensagem: "RIO - RJ — Objeto não entregue - carteiro não atendido" });
    const d = decidirPedido(pedido({ envios: [e] }), "consulta", ctx("2026-12-22T15:00:00Z"));
    expect(d?.acao).toBe("encaminhar");
    expect(d?.texto).toContain("constam 2 tentativas de entrega não concluídas");
    expect(d?.texto).toContain("retornando para a nossa fábrica");
    expect(d?.texto).toContain(FRASE_ENCAMINHAR);
  });
  it("entregue mas não recebido: encaminha; só consulta: informa a entrega", () => {
    const p = pedido({ envios: [envio("DELIVERED", "RIO - RJ — Objeto entregue ao destinatário", { entregueEm: "2026-12-20T15:00:00Z" })] });
    expect(decidirPedido(p, "nao_recebido", ctx("2026-12-22T15:00:00Z"))?.acao).toBe("encaminhar");
    const c = decidirPedido(p, "consulta", ctx("2026-12-22T15:00:00Z"));
    expect(c?.acao).toBe("responder");
    expect(c?.texto).toContain("entregue em 20/12");
  });
  it("extravio encaminha; avaria pede foto ou vídeo e registra na nota", () => {
    expect(decidirPedido(pedido(), "extravio", ctx(SEG))?.acao).toBe("encaminhar");
    const sem = decidirPedido(pedido(), "avaria", ctx(SEG));
    expect(sem?.acao).toBe("encaminhar");
    expect(sem?.texto).toContain("foto ou um vídeo");
    expect(sem?.nota).toContain("ainda não enviado");
    const com = decidirPedido(pedido(), "avaria", ctx(SEG, { midiaRecente: true }));
    expect(com?.nota).toContain("já enviado pela cliente");
  });
  it("fora das regras aprovadas não responde sozinha", () => {
    expect(decidirPedido(pedido({ pagamento: "PENDING" }), "consulta", ctx(SEG))).toBeNull();
    expect(decidirPedido(pedido({ cancelado: true }), "consulta", ctx(SEG))).toBeNull();
    expect(decidirPedido(pedido({ retirada: true }), "consulta", ctx(SEG))).toBeNull();
    expect(decidirPedido(pedido(), "outro", ctx(SEG))).toBeNull();
  });
});

describe("escolha do pedido", () => {
  it("usa o número informado e não decide com dois pedidos em aberto", () => {
    const a = pedido({ pedido: "#5001" }), b = pedido({ pedido: "#5002" });
    expect(escolherPedido([a, b], "5002")?.pedido).toBe("#5002");
    expect(escolherPedido([a, b], "")).toBeNull();
    expect(escolherPedido([a], "9999")).toBeNull();
  });
  it("lê prazo de entrega, pagamento e eventos da Shopify", () => {
    const p = detalharPedido({
      name: "#5003", createdAt: "2026-12-19T01:33:28Z", displayFinancialStatus: "PAID", shippingLine: { title: "Expresso", code: "03220~3~7~2026-12-29" },
      transactions: [{ kind: "SALE", status: "SUCCESS", processedAt: "2026-12-19T01:33:22Z" }],
      fulfillments: [{ status: "SUCCESS", displayStatus: "IN_TRANSIT", createdAt: "2026-12-21T21:32:15Z", trackingInfo: [{ number: "AA123456789BR", url: "u" }], events: { nodes: [{ status: "IN_TRANSIT", happenedAt: "2026-12-21T21:15:04Z", message: "BH — x" }] } }],
    });
    expect(p.prazoEntrega).toBe("2026-12-29");
    expect(p.pagoEm).toBe("2026-12-19T01:33:22Z");
    expect(p.envios[0]?.codigo).toBe("AA123456789BR");
  });
});

describe("trocas e devoluções", () => {
  const troca = (extra: Partial<Troca> = {}): Troca => ({ protocol: "TF-1", order_number: "5001", status: "aprovada", reversa_status: null, posting_code: "AP123456789BR", is_exception: false, created_at: "2026-12-10", ...extra });
  const c = ctx(SEG);
  it("como funciona: usa o texto aprovado do Troque Fácil, sem alterar", () => {
    expect(decidirTroca([], "como_funciona", c, "Texto aprovado do Troque Fácil")?.texto).toBe("Texto aprovado do Troque Fácil");
    expect(decidirTroca([], "como_funciona", c, "")).toBeNull();
  });
  it("status aprovada informa o código de postagem só quando é válido", () => {
    expect(decidirTroca([troca()], "status", c, "")?.texto).toContain("AP123456789BR");
    expect(decidirTroca([troca({ posting_code: "123" })], "status", c, "")?.texto).not.toContain("código de postagem");
  });
  it("exceção ou problema na devolução encaminha com nota", () => {
    const d = decidirTroca([troca({ reversa_status: "problema" })], "status", c, "");
    expect(d?.acao).toBe("encaminhar");
    expect(d?.nota).toContain("TF-1");
    expect(decidirTroca([troca({ is_exception: true })], "status", c, "")?.acao).toBe("encaminhar");
    expect(decidirTroca([], "erro", c, "")?.acao).toBe("encaminhar");
  });
  it("defeito: pede foto ou vídeo e encaminha sem prometer troca ou reembolso", () => {
    const d = decidirTroca([], "defeito", c, "");
    expect(d?.acao).toBe("encaminhar");
    expect(d?.texto).toContain("foto ou um vídeo");
    expect(d?.texto).not.toMatch(/troca|reembolso|estorno/i);
  });
  it("não mexe em análise, cupom e estorno (regras não validadas)", () => {
    expect(decidirTroca([troca({ status: "aguardando_analise" })], "status", c, "")).toBeNull();
    expect(decidirTroca([troca({ status: "concluida" })], "status", c, "")).toBeNull();
    expect(decidirTroca([troca()], "outro", c, "")).toBeNull();
  });
});

describe("classificação", () => {
  it("resposta inválida da IA não gera resposta automática", () => {
    expect(lerIntencao("não sei")).toBeNull();
    expect(lerIntencao('{"assunto":"qualquer"}')).toBeNull();
    expect(lerIntencao('{"assunto":"pedido","tipo":"consulta","numero_pedido":"#5001"}')?.numero_pedido).toBe("5001");
  });
});
