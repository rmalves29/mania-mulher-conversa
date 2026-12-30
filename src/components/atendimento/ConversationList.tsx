import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Search, ShoppingCart, Users, X } from "lucide-react";
import { useState } from "react";
import { buscar, type ConversaResumo } from "@/lib/data";
import { diffMin, horaOuData } from "@/lib/data/tempo";
import { cn } from "@/lib/utils";
import { CanalSelo, Destaque, Etiqueta, Foto, Vip } from "./ui";

export const FILTROS = [
  { id: "fila", nome: "Fila inteligente" }, { id: "todas", nome: "Todas" }, { id: "sem_resposta", nome: "Sem resposta" },
  { id: "aguardando", nome: "Aguardando cliente" }, { id: "alerta", nome: "Alerta +3h" }, { id: "finalizadas", nome: "Finalizadas" },
  { id: "carrinhos", nome: "Carrinhos abertos" }, { id: "grupos", nome: "Grupos" },
] as const;

const espera = (r: ConversaResumo) => (r.conversa.aguardando_resposta_desde ? diffMin(r.conversa.aguardando_resposta_desde) : -1);
const aberta = (r: ConversaResumo) => r.conversa.status !== "finalizado";
const ehGrupo = (r: ConversaResumo) => !!r.conversa.grupo;
const transferida = (r: ConversaResumo) => !!r.conversa.transferida_em;
// Conversas transferidas pela IA ficam sempre no topo, até a equipe responder
const transferidasPrimeiro = (l: ConversaResumo[]) => [...l.filter(transferida), ...l.filter((r) => !transferida(r))];

export function aplicarFiltro(lista: ConversaResumo[], f: string) {
  if (f === "grupos") return lista.filter(ehGrupo);
  return transferidasPrimeiro(filtrar(lista.filter((r) => !ehGrupo(r)), f));
}
function filtrar(lista: ConversaResumo[], f: string) {
  switch (f) {
    case "fila": return lista.filter(aberta).sort((a, b) => espera(b) - espera(a) || Number(b.jaComprou) - Number(a.jaComprou));
    case "sem_resposta": return lista.filter((r) => aberta(r) && r.conversa.ultima_mensagem_direcao === "cliente");
    case "aguardando": return lista.filter((r) => aberta(r) && r.conversa.ultima_mensagem_direcao === "atendente");
    case "alerta": return lista.filter((r) => aberta(r) && espera(r) >= r.alertaHoras * 60);
    case "finalizadas": return lista.filter((r) => !aberta(r));
    case "carrinhos": return lista.filter((r) => r.carrinhoAberto);
    default: return lista;
  }
}

function previa(r: ConversaResumo) {
  const u = r.ultima;
  if (!u) return "";
  const p = u.direcao === "cliente" ? (r.conversa.grupo && u.autor_nome ? `~${u.autor_nome}: ` : "") : "Você: ";
  if (u.tipo === "audio") return `${p}Áudio`;
  if (u.tipo === "imagem") return `${p}Foto${u.texto ? ` · ${u.texto}` : ""}`;
  return p + (u.texto ?? "");
}

