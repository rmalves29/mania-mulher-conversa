// Respostas automáticas das perguntas simples (sem IA, só regras de texto).
// Só responde quando a cliente perguntou de UM desses assuntos e de mais nada; o texto enviado é o da base,
// exatamente como o Rafael aprovou (assunto com status "aprovada"). Senão, segue o fluxo normal de sugestão.

export type Faq = { assunto: string; base: string; encaminhar?: { motivo: string; nota: string } };

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const TEMAS: { assunto: string; base: string; re: RegExp }[] = [
  { assunto: "atacado", base: "Atacado", re: /\batacad|\brevend|\brevenda/ },
  { assunto: "cashback", base: "Cashback", re: /cash ?back/ },
  { assunto: "sabado", base: "Funciona no sábado?", re: /\bsabado|fim de semana|final de semana|\bdomingo/ },
  { assunto: "horario", base: "Horário de atendimento", re: /\bhorario|que horas (voces )?(abre|fecha|atende|funciona)|ate que horas|abre que horas|fecha que horas/ },
  { assunto: "showroom", base: "Showroom e retirada", re: /showroom|loja fisica|onde (voces )?(fica|ficam)|qual (o |e o )?endereco (da loja|de voces|do showroom|da fabrica)|endereco da loja|endereco de voces/ },
  { assunto: "alergia", base: "Alergia e níquel", re: /alergi|\bniquel|\bcoceira|da cocei|da irrita|\bescurec/ },
  { assunto: "pagamento", base: "Formas de pagamento", re: /formas? de pagamento|aceit\w* (pix|cart|boleto|debito)|parcel\w*|como (eu )?(pago|faco o pagamento|faco pra pagar)|tem boleto|vezes sem juros/ },
];

// Sinais de que a mensagem fala de outra coisa (pedido, troca, produto...): aí não responde sozinha
const OUTRO = /pedido|#\s?\d|\b\d{4,}\b|troca|trocar|devolv|devolu|rastrei|chegou|chega|entreg|envi|postad|defeito|quebr|foto|esse|essa|este|esta|quanto (custa|fica|e)|valor|preco|tem (o|a|esse|essa)|cor\b|tamanho|kit|conjunto|colar|brinco|pulseira|anel|reclama|problema|errad/;

export function faqAutomatica(textoCliente: string): Faq | null {
  const t = semAcento(textoCliente).replace(/\s+/g, " ").trim();
  if (!t || t.length > 220) return null;
  const achados = TEMAS.filter((x) => x.re.test(t));
  if (achados.length !== 1) return null;
  const tema = achados[0]!;
  // "Pagamento" e "atacado" podem vir com palavras de produto; o resto não
  const outro = tema.assunto === "atacado" ? /pedido|#\s?\d|troca|devolu|rastrei|reclama|problema/.test(t) : OUTRO.test(t);
  if (outro) return null;
  // Retirada no sábado: responde que não abrimos e passa para a atendente ver se dá para retirar no mesmo dia
  if (tema.assunto === "sabado" && /retir|buscar|pegar|busco|pego/.test(t)) {
    return { assunto: tema.assunto, base: tema.base, encaminhar: { motivo: "cliente quer retirar no fim de semana", nota: `A cliente perguntou de retirada no fim de semana: "${textoCliente.slice(0, 300)}". A IA respondeu que não abrimos aos sábados; verificar se dá para ela retirar em um dia útil.` } };
  }
  return { assunto: tema.assunto, base: tema.base };
}
