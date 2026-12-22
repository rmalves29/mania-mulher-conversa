// Consultas que a IA faz antes de sugerir resposta: pedidos na Shopify e trocas no Troque Fácil.
// Só leitura. Os dados entram no prompt da IA e nunca são enviados direto para a cliente.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { pedidosPorBusca, pedidosPorTelefone, variacoesTelefone } from "./shopify.ts";

export const TROQUE_FACIL_URL = "https://troquefacil.maniadmulher.com/";
const RASTREIO_TROCAS_URL = "https://troquefacil.maniadmulher.com/api/public/rastreio-trocas";

// Pede ao Troque Fácil para atualizar o rastreio dos Correios desta troca agora (máx. 6s).
export async function atualizarRastreio(protocolo: string) {
  try {
    await fetch(`${RASTREIO_TROCAS_URL}?protocolo=${encodeURIComponent(protocolo)}`, { method: "POST", signal: AbortSignal.timeout(6000) });
  } catch { /* segue com o último status salvo */ }
}

// Situação da caixa que a cliente devolveu, com a orientação para a IA.
function situacaoCaixa(r: any): string {
  if (["concluida", "cancelada", "rascunho"].includes(r.status)) return "";
  const entregue = r.status === "recebida" || r.reversa_status === "entregue";
  if (entregue) {
    const quando = r.reversa_entregue_em ? ` em ${new Date(r.reversa_entregue_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "";
    return ` · CAIXA DA DEVOLUÇÃO: ENTREGUE na loja${quando} → diga que a devolução já chegou e está aguardando a conferência das peças pelo financeiro; depois da conferência segue a troca/estorno no prazo normal`;
  }
  if (r.reversa_status === "problema") {
    return " · CAIXA DA DEVOLUÇÃO: PROBLEMA NA ENTREGA (rastreio dos Correios) → ENCAMINHAR para uma atendente com resumo: a cliente falou da troca e a devolução está com problema na entrega";
  }
  const transito = r.reversa_status === "em_transito" ? "EM TRÂNSITO (postada, a caminho da loja)" : "AINDA NÃO POSTADA ou sem rastreio";
  return ` · CAIXA DA DEVOLUÇÃO: ${transito} → diga que ainda não recebemos a devolução e estamos aguardando; quando chegar, conferimos as peças e depois seguimos com a troca/estorno`;
}

const STATUS_TROCA: Record<string, string> = {
  rascunho: "rascunho (a cliente começou e não terminou a solicitação)",
  aguardando_analise: "aguardando análise da equipe",
  aprovada: "aprovada (a cliente precisa postar/enviar as peças)",
  recebida: "peças recebidas na loja",
  concluida: "concluída",
  cancelada: "cancelada",
};

const falaDePedido = /(pedido|compra|comprei|paguei|pagamento|rastrei|chegou|chega|entreg|envia|envio|despach|post|correio|c[oó]digo|status|nota fiscal|demora|atras|sedex|pac\b)/i;
const falaDeTroca = /(troca|trocar|devolv|devolu|estorno|reembols|cupom de troca|vale|troque f[aá]cil|protocolo|defeito|quebr)/i;

export async function consultarCliente(db: SupabaseClient, telefone: string | null, textoCliente: string) {
  const partes: string[] = [];
  if (!telefone) return "";

  if (falaDeTroca.test(textoCliente)) {
    try {
      const fones = variacoesTelefone(telefone).map((v) => v.replace(/\D/g, "")).flatMap((v) => [v, `55${v}`]);
      const { data } = await db.from("return_requests")
        .select("protocol, order_number, status, created_at, deadline_at, coupon_code, refund_amount, posting_code, tracking_code, reversa_status, reversa_entregue_em, is_exception, completed_at, customer_phone")
        .order("created_at", { ascending: false }).limit(50)
        .or(fones.map((f) => `customer_phone.ilike.%${f.slice(-4)}`).join(","));
      const minhas = (data || []).filter((r: any) => fones.some((f) => String(r.customer_phone || "").replace(/\D/g, "").endsWith(f.slice(-8)))).slice(0, 3);
      if (minhas.length) {
        // Rastreio fresco da troca em andamento mais recente
        const aberta = minhas.find((r: any) => !["concluida", "cancelada", "rascunho", "recebida"].includes(r.status) && /^AP\d{9}BR$/.test(String(r.posting_code || "")));
        if (aberta?.protocol) {
          await atualizarRastreio(aberta.protocol);
          const { data: novo } = await db.from("return_requests").select("reversa_status, reversa_entregue_em").eq("protocol", aberta.protocol).maybeSingle();
          if (novo) Object.assign(aberta, novo);
        }
        // Forma de pagamento do pedido da troca (para a regra do estorno: Pix x cartão)
        try {
          const num = String(minhas[0].order_number || "").replace(/\D/g, "");
          if (num) {
            const [ped] = await pedidosPorBusca(db, `name:#${num}`);
            partes.push(`FORMA DE PAGAMENTO DO PEDIDO #${num} (da troca mais recente): ${ped?.forma_pagamento || "NÃO IDENTIFICADA"}`);
          } else partes.push("FORMA DE PAGAMENTO DO PEDIDO DA TROCA: NÃO IDENTIFICADA");
        } catch { partes.push("FORMA DE PAGAMENTO DO PEDIDO DA TROCA: NÃO IDENTIFICADA"); }
        partes.push("TROQUE FÁCIL (solicitações desta cliente, da mais nova para a mais antiga):\n" + minhas.map((r: any) =>
          `- Protocolo ${r.protocol || "?"} · pedido ${r.order_number || "?"} · status: ${STATUS_TROCA[r.status] || r.status} · aberta em ${String(r.created_at).slice(0, 10)}` +
          (r.deadline_at ? ` · prazo ${r.deadline_at}` : "") + (r.posting_code ? ` · código de postagem ${r.posting_code}` : "") +
          situacaoCaixa(r) + (r.coupon_code ? ` · cupom gerado ${r.coupon_code}` : "") +
          (r.refund_amount ? ` · reembolso R$ ${r.refund_amount}` : "") + (r.completed_at ? ` · concluída em ${String(r.completed_at).slice(0, 10)} (há ${Math.floor((Date.now() - new Date(r.completed_at).getTime()) / 86400000)} dias — estorno já realizado; Pix pode levar até 48h após a conclusão; cartão pode levar até 45 dias conforme o fechamento da fatura${(Date.now() - new Date(r.completed_at).getTime()) > 3 * 86400000 ? "; se a cliente diz que não recebeu, ENCAMINHAR" : ""})` : "")).join("\n"));
      } else {
        partes.push(`TROQUE FÁCIL: nenhuma solicitação encontrada com o telefone desta cliente. Para abrir a troca/devolução ela usa ${TROQUE_FACIL_URL}`);
      }
    } catch (e) { console.warn("[consulta] troque fácil", e instanceof Error ? e.message : e); }
  }

  // A cliente informou número do pedido, e-mail ou CPF na conversa: busca por eles também
  const numPedido = textoCliente.match(/(?:#|pedido\s*(?:n[ºo°.]*\s*)?)(\d{4,6})\b/i)?.[1];
  const email = textoCliente.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0];
  const cpf = textoCliente.replace(/[.\-]/g, "").match(/\b\d{11}\b/)?.[0];
  const temIdentificador = !!(numPedido || email || cpf);

  if (falaDePedido.test(textoCliente) || falaDeTroca.test(textoCliente) || temIdentificador) {
    try {
      let pedidos: any[] = [];
      if (numPedido) pedidos = await pedidosPorBusca(db, `name:#${numPedido}`);
      if (!pedidos.length && email) pedidos = await pedidosPorBusca(db, `email:${email}`);
      if (!pedidos.length && cpf) {
        // CPF não é pesquisável na Shopify: tenta achar o número do pedido pelas trocas já abertas com esse CPF
        const { data: rr } = await db.from("return_requests").select("order_number").eq("cpf", cpf).not("order_number", "is", null).order("created_at", { ascending: false }).limit(1);
        if (rr?.[0]?.order_number) pedidos = await pedidosPorBusca(db, `name:#${String(rr[0].order_number).replace(/\D/g, "")}`);
      }
      if (!pedidos.length) pedidos = await pedidosPorTelefone(db, telefone);
      if (pedidos.length) {
        partes.push("PEDIDOS NA SHOPIFY (últimos 3):\n" + pedidos.map((p: any) =>
          `- Pedido ${p.pedido} de ${p.data} · R$ ${p.total.toFixed(2)} · pagamento: ${p.pagamento}${p.forma_pagamento ? ` (forma: ${p.forma_pagamento})` : " (forma de pagamento não identificada)"} · envio: ${p.envio}${p.cancelado ? " · CANCELADO" : ""} · itens: ${p.itens}` +
          (p.rastreio.length ? " · " + p.rastreio.map((f: any) => `envio ${f.status} em ${f.postado_em}${f.codigo ? `, rastreio ${f.codigo}` : ""}${f.link ? ` (${f.link})` : ""}`).join("; ") : " · ainda sem rastreio")).join("\n"));
      } else {
        partes.push("PEDIDOS NA SHOPIFY: nenhum pedido encontrado com o telefone desta cliente (pode ter comprado com outro número, pela live/Cartzy ou pelo WhatsApp). Peça o E-MAIL usado na compra e o NOME COMPLETO da cliente (com o e-mail a busca na Shopify encontra o pedido; com CPF não encontra).");
      }
    } catch (e) { console.warn("[consulta] shopify", e instanceof Error ? e.message : e); }
  }
  return partes.join("\n\n");
}
