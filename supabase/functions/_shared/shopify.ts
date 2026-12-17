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
