<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Backend is an external Supabase project (tables prefixed `atendimento_`); never enable Lovable Cloud or add migrations here. Why: the owner connects their existing DB.
- All table access goes through typed functions in `src/lib/data/index.ts`; components never import Supabase table queries directly. Why: keep RLS-scoped access consistent and centralized.
- WhatsApp (UAZ API), Shopify and Mercado Pago are real, through the edge functions `atendimento-whatsapp`, `atendimento-whatsapp-webhook`, `atendimento-shopify` and `atendimento-mercadopago`; CRM and Instagram are still pending. Why: secrets and store credentials stay server-side.
- Demo integration timestamps use the fixed reference in `src/lib/data/tempo.ts`; live conversations use the current time. Why: demo rendering stays stable while operational metrics remain real.
- Authentication uses Supabase Auth email/password plus the matching active `atendimento_atendentes` row; `RequireAuth` gates pages and role `admin` controls /relatorio and /admin. Why: database RLS remains the authorization boundary.
- Sign-up and password recovery stay on public routes (`/`, `/redefinir-senha`) and never require an attendant row; only the signed-in app is gated. Why: the recovery link must open before any authorization check.
- Messages the AI sends to a customer without group approval come only from the deterministic rules in `supabase/functions/_shared/regras-automaticas.ts` (pure, tested in `src/test/regras-automaticas.test.ts`); the model only classifies the customer's intent, and anything without a rule falls through to the approval-group suggestion. The switch is `automatico` in the `sugestoes_ia` config row; action `simular_automatico` is the read-only dry run. Why: unapproved wording must never reach customers.
