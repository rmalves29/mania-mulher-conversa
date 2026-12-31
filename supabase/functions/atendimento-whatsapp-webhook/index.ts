// Recebe os eventos da UAZ API (mensagens e conexão) e grava no atendimento.
// Identifica a conexão pelo token da instância que vem no próprio evento.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { processarEvento } from "../_shared/whatsapp-processar.ts";
import { processarHistorico } from "../_shared/whatsapp-historico.ts";
import { aprenderComEquipe, aprenderDoHistorico, lerAprovacoes, sugerirResposta, varrerPendentes } from "../_shared/sugestao-ia.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const resposta = (body: unknown = { ok: true }) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  try {
    // Agendamento do banco: só roda o aprendizado com a equipe (tem trava interna de 2 min, não grava nada além da base)
    if (new URL(req.url).searchParams.get("acao") === "aprender") return resposta(await aprenderComEquipe(db));
    if (new URL(req.url).searchParams.get("acao") === "historico") {
      // ?n= conversas por rodada (1 a 6): rodadas pequenas e frequentes cabem no limite por minuto da Groq
      const n = Math.min(6, Math.max(1, Number(new URL(req.url).searchParams.get("n")) || 6));
      return resposta(await aprenderDoHistorico(db, n));
    }
    const p = await req.json().catch(() => ({}));
    const token = p?.token || p?.instance?.token || req.headers.get("token");
    if (!token) return resposta({ ignorado: "sem token" });
    const { data: tk } = await db.from("atendimento_conexoes_tokens").select("conexao_id").eq("uazapi_token", token).maybeSingle();
    if (!tk) return resposta({ ignorado: "token desconhecido" });
    if (String(p?.EventType || "").toLowerCase() === "history") return resposta(await processarHistorico(db, p, tk.conexao_id, token));
    const r: any = await processarEvento(db, { ...p, historico: false }, tk.conexao_id);
    // Sugestão de resposta da IA no grupo da equipe (em segundo plano, não atrasa o webhook)
    const s = r?.sugerir;
    if (s) {
      const tarefa = sugerirResposta(db, s.conversa_id, s.mensagem_id).catch((e) => console.error("[sugestao]", e instanceof Error ? e.message : e));
      (globalThis as any).EdgeRuntime?.waitUntil?.(tarefa);
    }
    // Lê "aprovado"/"não" das sugestões no grupo (no máximo 1x por minuto)
    (globalThis as any).EdgeRuntime?.waitUntil?.(lerAprovacoes(db).catch((e) => console.error("[aprovacoes]", e instanceof Error ? e.message : e)));
    (globalThis as any).EdgeRuntime?.waitUntil?.(aprenderComEquipe(db).catch((e) => console.error("[aprender]", e instanceof Error ? e.message : e)));
    (globalThis as any).EdgeRuntime?.waitUntil?.(varrerPendentes(db).catch((e) => console.error("[sugestao] varredura", e instanceof Error ? e.message : e)));
    return resposta(r);
  } catch (e) {
    console.error("[atendimento-whatsapp-webhook]", e);
    return new Response(JSON.stringify({ erro: "Falha ao processar evento; consultar diagnóstico." }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
