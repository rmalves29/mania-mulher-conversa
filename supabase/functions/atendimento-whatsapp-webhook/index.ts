// Recebe os eventos da UAZ API (mensagens e conexão) e grava no atendimento.
// Identifica a conexão pelo token da instância que vem no próprio evento.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { processarEvento } from "../_shared/whatsapp-processar.ts";
import { processarHistorico } from "../_shared/whatsapp-historico.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const resposta = (body: unknown = { ok: true }) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  try {
    const p = await req.json().catch(() => ({}));
    const token = p?.token || p?.instance?.token || req.headers.get("token");
    if (!token) return resposta({ ignorado: "sem token" });
    const { data: tk } = await db.from("atendimento_conexoes_tokens").select("conexao_id").eq("uazapi_token", token).maybeSingle();
    if (!tk) return resposta({ ignorado: "token desconhecido" });
    if (String(p?.EventType || "").toLowerCase() === "history") return resposta(await processarHistorico(db, p, tk.conexao_id, token));
    return resposta(await processarEvento(db, { ...p, historico: false }, tk.conexao_id));
  } catch (e) {
    console.error("[atendimento-whatsapp-webhook]", e);
    return new Response(JSON.stringify({ erro: "Falha ao processar evento; consultar diagnóstico." }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