export function ConversationList({ lista, filtro, onFiltro, selecionada, onSelecionar, atendenteId, carregando }: {
  lista: ConversaResumo[]; filtro: string; onFiltro: (f: string) => void; selecionada: string | undefined;
  onSelecionar: (id: string) => void; atendenteId: string | undefined; carregando?: boolean;
}) {
  const [q, setQ] = useState("");
  const { data: res } = useQuery({ queryKey: ["busca", q, atendenteId], queryFn: () => buscar(q), enabled: q.trim().length >= 2 });
  const visiveis = aplicarFiltro(lista, filtro);
  const contar = (f: string) => aplicarFiltro(lista, f).length;
  return (
    <aside className="flex w-[360px] shrink-0 flex-col border-r bg-card">
      <div className="border-b p-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nome, telefone, @, pedido ou mensagem"
            className="h-10 w-full rounded-xl bg-muted pl-9 pr-8 text-sm outline-hidden focus:ring-2 focus:ring-ring/40" />
          {q && <button onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground" aria-label="Limpar busca"><X className="size-4" /></button>}
        </div>
        {q.trim().length < 2 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {FILTROS.map((f) => (
              <button key={f.id} onClick={() => onFiltro(f.id)}
                className={cn("rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  filtro === f.id ? "border-transparent bg-emerald-500 text-white shadow-sm" : "border-transparent bg-muted text-foreground/75 hover:bg-accent",
                  f.id === "alerta" && filtro !== f.id && contar("alerta") > 0 && "border-destructive/40 text-destructive")}>
                {f.nome} <span className="opacity-70">{contar(f.id)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {carregando ? <p className="p-6 text-center text-sm text-muted-foreground">Carregando conversas...</p> : q.trim().length >= 2 ? (
          <div>
            <Secao titulo={`Contatos (${res?.contatos.length ?? 0})`} />
            {res?.contatos.map((r) => <Item key={r.conversa.id} r={r} ativo={selecionada === r.conversa.id} onClick={() => onSelecionar(r.conversa.id)} termo={q} />)}
            <Secao titulo={`Mensagens (${res?.mensagens.length ?? 0})`} />
            {res?.mensagens.map(({ resumo, mensagem }) => (
              <button key={mensagem.id} onClick={() => onSelecionar(resumo.conversa.id)} className="flex w-full gap-3 border-b px-3 py-2.5 text-left hover:bg-muted">
                <Foto nome={resumo.contato.nome} url={resumo.contato.foto_url} canal={resumo.conexao.canal} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between text-sm font-medium"><span className="truncate">{resumo.contato.nome}</span><span className="text-xs font-normal text-muted-foreground">{horaOuData(mensagem.enviada_em)}</span></div>
                  <p className="line-clamp-2 text-xs text-muted-foreground"><Destaque texto={mensagem.texto ?? mensagem.transcricao ?? ""} termo={q} /></p>
                </div>
              </button>
            ))}
          </div>
        ) : visiveis.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            {filtro === "grupos" ? <p>Nenhum grupo ainda. As mensagens dos grupos do número aparecem aqui assim que chegarem.</p> : lista.length === 0 ? <><p className="font-medium text-foreground">Nenhuma conversa ainda.</p><p className="mt-1">Conecte um número de WhatsApp no Admin.</p></> : <p>Nenhuma conversa neste filtro.</p>}
          </div>
        ) : visiveis.map((r) => <Item key={r.conversa.id} r={r} ativo={selecionada === r.conversa.id} onClick={() => onSelecionar(r.conversa.id)} />)}
      </div>
    </aside>
  );
}

function Secao({ titulo }: { titulo: string }) {
  return <div className="bg-muted px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{titulo}</div>;
}

function Item({ r, ativo, onClick, termo }: { r: ConversaResumo; ativo: boolean; onClick: () => void; termo?: string }) {
  const min = espera(r);
  const alerta = r.conversa.status !== "finalizado" && min >= r.alertaHoras * 60;
  const naoLida = !r.conversa.grupo && r.conversa.ultima_mensagem_direcao === "cliente" && r.conversa.status !== "finalizado";
  return (
    <button onClick={onClick} className={cn("mx-2 my-0.5 flex w-[calc(100%-1rem)] gap-3 rounded-xl px-3 py-2.5 text-left transition-colors", ativo ? "bg-accent shadow-[inset_3px_0_0_var(--color-ring)]" : "hover:bg-muted")}>
      <Foto nome={r.contato.nome} url={r.contato.foto_url} canal={r.conexao.canal} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {r.conversa.grupo && <Users className="size-3.5 shrink-0 text-muted-foreground" />}
          <span className="truncate text-sm font-semibold">{termo ? <Destaque texto={r.contato.nome} termo={termo} /> : r.contato.nome}</span>
          {r.contato.vip && <Vip />}
          <span className={cn("ml-auto shrink-0 text-[11px]", naoLida ? "font-semibold text-whatsapp" : "text-muted-foreground")}>{horaOuData(r.conversa.ultima_mensagem_em)}</span>
        </div>
        {termo ? (
          <p className="truncate text-xs text-muted-foreground"><Destaque texto={[r.contato.telefone, r.contato.instagram_usuario].filter(Boolean).join(" · ")} termo={termo} /></p>
        ) : (
          <div className="flex items-center gap-1.5">
            <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{previa(r)}</p>
            {naoLida && <span className="size-2 shrink-0 rounded-full bg-whatsapp" />}
          </div>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {r.conversa.transferida_em && !r.conversa.grupo && <span className="inline-flex items-center rounded-full bg-success-soft px-2 py-px text-[10px] font-semibold text-success">Transferida</span>}
          {alerta && (
            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-px text-[10px] font-semibold text-destructive">
              <AlertTriangle className="size-3" />{Math.floor(min / 60)}h sem resposta
            </span>
          )}
          {r.carrinhoAberto && <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-1.5 py-px text-[10px] font-medium text-warn"><ShoppingCart className="size-3" />Carrinho</span>}
          {r.marcacoes.map((m) => <Etiqueta key={m.id} nome={m.nome} cor={m.cor} />)}
          {!termo && !r.conversa.grupo && r.atendente === null && <span className="text-[10px] text-muted-foreground">Sem atendente</span>}
          <span className="sr-only"><CanalSelo canal={r.conexao.canal} /></span>
        </div>
      </div>
    </button>
  );
}
