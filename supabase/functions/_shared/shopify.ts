// Acesso à Shopify (credenciais só no servidor), usado pelo painel e pelas sugestões da IA.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const VERSAO = "2025-01";

export async function lojaShopify(db: SupabaseClient) {
  // Token próprio do atendimento (segredo SHOPIFY_ADMIN_TOKEN) tem prioridade sobre o de store_settings.
  const dom = (Deno.env.get("SHOPIFY_STORE_DOMAIN") || "azmr41-w0.myshopify.com").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const handle = dom.replace(/\.myshopify\.com$/, "");
  const proprio = Deno.env.get("SHOPIFY_ADMIN_TOKEN");
  if (proprio) return { dominio: dom, token: proprio, handle };
  // App do Dev Dashboard (desde 2026 a Shopify não cria mais app personalizado com token fixo):
  // troca Client ID + Client secret por um token que vale 24h (client credentials) e guarda até vencer.
  const clientId = Deno.env.get("SHOPIFY_CLIENT_ID");
  const clientSecret = Deno.env.get("SHOPIFY_CLIENT_SECRET");
  if (clientId && clientSecret) {
    const { data: guardado } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", "shopify").maybeSingle();
    const g = guardado?.valor as { token?: string; expira_em?: string } | null;
    if (g?.token && g.expira_em && new Date(g.expira_em).getTime() - Date.now() > 10 * 60 * 1000) return { dominio: dom, token: g.token, handle };
    const res = await fetch(`https://${dom}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
    });
    const r = await res.json().catch(() => ({}));
    if (!res.ok || !r?.access_token) throw new Error(`Shopify recusou o Client ID/Secret (${res.status}): ${JSON.stringify(r).slice(0, 200)}`);
    await db.from("atendimento_integracoes_tokens").upsert({
      chave: "shopify", atualizado_em: new Date().toISOString(),
      valor: { token: r.access_token, expira_em: new Date(Date.now() + Number(r.expires_in || 86399) * 1000).toISOString() },
    });
    return { dominio: dom, token: String(r.access_token), handle };
  }
  const { data } = await db.from("store_settings").select("shopify_store_domain, shopify_admin_access_token")
    .not("shopify_admin_access_token", "is", null).not("shopify_store_domain", "is", null).limit(1).maybeSingle();
  if (!data) throw new Error("Shopify não configurada.");
  const dominio = String(data.shopify_store_domain).replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return { dominio, token: String(data.shopify_admin_access_token), handle: dominio.replace(/\.myshopify\.com$/, "") };
}

export async function gql(l: { dominio: string; token: string }, query: string, variables: Record<string, unknown>) {
  const res = await fetch(`https://${l.dominio}/admin/api/${VERSAO}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": l.token },
    body: JSON.stringify({ query, variables }),
  });
  const corpo = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Shopify ${res.status}: ${JSON.stringify(corpo).slice(0, 200)}`);
  return corpo as { data?: any; errors?: any };
}


export type ProdutoShopify = { nome: string; preco: number; estoque: number | null; imagem: string | null; imagemGrande: string | null; url: string };

export async function buscarProdutos(db: SupabaseClient, termo: string, limite = 12): Promise<ProdutoShopify[]> {
  const l = await lojaShopify(db);
  const t = termo.replace(/["\\]/g, " ").trim();
  const q = ["status:active", ...t.split(/\s+/).filter((w) => w.length > 1).map((w) => `title:*${w}*`)].join(" AND ");
  const r = await gql(l, `query($q: String!, $n: Int!) { products(first: $n, query: $q, sortKey: UPDATED_AT, reverse: true) {
    nodes { title handle onlineStoreUrl totalInventory featuredImage { url(transform: { maxWidth: 120 }) grande: url(transform: { maxWidth: 800 }) }
      priceRangeV2 { minVariantPrice { amount } } } } }`, { q, n: limite });
  if (r.errors?.length) throw new Error(`Shopify: ${JSON.stringify(r.errors).slice(0, 200)}`);
  const { data: sh } = await gql(l, `{ shop { primaryDomain { url } } }`, {});
  const base = sh?.shop?.primaryDomain?.url || `https://${l.dominio}`;
  return (r.data?.products?.nodes || []).map((p: any) => ({
    nome: p.title, preco: Number(p.priceRangeV2?.minVariantPrice?.amount || 0), estoque: p.totalInventory ?? null,
    imagem: p.featuredImage?.url || null, imagemGrande: p.featuredImage?.grande || null, url: p.onlineStoreUrl || `${base}/products/${p.handle}`,
  }));
}

