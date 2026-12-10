// Dados da Shopify para o painel da cliente: pedidos, total gasto e carrinho aberto.
// Usa a credencial da loja que já está em store_settings (lida só aqui no servidor).
// Ações: status, cliente {contato_id}, produtos {busca} e nota {order_id, nota}.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const VERSAO = "2025-01";

async function loja() {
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

async function gql(l: { dominio: string; token: string }, query: string, variables: Record<string, unknown>) {
  const res = await fetch(`https://${l.dominio}/admin/api/${VERSAO}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": l.token },
    body: JSON.stringify({ query, variables }),
  });
  const corpo = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Shopify ${res.status}: ${JSON.stringify(corpo).slice(0, 200)}`);
  return corpo as { data?: any; errors?: any };
}

// Variações do telefone: com e sem o nono dígito, com e sem +55
function variacoes(fone: string) {
  const d = fone.replace(/\D/g, "");
  const local = d.startsWith("55") ? d.slice(2) : d;
  const set = new Set<string>([local]);
  if (local.length === 11 && local[2] === "9") set.add(local.slice(0, 2) + local.slice(3));
  if (local.length === 10) set.add(local.slice(0, 2) + "9" + local.slice(2));
  return [...set].flatMap((v) => [`+55${v}`, v]);
}

const CLIENTE = `query($q: String!) {
  customers(first: 1, query: $q) {
    nodes {
      id legacyResourceId numberOfOrders amountSpent { amount }
      orders(first: 2, sortKey: CREATED_AT, reverse: true) {
        nodes {
          legacyResourceId name createdAt note cancelledAt displayFinancialStatus displayFulfillmentStatus
          totalPriceSet { shopMoney { amount } }
          fulfillments(first: 1) { displayStatus }
        }
      }
    }
  }
}`;

const CARRINHO = `query($q: String!) {
  abandonedCheckouts(first: 1, query: $q, sortKey: CREATED_AT, reverse: true) {
    nodes { abandonedCheckoutUrl updatedAt completedAt
      totalPriceSet { shopMoney { amount } }
      lineItems(first: 10) { nodes { title variantTitle quantity originalUnitPriceSet { shopMoney { amount } } } } }
  }
}`;

function status(o: any): string {
  if (o.cancelledAt) return "C";
  const fin = String(o.displayFinancialStatus || "");
  if (["PENDING", "AUTHORIZED", "EXPIRED", "VOIDED"].includes(fin)) return "NP";
  const entrega = String(o.fulfillments?.[0]?.displayStatus || "");
  if (entrega === "DELIVERED") return "EN";
  if (o.displayFulfillmentStatus === "FULFILLED" || entrega) return "E";
  return "P";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(jwt);
    if (!u?.user) return json({ error: "Faça login novamente." }, 401);
    const { data: eu } = await db.from("atendimento_atendentes").select("id, ativo").eq("auth_user_id", u.user.id).maybeSingle();
    if (!eu?.ativo) return json({ error: "Usuário sem acesso ao atendimento." }, 403);

    const body = await req.json().catch(() => ({}));
    const l = await loja();

    if (body.acao === "status") {
      const r = await gql(l, `{ shop { name primaryDomain { url } } }`, {});
      if (r.errors?.length) throw new Error(`Shopify: ${JSON.stringify(r.errors).slice(0, 200)}`);
      return json({ conectado: true, loja: r.data?.shop?.name, dominio: r.data?.shop?.primaryDomain?.url || `https://${l.dominio}` });
    }

    if (body.acao === "produtos") {
      const termo = String(body.busca || "").replace(/["\\]/g, " ").trim();
      const q = ["status:active", termo ? `title:*${termo}*` : ""].filter(Boolean).join(" AND ");
      const r = await gql(l, `query($q: String!) { products(first: 12, query: $q, sortKey: UPDATED_AT, reverse: true) {
        nodes { title handle onlineStoreUrl totalInventory featuredImage { url(transform: { maxWidth: 120 }) }
          priceRangeV2 { minVariantPrice { amount } } } } }`, { q });
      if (r.errors?.length) throw new Error(`Shopify: ${JSON.stringify(r.errors).slice(0, 200)}`);
      const { data: sh } = await gql(l, `{ shop { primaryDomain { url } } }`, {});
      const base = sh?.shop?.primaryDomain?.url || `https://${l.dominio}`;
      return json({ produtos: (r.data?.products?.nodes || []).map((p: any) => ({
        nome: p.title, preco: Number(p.priceRangeV2?.minVariantPrice?.amount || 0), estoque: p.totalInventory ?? null,
        imagem: p.featuredImage?.url || null, url: p.onlineStoreUrl || `${base}/products/${p.handle}`,
      })) });
    }

    if (body.acao === "cliente") {
      const { data: contato } = await db.from("atendimento_contatos").select("id, telefone, shopify_customer_id").eq("id", String(body.contato_id)).maybeSingle();
      if (!contato) return json({ cliente: null });
      let cli: any = null;
      if (contato.shopify_customer_id) {
        const r = await gql(l, CLIENTE, { q: `id:${contato.shopify_customer_id}` });
        cli = r.data?.customers?.nodes?.[0] ?? null;
      }
      if (!cli && contato.telefone) {
        for (const v of variacoes(contato.telefone)) {
          const r = await gql(l, CLIENTE, { q: `phone:${v}` });
          cli = r.data?.customers?.nodes?.[0] ?? null;
          if (cli) break;
        }
      }
      if (!cli) return json({ cliente: null });
      if (!contato.shopify_customer_id) await db.from("atendimento_contatos").update({ shopify_customer_id: String(cli.legacyResourceId) }).eq("id", contato.id);

      let carrinho = null;
      try {
        const r = await gql(l, CARRINHO, { q: `customer_id:${cli.legacyResourceId}` });
        const c = r.data?.abandonedCheckouts?.nodes?.[0];
        if (c && !c.completedAt) {
          carrinho = {
            itens: (c.lineItems?.nodes || []).map((i: any) => ({
              nome: [i.title, i.variantTitle].filter(Boolean).join(" "), qtd: i.quantity, preco: Number(i.originalUnitPriceSet?.shopMoney?.amount || 0),
            })),
            total: Number(c.totalPriceSet?.shopMoney?.amount || 0), atualizado_em: c.updatedAt, link: c.abandonedCheckoutUrl,
          };
        }
      } catch { /* sem permissão de carrinhos: segue sem */ }

      return json({
        cliente: {
          pedidos_total: Number(cli.numberOfOrders || 0),
          total_gasto: Number(cli.amountSpent?.amount || 0),
          admin_cliente_url: `https://admin.shopify.com/store/${l.handle}/customers/${cli.legacyResourceId}`,
          ultimos: (cli.orders?.nodes || []).map((o: any) => ({
            id: String(o.legacyResourceId), numero: o.name, data: o.createdAt,
            valor: Number(o.totalPriceSet?.shopMoney?.amount || 0), status: status(o), nota: o.note || null,
            admin_url: `https://admin.shopify.com/store/${l.handle}/orders/${o.legacyResourceId}`,
          })),
          carrinho,
        },
      });
    }

    if (body.acao === "nota") {
      const id = String(body.order_id || "").replace(/\D/g, "");
      const nota = String(body.nota || "").trim();
      if (!id || !nota) return json({ error: "Informe o pedido e a nota." }, 400);
      const atual = await gql(l, `query($id: ID!) { order(id: $id) { note } }`, { id: `gid://shopify/Order/${id}` });
      const anterior = atual.data?.order?.note ? `${atual.data.order.note}\n` : "";
      const r = await gql(l, `mutation($input: OrderInput!) { orderUpdate(input: $input) { order { note } userErrors { message } } }`,
        { input: { id: `gid://shopify/Order/${id}`, note: `${anterior}${nota}` } });
      const erro = r.errors?.[0]?.message || r.data?.orderUpdate?.userErrors?.[0]?.message;
      if (erro) return json({ error: erro }, 400);
      return json({ ok: true, nota: r.data?.orderUpdate?.order?.note });
    }

    return json({ error: "Ação desconhecida." }, 400);
  } catch (e) {
    console.error("[atendimento-shopify]", e instanceof Error ? e.message : e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
