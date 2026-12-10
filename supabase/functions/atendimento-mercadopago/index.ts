// Mercado Pago do atendimento: conexão em um clique (OAuth), links de pagamento e aviso de pagamento.
// Ações (POST, com login): status, auth_url (admin), criar_link {conversa_id, valor, descricao}, conferir {pagamento_id}.
// GET /callback: volta do Mercado Pago após autorizar. POST ?acao=webhook: aviso de pagamento.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CLIENT_ID = Deno.env.get("MP_CLIENT_ID") || "";
const CLIENT_SECRET = Deno.env.get("MP_CLIENT_SECRET") || Deno.env.get("MP_CLIENT_SECRET:") || "";
const APP_URL = Deno.env.get("ATENDIMENTO_APP_URL") || "https://mania-mulher-conversa.lovable.app";
const FUNCAO = `${SUPABASE_URL}/functions/v1/atendimento-mercadopago`;
const REDIRECT = `${FUNCAO}/callback`;
// Se a conta do Mercado Pago for a mesma dona do aplicativo, basta o Access Token de produção dela.
const ACCESS_TOKEN_FIXO = Deno.env.get("MP_ACCESS_TOKEN") || "";

async function segredo(chave: string) {
  const { data } = await db.from("atendimento_integracoes_tokens").select("valor").eq("chave", chave).maybeSingle();
  return (data?.valor ?? null) as any;
}
async function guardar(chave: string, valor: unknown) {
  await db.from("atendimento_integracoes_tokens").upsert({ chave, valor, atualizado_em: new Date().toISOString() });
}