// Variações do telefone: com e sem o nono dígito, com e sem +55
export function variacoesTelefone(fone: string) {
  const d = String(fone || "").replace(/\D/g, "");
  const local = d.startsWith("55") ? d.slice(2) : d;
  const set = new Set<string>([local]);
  if (local.length === 11 && local[2] === "9") set.add(local.slice(0, 2) + local.slice(3));
  if (local.length === 10) set.add(local.slice(0, 2) + "9" + local.slice(2));
  return [...set].flatMap((v) => [`+55${v}`, v]);
}

// Últimos pedidos da cliente na Shopify pelo telefone (para a IA responder status e rastreio)
const CAMPOS_PEDIDO = `name createdAt cancelledAt displayFinancialStatus displayFulfillmentStatus paymentGatewayNames
      transactions(first: 3) { gateway kind status formattedGateway }
      totalPriceSet { shopMoney { amount } }
      lineItems(first: 6) { nodes { title quantity } }
      fulfillments(first: 2) { displayStatus createdAt trackingInfo(first: 1) { number url company } }`;

function resumoPedido(o: any) {
  return {
    pedido: o.name, data: String(o.createdAt || "").slice(0, 10), cancelado: !!o.cancelledAt,
    pagamento: o.displayFinancialStatus, envio: o.displayFulfillmentStatus,
    forma_pagamento: [...new Set([...(o.paymentGatewayNames || []), ...(o.transactions || []).map((t: any) => t.formattedGateway || t.gateway)].filter(Boolean))].join(", ") || null,
    total: Number(o.totalPriceSet?.shopMoney?.amount || 0),
    itens: (o.lineItems?.nodes || []).map((i: any) => `${i.quantity}x ${i.title}`).join(", "),
    rastreio: (o.fulfillments || []).map((f: any) => ({ status: f.displayStatus, postado_em: String(f.createdAt || "").slice(0, 10),
      codigo: f.trackingInfo?.[0]?.number || null, link: f.trackingInfo?.[0]?.url || null })),
  };
}

// Pedidos pela busca da Shopify: número do pedido ("name:#1234") ou e-mail ("email:x@y")
export async function pedidosPorBusca(db: SupabaseClient, busca: string) {
  const l = await lojaShopify(db);
  const r = await gql(l, `query($q: String!) { orders(first: 3, query: $q, sortKey: CREATED_AT, reverse: true) { nodes { ${CAMPOS_PEDIDO} } } }`, { q: busca });
  return (r.data?.orders?.nodes || []).map(resumoPedido);
}

export async function pedidosPorTelefone(db: SupabaseClient, fone: string) {
  const l = await lojaShopify(db);
  const Q = `query($q: String!) { customers(first: 1, query: $q) { nodes { firstName numberOfOrders
    orders(first: 3, sortKey: CREATED_AT, reverse: true) { nodes { ${CAMPOS_PEDIDO} } } } } }`;
  for (const v of variacoesTelefone(fone)) {
    const r = await gql(l, Q, { q: `phone:${v}` });
    const c = r.data?.customers?.nodes?.[0];
    if (!c) continue;
    return (c.orders?.nodes || []).map(resumoPedido);
  }
  return [];
}

