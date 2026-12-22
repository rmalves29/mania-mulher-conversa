// Resposta automática (sem grupo de aprovação) para as situações aprovadas de pedido/rastreio e troca.
// Aqui ficam só as consultas; as regras estão em regras-automaticas.ts. Nada é enviado nem gravado neste arquivo.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { pedidosDetalhados, variacoesTelefone } from "./shopify.ts";
import { atualizarRastreio } from "./consultas-cliente.ts";
import {
  decidirPedido, decidirTroca, detalharPedido, escolherPedido, lerIntencao, promptClassificar,
  type Contexto, type Decisao, type Intencao, type PedidoDetalhe, type Troca,
} from "./regras-automaticas.ts";

type Msg = { direcao: string; tipo?: string | null; texto?: string | null; enviada_em?: string | null };
export type Avaliacao = { decisao: Decisao | null; porque: string; intencao: Intencao | null; pedido: PedidoDetalhe | null };

const RE_TEMA = /(pedido|compra|comprei|paguei|pagamento|rastre|chegou|chega|chegar|entreg|envia|envio|enviad|despach|post|correio|c[oó]digo|status|demora|atras|sedex|pac\b|recebi|extravi|endere[cç]o|troca|trocar|devolv|devolu|troque f[aá]cil|protocolo|defeito|quebr|danific|amassad|escurec|descasc|urg[eê]n)/i;

async function trocasDaCliente(db: SupabaseClient, telefone: string): Promise<Troca[]> {
  const fones = variacoesTelefone(telefone).map((v) => v.replace(/\D/g, "")).flatMap((v) => [v, `55${v}`]);
  const { data, error } = await db.from("return_requests")
    .select("protocol, order_number, status, created_at, posting_code, reversa_status, is_exception, customer_phone")
    .order("created_at", { ascending: false }).limit(50)
    .or(fones.map((f) => `customer_phone.ilike.%${f.slice(-4)}`).join(","));
  if (error) throw error;
  const minhas = (data || []).filter((r: any) => fones.some((f) => String(r.customer_phone || "").replace(/\D/g, "").endsWith(f.slice(-8)))).slice(0, 3) as any[];
  const aberta = minhas.find((r) => r.status === "aprovada" && /^AP\d{9}BR$/.test(String(r.posting_code || "")));
  if (aberta?.protocol) {
    await atualizarRastreio(aberta.protocol);
    const { data: novo } = await db.from("return_requests").select("reversa_status").eq("protocol", aberta.protocol).maybeSingle();
    if (novo) aberta.reversa_status = novo.reversa_status;
  }
  return minhas;
}

export async function avaliarAutomatico(db: SupabaseClient, entrada: {
  telefone: string | null; hist: Msg[]; classificar: (prompt: string) => Promise<string>; agora?: Date; numeroPedido?: string;
}): Promise<Avaliacao> {
  const nada = (porque: string, intencao: Intencao | null = null, pedido: PedidoDetalhe | null = null): Avaliacao => ({ decisao: null, porque, intencao, pedido });
  const agora = entrada.agora || new Date();
  const hist = entrada.hist;
  if (!entrada.telefone) return nada("cliente sem telefone");

  // Falas da cliente desde a última mensagem da loja
  let inicio = hist.length;
  while (inicio > 0 && hist[inicio - 1]?.direcao === "cliente") inicio--;
  const novas = hist.slice(inicio);
  if (!novas.length) return nada("a última mensagem não é da cliente");
  const ultimaLoja = hist[inicio - 1];
  // Atendente conversando agora: a IA não entra no meio
  const humana = [...hist].reverse().find((m) => m.direcao === "atendente");
  if (humana?.enviada_em && agora.getTime() - new Date(humana.enviada_em).getTime() < 30 * 60_000) return nada("atendente respondeu há menos de 30 min");

  const textoNovo = novas.map((m) => m.texto || "").join(" ");
  const perguntouUrgencia = /alguma urg[eê]ncia/i.test(String(ultimaLoja?.texto || ""));
  const pediuMidia = /foto ou um v[ií]deo/i.test(String(ultimaLoja?.texto || ""));
  const midiaRecente = novas.some((m) => m.tipo === "imagem" || m.tipo === "video");
  if (!RE_TEMA.test(textoNovo) && !perguntouUrgencia && !(pediuMidia && midiaRecente) && !/\b\d{4,6}\b|@/.test(textoNovo)) return nada("fala fora dos temas automáticos");

  const conversa = hist.slice(-14).map((m) => `${m.direcao === "cliente" ? "CLIENTE" : "LOJA"}: ${String(m.texto || "").replace(/https?:\/\/\S+/g, "[link]") || `[${m.tipo || "mídia"}]`}`).join("\n");
  const intencao = lerIntencao(await entrada.classificar(promptClassificar(conversa)));
  if (!intencao) return nada("classificação inválida");
  if (intencao.assunto === "outro" || intencao.tipo === "outro") return nada("assunto fora das regras aprovadas", intencao);
  if (intencao.reclamacao) return nada("reclamação: segue para a equipe pelo fluxo normal", intencao);
  if (intencao.outros_assuntos) return nada("a fala traz outro assunto junto", intencao);

  const [{ data: fer }, { data: cfgPrazo }] = await Promise.all([
    db.from("atendimento_feriados").select("data"),
    db.from("atendimento_config").select("valor").eq("chave", "prazo_envio_dias_uteis").maybeSingle(),
  ]);
  const ctx: Contexto = {
    agora, midiaRecente, feriados: (fer || []).map((f: any) => String(f.data).slice(0, 10)),
    prazoPostagemDiasUteis: Math.max(1, Number(cfgPrazo?.valor) || 3),
  };

  if (intencao.assunto === "troca") {
    const trocas = await trocasDaCliente(db, entrada.telefone);
    const { data: base } = await db.from("atendimento_conhecimento").select("resposta").eq("assunto", "Troca").neq("status", "rejeitada").limit(1).maybeSingle();
    const decisao = decidirTroca(trocas, intencao.tipo, ctx, String(base?.resposta || ""));
    return { decisao, porque: decisao ? "" : "situação de troca sem regra automática aprovada", intencao, pedido: null };
  }

  // Pedido: pelo número informado, pelo e-mail ou pelo telefone
  const textoCliente = hist.slice(-8).filter((m) => m.direcao === "cliente").map((m) => m.texto || "").join(" ");
  const numero = (entrada.numeroPedido || intencao.numero_pedido || textoCliente.match(/(?:#|pedido\s*(?:n[ºo°.]*\s*)?)(\d{4,6})\b/i)?.[1] || "").replace(/\D/g, "");
  const email = textoCliente.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0];
  let nos: any[] = [];
  if (numero) nos = await pedidosDetalhados(db, { busca: `name:#${numero}` });
  if (!nos.length && !numero && email) nos = await pedidosDetalhados(db, { busca: `email:${email}` });
  if (!nos.length && !numero) nos = await pedidosDetalhados(db, { telefone: entrada.telefone });
  const pedido = escolherPedido(nos.map(detalharPedido), numero);
  if (!pedido) return nada(nos.length ? "mais de um pedido em aberto ou número não confere" : "pedido não localizado", intencao);
  const decisao = decidirPedido(pedido, intencao.tipo, ctx);
  return { decisao, porque: decisao ? "" : "situação do pedido sem regra automática aprovada", intencao, pedido };
}