async function trocarToken(params: Record<string, string>) {
  const res = await fetch("https://api.mercadopago.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.access_token) throw new Error(`Mercado Pago recusou a conexão: ${JSON.stringify(d).slice(0, 200)}`);
  const conta = { access_token: d.access_token, refresh_token: d.refresh_token, user_id: d.user_id, expira_em: Date.now() + (Number(d.expires_in || 0) * 1000) };
  await guardar("mercadopago", conta);
  return conta;
}

async function tokenMp() {
  if (ACCESS_TOKEN_FIXO) return ACCESS_TOKEN_FIXO;
  let conta = await segredo("mercadopago");
  if (!conta?.access_token) throw new Error("Mercado Pago não conectado. Conecte no Admin.");
  if (conta.expira_em && conta.expira_em - Date.now() < 3 * 24 * 3600 * 1000 && conta.refresh_token) {
    conta = await trocarToken({ grant_type: "refresh_token", refresh_token: conta.refresh_token });
  }
  return conta.access_token as string;
}

async function mp(path: string, init: { method?: string; body?: unknown } = {}) {
  const token = await tokenMp();
  const res = await fetch(`https://api.mercadopago.com${path}`, {
    method: init.method || "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Mercado Pago ${res.status}: ${JSON.stringify(d).slice(0, 200)}`);
  return d;
}

// Marca o pagamento como pago, registra a venda no atendimento e para os lembretes.
async function confirmarPago(pagamentoId: string, valorPago: number | null) {
  const { data: pg } = await db.from("atendimento_pagamentos").select("*").eq("id", pagamentoId).maybeSingle();
  if (!pg || pg.status === "pago") return pg;
  const agora = new Date().toISOString();
  await db.from("atendimento_pagamentos").update({ status: "pago", pago_em: agora }).eq("id", pg.id);
  const { data: at } = await db.from("atendimento_atendimentos").select("id, valor_venda").eq("conversa_id", pg.conversa_id)
    .is("finalizado_em", null).order("iniciado_em", { ascending: false }).limit(1).maybeSingle();
  if (at) {
    await db.from("atendimento_atendimentos").update({ comprou: true, valor_venda: Number(at.valor_venda || 0) + Number(valorPago ?? pg.valor ?? 0) }).eq("id", at.id);
    const { data: tag } = await db.from("atendimento_marcacoes").select("id").ilike("nome", "Comprou").maybeSingle();
    if (tag) await db.from("atendimento_marcacoes_atendimento").upsert({ atendimento_id: at.id, marcacao_id: tag.id });
    const { data: aguard } = await db.from("atendimento_marcacoes").select("id").ilike("nome", "Aguardando pagamento").maybeSingle();
    if (aguard) await db.from("atendimento_marcacoes_atendimento").delete().eq("atendimento_id", at.id).eq("marcacao_id", aguard.id);
  }
  await db.from("atendimento_fluxo_agendamentos").update({ status: "cancelado", cancelado_motivo: "pagamento confirmado" })
    .eq("conversa_id", pg.conversa_id).eq("status", "agendado");
  return { ...pg, status: "pago" };
}

async function verificarPagamentoMp(paymentId: string) {
  const p = await mp(`/v1/payments/${paymentId}`);
  const ref = String(p.external_reference || "");
  if (!ref) return null;
  if (p.status === "approved") {
    await db.from("atendimento_pagamentos").update({ mp_payment_id: String(p.id) }).eq("id", ref);
    return await confirmarPago(ref, Number(p.transaction_amount || 0));
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  let acaoUrl = url.pathname.endsWith("/callback") ? "callback" : url.searchParams.get("acao");
  // Aviso do Mercado Pago que chega por outro endereço cadastrado no painel deles (ex.: "?acao=callback.&type=...&data.id=...")
  const temAviso = url.searchParams.has("data.id") || url.searchParams.has("type") || url.searchParams.has("topic");
  if (temAviso && !url.searchParams.has("code")) acaoUrl = "webhook";
  try {
    // Volta do Mercado Pago depois de autorizar
    if (acaoUrl === "callback") {
      const code = url.searchParams.get("code") || "";
      const state = url.searchParams.get("state") || "";
      const esperado = await segredo("mercadopago_state");
      if (!code || !esperado || esperado.state !== state || Date.now() - esperado.criado > 15 * 60 * 1000) {
        return Response.redirect(`${APP_URL}/admin?mp=erro`, 302);
      }
      await trocarToken({ grant_type: "authorization_code", code, redirect_uri: REDIRECT });
      await db.from("atendimento_integracoes_tokens").delete().eq("chave", "mercadopago_state");
      return Response.redirect(`${APP_URL}/admin?mp=conectado`, 302);
    }

    // Aviso de pagamento do Mercado Pago (sem login; confirmamos sempre na API deles)
    if (acaoUrl === "webhook") {
      const corpo = await req.json().catch(() => ({}));
      const tipo = corpo?.type || corpo?.topic || url.searchParams.get("type") || url.searchParams.get("topic");
      const id = corpo?.data?.id || url.searchParams.get("data.id") || url.searchParams.get("id");
      try {
        if (String(tipo || "").startsWith("payment") && id) await verificarPagamentoMp(String(id));
        else if (String(tipo || "").includes("merchant_order") && id) {
          // Pedido do Mercado Pago: confere cada pagamento dele
          const mo = await mp(`/merchant_orders/${id}`);
          for (const pg of mo?.payments || []) if (pg?.id) await verificarPagamentoMp(String(pg.id));
        }
      } catch (e) {
        // Pagamento que não é deste sistema (ex.: outro app na mesma conta): só registra, sem erro para o Mercado Pago
        console.warn("[mercadopago] aviso", tipo, id, e instanceof Error ? e.message : e);
      }
      return json({ ok: true });
    }

    // Demais ações exigem login da equipe
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(jwt);
    if (!u?.user) return json({ error: "Faça login novamente." }, 401);
    const { data: eu } = await db.from("atendimento_atendentes").select("id, papel, ativo").eq("auth_user_id", u.user.id).maybeSingle();
    if (!eu?.ativo) return json({ error: "Usuário sem acesso ao atendimento." }, 403);
    const body = await req.json().catch(() => ({}));

    if (body.acao === "status") {
      const conta = await segredo("mercadopago");
      return json({ conectado: !!ACCESS_TOKEN_FIXO || !!conta?.access_token, user_id: conta?.user_id ?? null });
    }

    if (body.acao === "auth_url") {
      if (eu.papel !== "admin") return json({ error: "Só o administrador conecta o Mercado Pago." }, 403);
      if (!CLIENT_ID || !CLIENT_SECRET) return json({ error: "Faltam os segredos MP_CLIENT_ID e MP_CLIENT_SECRET no Supabase." }, 500);
      const state = crypto.randomUUID();
      await guardar("mercadopago_state", { state, criado: Date.now() });
      const link = `https://auth.mercadopago.com.br/authorization?client_id=${encodeURIComponent(CLIENT_ID)}&response_type=code&platform_id=mp&state=${state}&redirect_uri=${encodeURIComponent(REDIRECT)}`;
      return json({ url: link });
    }

    if (body.acao === "criar_link") {
      const valor = Math.round(Number(body.valor) * 100) / 100;
      if (!(valor > 0)) return json({ error: "Informe um valor maior que zero." }, 400);
      const descricao = String(body.descricao || "Pedido Mania de Mulher").slice(0, 120);
      const { data: conv } = await db.from("atendimento_conversas").select("id, atendente_id").eq("id", String(body.conversa_id)).maybeSingle();
      if (!conv) return json({ error: "Conversa não encontrada." }, 404);
      if (eu.papel !== "admin" && conv.atendente_id && conv.atendente_id !== eu.id) return json({ error: "Conversa de outra atendente." }, 403);
      const { data: pg, error } = await db.from("atendimento_pagamentos").insert({
        conversa_id: conv.id, atendente_id: eu.id, tipo: "link_mp", descricao, valor, status: "pendente",
      }).select("id").single();
      if (error) throw error;
      const pref = await mp("/checkout/preferences", {
        method: "POST",
        body: {
          items: [{ title: descricao, quantity: 1, unit_price: valor, currency_id: "BRL" }],
          external_reference: pg.id,
          notification_url: `${FUNCAO}?acao=webhook`,
          statement_descriptor: "MANIADEMULHER",
        },
      });
      await db.from("atendimento_pagamentos").update({ mp_preference_id: pref.id, link: pref.init_point }).eq("id", pg.id);
      // Etiqueta "Aguardando pagamento" no atendimento aberto
      const { data: at } = await db.from("atendimento_atendimentos").select("id").eq("conversa_id", conv.id).is("finalizado_em", null).limit(1).maybeSingle();
      const { data: tag } = await db.from("atendimento_marcacoes").select("id").ilike("nome", "Aguardando pagamento").maybeSingle();
      if (at && tag) await db.from("atendimento_marcacoes_atendimento").upsert({ atendimento_id: at.id, marcacao_id: tag.id });
      return json({ pagamento_id: pg.id, link: pref.init_point });
    }

    if (body.acao === "conferir") {
      const { data: pg } = await db.from("atendimento_pagamentos").select("*").eq("id", String(body.pagamento_id)).maybeSingle();
      if (!pg) return json({ error: "Pagamento não encontrado." }, 404);
      if (pg.status === "pago") return json({ status: "pago" });
      const busca = await mp(`/v1/payments/search?external_reference=${pg.id}&sort=date_created&criteria=desc`);
      const aprovado = (busca.results || []).find((p: any) => p.status === "approved");
      if (aprovado) {
        await db.from("atendimento_pagamentos").update({ mp_payment_id: String(aprovado.id) }).eq("id", pg.id);
        await confirmarPago(pg.id, Number(aprovado.transaction_amount || 0));
        return json({ status: "pago" });
      }
      return json({ status: pg.status, tentativas: (busca.results || []).map((p: any) => p.status) });
    }

    return json({ error: "Ação desconhecida." }, 400);
  } catch (e) {
    if (acaoUrl === "callback") return Response.redirect(`${APP_URL}/admin?mp=erro`, 302);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
