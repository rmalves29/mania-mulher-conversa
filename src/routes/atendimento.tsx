import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MessagesSquare } from "lucide-react";
import { z } from "zod";
import { AppHeader } from "@/components/AppHeader";
import { ChatPanel } from "@/components/atendimento/ChatPanel";
import { ClientPanel } from "@/components/atendimento/ClientPanel";
import { ConversationList } from "@/components/atendimento/ConversationList";
import { RequireAuth } from "@/lib/auth";
import { getConversa, kpisDoDia, listAtendentes, listConexoes, listConversas, listMarcacoes, listRespostasRapidas, type Atendente } from "@/lib/data";
import { useAtendimentoRealtime } from "@/lib/data/useRealtime";

const busca = z.object({
  c: z.string().optional(),
  f: z.string().default("fila").catch("fila"),
  n: z.string().default("todos").catch("todos"),
});

export const Route = createFileRoute("/atendimento")({
  validateSearch: busca,
  head: () => ({
    meta: [
      { title: "Atendimento | Mania de Mulher" },
      { name: "description", content: "Conversas de WhatsApp e Instagram da Mania de Mulher." },
      { property: "og:title", content: "Atendimento | Mania de Mulher" },
      { property: "og:description", content: "Conversas de WhatsApp e Instagram da Mania de Mulher." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <RequireAuth>{(u) => <Atendimento user={u} />}</RequireAuth>,
});

function Atendimento({ user }: { user: Atendente }) {
  const { c, f, n } = Route.useSearch();
  const navigate = Route.useNavigate();
  const admin = user.papel === "admin";
  // "todos" = WhatsApp + Instagram; "whatsapp"/"instagram" = todos os números daquele canal; senão, um número só
  const canal = n === "whatsapp" || n === "instagram" ? n : undefined;
  const conexaoId = n === "todos" || canal ? undefined : n;
  useAtendimentoRealtime();
  const { data: conexoes = [] } = useQuery({ queryKey: ["conexoes"], queryFn: listConexoes });
  const { data: atendentes = [] } = useQuery({ queryKey: ["atendentes"], queryFn: listAtendentes });
  const { data: marcacoes = [] } = useQuery({ queryKey: ["marcacoes"], queryFn: listMarcacoes });
  const { data: respostas = [] } = useQuery({ queryKey: ["respostas"], queryFn: listRespostasRapidas });
  const { data: kpis } = useQuery({ queryKey: ["kpis"], queryFn: kpisDoDia, enabled: admin });
  const { data: lista = [], isLoading: carregandoLista, error: erroLista } = useQuery({
    queryKey: ["conversas", user.id, n],
    queryFn: () => listConversas({ ...(conexaoId ? { conexaoId } : {}), ...(canal ? { canal } : {}) }),
  });
  const { data: detalhe, isLoading: carregandoDetalhe, error: erroDetalhe } = useQuery({ queryKey: ["conversa", c], queryFn: () => getConversa(c ?? ""), enabled: !!c });
  const instagram = conexoes.find((x) => x.canal === "instagram");

  return (
    <div className="flex h-screen flex-col bg-background">
      <AppHeader>
        <select value={n} onChange={(e) => void navigate({ search: (p) => ({ ...p, n: e.target.value }) })}
          className="h-8 rounded-md border-0 bg-primary-foreground/10 px-2 text-sm text-primary-foreground outline-hidden [&>option]:text-foreground">
          <option value="todos">Todas as mensagens (WhatsApp + Instagram)</option>
          <option value="whatsapp">Só WhatsApp (todos os números)</option>
          <option value="instagram">Só Instagram</option>
          <optgroup label="Por número">
            {conexoes.filter((x) => x.canal === "whatsapp").map((x) => <option key={x.id} value={x.id}>WhatsApp {x.nome} · {x.identificador}</option>)}
            {conexoes.filter((x) => x.canal !== "whatsapp").map((x) => <option key={x.id} value={x.id}>Instagram {x.identificador}</option>)}
          </optgroup>
        </select>
        {instagram && (
          <span className="flex items-center gap-1.5 text-xs text-primary-foreground/80">
            <span className={instagram.status === "conectado" ? "size-2 rounded-full bg-success" : "size-2 rounded-full bg-destructive"} />
            Instagram {instagram.status === "conectado" ? "conectado" : "desconectado"}
          </span>
        )}
        {admin && kpis && (
          <div className="hidden items-center gap-4 border-l border-primary-foreground/20 pl-4 xl:flex">
            {[["Tempo médio resp.", `${kpis.tempoMedioResposta} min`], ["Em horário comercial", `${kpis.mediaHorarioComercial} min`], ["Novas hoje", kpis.novasHoje], ["Respondidas", kpis.respondidas], ["Sem resposta", kpis.semResposta]].map(([k, v]) => (
              <div key={k} className="leading-tight">
                <div className="text-[10px] text-primary-foreground/65">{k}</div>
                <div className="text-sm font-semibold">{v}</div>
              </div>
            ))}
          </div>
        )}
      </AppHeader>
      <div className="flex min-h-0 flex-1">
        <ConversationList lista={lista} filtro={f} onFiltro={(nf) => void navigate({ search: (p) => ({ ...p, f: nf }) })}
          selecionada={c} onSelecionar={(id) => void navigate({ search: (p) => ({ ...p, c: id }) })} atendenteId={admin ? undefined : user.id} carregando={carregandoLista} />
        {(erroLista || erroDetalhe) && <div role="alert" className="absolute bottom-4 left-1/2 z-20 rounded-lg bg-destructive px-4 py-2 text-sm text-destructive-foreground shadow-lg">{erroDetalhe?.message ?? erroLista?.message}</div>}
        {detalhe ? (
          <>
            <ChatPanel d={detalhe} user={user} atendentes={atendentes} marcacoes={marcacoes} respostas={respostas} />
            <ClientPanel d={detalhe} marcacoes={marcacoes} autorId={user.id} />
          </>
        ) : carregandoDetalhe ? (
          <div className="flex flex-1 items-center justify-center bg-chat text-sm text-muted-foreground">Carregando conversa...</div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-chat text-center text-muted-foreground">
            <MessagesSquare className="size-12 text-primary/40" />
            <div>
              <p className="font-medium text-foreground">Selecione uma conversa</p>
              <p className="text-sm">Use a fila inteligente para responder primeiro quem espera há mais tempo.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