// Acha UM produto pelo nome/código para montar pedido (precisa de nome bem específico)
export async function acharVariante(db: SupabaseClient, termo: string) {
  const l = await lojaShopify(db);
  const t = termo.replace(/["\\]/g, " ").trim();
  if (!t) return [];
  const q = ["status:active", ...t.split(/\s+/).filter((w) => w.length > 1).map((w) => `title:*${w}*`)].join(" AND ");
  const r = await gql(l, `query($q: String!) { products(first: 3, query: $q) { nodes { title totalInventory
    variants(first: 5) { nodes { id title price inventoryQuantity availableForSale } } } } }`, { q });
  return (r.data?.products?.nodes || []).map((p: any) => ({
    produto: p.title, estoque: p.totalInventory,
    variantes: (p.variants?.nodes || []).filter((v: any) => v.availableForSale !== false).map((v: any) => ({ id: v.id, nome: v.title, preco: Number(v.price) })),
  }));
}

// Cria um pedido em rascunho na Shopify e devolve o link de pagamento (a cliente paga pelo link)
export async function criarRascunho(db: SupabaseClient, itens: { variantId: string; quantidade: number }[], cliente: { telefone?: string | null; nome?: string | null }) {
  const l = await lojaShopify(db);
  const r = await gql(l, `mutation($input: DraftOrderInput!) { draftOrderCreate(input: $input) {
    draftOrder { id name invoiceUrl totalPriceSet { shopMoney { amount } } } userErrors { field message } } }`, {
    input: {
      lineItems: itens.map((i) => ({ variantId: i.variantId, quantity: i.quantidade })),
      note: `Criado pela IA do atendimento para ${cliente.nome || "cliente"} (${cliente.telefone || ""}). Conferir antes de enviar.`,
      tags: ["atendimento-ia"],
    },
  });
  const erros = r.data?.draftOrderCreate?.userErrors || r.errors;
  if (erros?.length) throw new Error(`Shopify rascunho: ${JSON.stringify(erros).slice(0, 200)}`);
  const d = r.data?.draftOrderCreate?.draftOrder;
  return { nome: d?.name, link: d?.invoiceUrl, total: Number(d?.totalPriceSet?.shopMoney?.amount || 0) };
}

// Pedido com dados de pagamento, frete e eventos do rastreio (para as respostas automáticas aprovadas).
const CAMPOS_DETALHE = `name createdAt processedAt cancelledAt displayFinancialStatus
      transactions(first: 5) { kind status processedAt }
      totalPriceSet { shopMoney { amount } }
      shippingLine { title code }
      lineItems(first: 10) { nodes { title quantity } }
      fulfillments(first: 3) { status displayStatus createdAt deliveredAt trackingInfo(first: 1) { number url }
        events(first: 15, sortKey: HAPPENED_AT, reverse: true) { nodes { status happenedAt message } } }`;

// Nós brutos dos pedidos: por busca ("name:#1234", "email:x@y") ou, sem busca, pelo telefone da cliente.
export async function pedidosDetalhados(db: SupabaseClient, alvo: { busca?: string; telefone?: string }): Promise<any[]> {
  const l = await lojaShopify(db);
  if (alvo.busca) {
    const r = await gql(l, `query($q: String!) { orders(first: 3, query: $q, sortKey: CREATED_AT, reverse: true) { nodes { ${CAMPOS_DETALHE} } } }`, { q: alvo.busca });
    if (r.errors?.length) throw new Error(`Shopify: ${JSON.stringify(r.errors).slice(0, 200)}`);
    return r.data?.orders?.nodes || [];
  }
  const Q = `query($q: String!) { customers(first: 1, query: $q) { nodes { orders(first: 3, sortKey: CREATED_AT, reverse: true) { nodes { ${CAMPOS_DETALHE} } } } } }`;
  for (const v of variacoesTelefone(alvo.telefone || "")) {
    const r = await gql(l, Q, { q: `phone:${v}` });
    if (r.errors?.length) throw new Error(`Shopify: ${JSON.stringify(r.errors).slice(0, 200)}`);
    const c = r.data?.customers?.nodes?.[0];
    if (c) return c.orders?.nodes || [];
  }
  return [];
}
