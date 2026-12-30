import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { z } from "zod";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Foto } from "@/components/atendimento/ui";
import { Button } from "@/components/ui/button";
import { RequireAuth } from "@/lib/auth";
import { getRelatorio, listAtendentes, type Canal } from "@/lib/data";
import { brl, duracao } from "@/lib/data/tempo";

const busca = z.object({
  periodo: z.string().default("hoje").catch("hoje"),
  atendente: z.string().default("todos").catch("todos"),
  canal: z.string().default("todos").catch("todos"),
});

export const Route = createFileRoute("/relatorio")({
  validateSearch: busca,
  head: () => ({
    meta: [
      { title: "Relatório | Atendimento Mania de Mulher" },
      { name: "description", content: "Indicadores de atendimento e vendas da equipe Mania de Mulher." },
      { property: "og:title", content: "Relatório | Atendimento Mania de Mulher" },
      { property: "og:description", content: "Indicadores de atendimento e vendas da equipe Mania de Mulher." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <RequireAuth admin>{() => <Relatorio />}</RequireAuth>,
});

function Relatorio() {
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const canal = (s.canal === "whatsapp" || s.canal === "instagram" ? s.canal : "todos") as Canal | "todos";
  const { data: atendentes = [] } = useQuery({ queryKey: ["atendentes"], queryFn: listAtendentes });
  const { data: r, isLoading, error } = useQuery({ queryKey: ["relatorio", s.periodo, s.atendente, canal], queryFn: () => getRelatorio({ periodo: s.periodo, atendenteId: s.atendente, canal }) });
  const set = (k: "periodo" | "atendente" | "canal", v: string) => void navigate({ search: (p) => ({ ...p, [k]: v }) });

  const exportar = () => {
    if (!r) return;
    const cab = "Atendente;Atendimentos;Mensagens;1a resp comercial;1a resp fora;Duracao media;Finalizados;Vendas;Valor;Atend. por venda;Alertas +3h;Pelo celular";
    const linhas = r.linhas.map((l) => [l.atendente.nome, l.atendimentos, l.mensagens, l.primeiraComercial, l.primeiraFora, l.duracao, l.finalizados, l.vendas, l.valor.toFixed(2), l.porVenda, l.alertas, l.celular].join(";"));
    const url = URL.createObjectURL(new Blob(["\ufeff" + [cab, ...linhas].join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `relatorio-${s.periodo}.csv`; document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const sel = "h-9 rounded-md border bg-card px-2 text-sm";
  return (
    <div className="min-h-screen bg-background pl-16">
      <AppHeader />
      <main className="mx-auto max-w-[1400px] space-y-5 p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-xl font-semibold">Relatório de atendimento</h1>
          <select className={sel} value={s.periodo} onChange={(e) => set("periodo", e.target.value)} aria-label="Período">
            <option value="hoje">Hoje</option><option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option>
          </select>
          <select className={sel} value={s.atendente} onChange={(e) => set("atendente", e.target.value)} aria-label="Atendente">
            <option value="todos">Todas as atendentes</option>
            {atendentes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
          <select className={sel} value={s.canal} onChange={(e) => set("canal", e.target.value)} aria-label="Canal">
            <option value="todos">Todos os canais</option><option value="whatsapp">WhatsApp</option><option value="instagram">Instagram</option>
          </select>
          <Button onClick={exportar}><Download />Exportar</Button>
        </div>

        {isLoading && <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">Calculando indicadores do período...</p>}
        {error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error.message}</p>}
        {r && (<>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            <Card t="Conversas novas" v={r.cards.novas} sub="1ª mensagem do cliente no dia" />
            <Card t="Respondidas / sem resposta" v={`${r.cards.respondidas} / ${r.cards.semResposta}`} />
            <Card t="1ª resposta comercial" v={`${r.cards.primeiraComercial} min`} sub={`Fora do horário: ${r.cards.primeiraFora} min`} />
            <Card t="Espera média do cliente" v={`${r.cards.esperaMedia} min`} />
            <Card t="Duração média" v={duracao(r.cards.duracaoMedia)} sub="Sem finalizações automáticas" />
            <Card t="Vendas (Comprou)" v={r.cards.vendas} sub={brl(r.cards.valorVendas)} />
            <Card t="Atendimentos por venda" v={r.cards.porVenda} />
            <Card t="Resolvidos pela IA" v={r.cards.ia} />
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs text-muted-foreground">
                <tr>{["Atendente", "Atendimentos", "Msgs enviadas", "1ª resp. comercial", "1ª resp. fora", "Duração média", "Finalizados", "Vendas", "Valor vendido", "Atend./venda", "Alertas +3h", "Pelo celular"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {r.linhas.map((l) => (
                  <tr key={l.atendente.id} className="border-t">
                    <td className="px-3 py-2.5"><div className="flex items-center gap-2"><Foto nome={l.atendente.nome} url={null} size={28} /><span className="font-medium">{l.atendente.nome}</span></div></td>
                    <td className="px-3">{l.atendimentos}</td><td className="px-3">{l.mensagens}</td><td className="px-3">{l.primeiraComercial} min</td>
                    <td className="px-3">{l.primeiraFora} min</td><td className="px-3">{duracao(l.duracao)}</td><td className="px-3">{l.finalizados}</td>
                    <td className="px-3">{l.vendas}</td><td className="px-3">{brl(l.valor)}</td><td className="px-3">{l.porVenda}</td>
                    <td className={l.alertas ? "px-3 font-semibold text-destructive" : "px-3"}>{l.alertas}</td><td className="px-3">{l.celular}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Painel titulo="Motivos dos atendimentos">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={r.motivos} layout="vertical" margin={{ left: 20 }}>
                  <XAxis type="number" hide /><YAxis type="category" dataKey="motivo" width={110} tick={{ fontSize: 12 }} />
                  <Tooltip /><Bar dataKey="total" fill="var(--chart-1)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Painel>
            <Painel titulo="Conversas novas por hora" legenda="Vermelho: fora do horário comercial">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={r.horas}>
                  <CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="hora" tick={{ fontSize: 10 }} interval={2} /><YAxis tick={{ fontSize: 11 }} width={28} />
                  <Tooltip /><Bar dataKey="conversas" radius={[3, 3, 0, 0]}>{r.horas.map((h) => <Cell key={h.hora} fill={h.fora ? "var(--destructive)" : "var(--chart-1)"} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </Painel>
            <Painel titulo="Clientes esperando agora">
              <ul className="divide-y">
                {r.esperando.length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">Nenhum cliente esperando agora.</li>}
                {r.esperando.map((e) => (
                  <li key={e.resumo.conversa.id}>
                    <Link to="/atendimento" search={{ c: e.resumo.conversa.id }} className="flex items-center gap-2 py-2 hover:bg-muted">
                      <Foto nome={e.resumo.contato.nome} url={null} canal={e.resumo.conexao.canal} size={32} />
                      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{e.resumo.contato.nome}</div><div className="text-xs text-muted-foreground">{e.resumo.atendente?.nome ?? "Sem atendente"}</div></div>
                      <span className={e.minutos >= 180 ? "rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-destructive-foreground" : "text-xs text-muted-foreground"}>{duracao(e.minutos)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Painel>
          </div>
        </>)}
      </main>
    </div>
  );
}

function Card({ t, v, sub }: { t: string; v: string | number; sub?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="text-xs text-muted-foreground">{t}</div>
      <div className="mt-1 text-xl font-semibold">{v}</div>
      {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function Painel({ titulo, legenda, children }: { titulo: string; legenda?: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <h2 className="text-sm font-semibold">{titulo}</h2>
      {legenda && <p className="text-xs text-muted-foreground">{legenda}</p>}
      <div className="mt-3">{children}</div>
    </div>
  );
}
