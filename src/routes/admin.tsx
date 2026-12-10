import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft, Bell, BrainCircuit, CalendarClock, Clock, Crown, CreditCard, GitBranch, Instagram, Link2, MessageSquareReply,
  MoonStar, Pencil, Plus, QrCode, Smartphone, Star, Trash2, Users, Workflow, Timer,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AppHeader } from "@/components/AppHeader";
import { CanalSelo } from "@/components/atendimento/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { RequireAuth } from "@/lib/auth";
import {
  atualizarConhecimento, excluirRespostaRapida, getAdmin, listRespostasRapidas, salvarRespostaRapida, transferirEmMassa,
  type PesquisaPergunta, type RespostaRapida,
} from "@/lib/data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin | Atendimento Mania de Mulher" },
      { name: "description", content: "Configurações de canais, automações, IA e equipe do atendimento." },
      { property: "og:title", content: "Admin | Atendimento Mania de Mulher" },
      { property: "og:description", content: "Configurações de canais, automações, IA e equipe do atendimento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <RequireAuth admin>{() => <Admin />}</RequireAuth>,
});

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function Admin() {
  const { data } = useQuery({ queryKey: ["admin"], queryFn: getAdmin });
  if (!data) return <div className="min-h-screen bg-background"><AppHeader /></div>;
  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      <main className="mx-auto max-w-[1400px] p-6">
        <h1 className="mb-5 text-xl font-semibold">Administração</h1>
        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          <Conexoes d={data} />
          <Bloco icon={Instagram} titulo="Instagram">
            {data.conexoes.filter((c) => c.canal === "instagram").map((c) => (
              <div key={c.id} className="flex items-center gap-2 rounded-lg border p-2.5 text-sm"><CanalSelo canal="instagram" />{c.identificador}<Status ok={c.status === "conectado"} /></div>
            ))}
            <Button variant="outline" className="mt-3 w-full" onClick={() => toast("Você será levado ao Facebook para autorizar o Instagram")}><Instagram />Conectar Instagram</Button>
          </Bloco>
          <Bloco icon={Link2} titulo="Integrações">
            {[["Shopify", "maniademulher.myshopify.com", true], ["CRM Mania de Mulher", "Sincronizado há 5 min", true]].map(([n, s, ok]) => (
              <div key={String(n)} className="mb-2 flex items-center justify-between rounded-lg border p-2.5 text-sm">
                <div><div className="font-medium">{n}</div><div className="text-xs text-muted-foreground">{s}</div></div><Status ok={!!ok} />
              </div>
            ))}
          </Bloco>
          <MercadoPago />
          <Horario d={data} />
          <ForaHorario d={data} />
          <RespostasRapidas />
          <IA d={data} />
          <Fluxos d={data} />
          <Bloco icon={CalendarClock} titulo="Aguardando cliente">
            <Linha rotulo="Enviar lembrete após"><Input className="w-20" defaultValue={data.config.aguardandoCliente.lembreteDias} /> dias</Linha>
            <textarea defaultValue={data.config.aguardandoCliente.lembreteMensagem} rows={2} className="mt-2 w-full rounded-md border bg-card p-2 text-sm" />
            <Linha rotulo="Finalizar sozinha após"><Input className="w-20" defaultValue={data.config.aguardandoCliente.finalizarDias} /> dias</Linha>
          </Bloco>
          <Bloco icon={Bell} titulo="Alerta sem resposta">
            <Linha rotulo="Mostrar alerta vermelho após"><Input className="w-20" defaultValue={data.config.alertaHoras} /> horas</Linha>
            <p className="mt-2 text-xs text-muted-foreground">A conversa ganha a marca "Xh sem resposta" e aparece no filtro Alerta +3h.</p>
          </Bloco>
          <Bloco icon={Crown} titulo="Cliente VIP">
            <Linha rotulo="Pedidos a partir de"><Input className="w-20" defaultValue={data.vip.pedidosMin} /></Linha>
            <Linha rotulo="ou total gasto a partir de (R$)"><Input className="w-28" defaultValue={data.vip.gastoMin} /></Linha>
          </Bloco>
          <Pesquisa d={data} />
          <Equipe d={data} />
        </div>
      </main>
    </div>
  );
}

type D = Awaited<ReturnType<typeof getAdmin>>;

function Bloco({ icon: I, titulo, children, className, acao }: { icon: typeof Clock; titulo: string; children: ReactNode; className?: string; acao?: ReactNode }) {
  return (
    <section className={cn("rounded-xl border bg-card p-4", className)}>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-foreground"><I className="size-4" /></span>
        <h2 className="flex-1 font-semibold">{titulo}</h2>{acao}
      </div>
      {children}
    </section>
  );
}
function Status({ ok }: { ok: boolean }) {
  return <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium", ok ? "bg-success-soft text-success" : "bg-destructive/10 text-destructive")}>{ok ? "Conectado" : "Desconectado"}</span>;
}
function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return <div className="mt-2 flex items-center justify-between gap-2 text-sm"><span>{rotulo}</span><span className="flex items-center gap-2">{children}</span></div>;
}

function Conexoes({ d }: { d: D }) {
  const [qr, setQr] = useState(false);
  const [nome, setNome] = useState("");
  return (
    <Bloco icon={Smartphone} titulo="Números de WhatsApp" acao={<Button size="sm" onClick={() => setQr(true)}><Plus />Criar conexão</Button>}>
      <div className="space-y-2">
        {d.conexoes.filter((c) => c.canal === "whatsapp").map((c) => (
          <div key={c.id} className="flex items-center gap-2 rounded-lg border p-2.5 text-sm">
            <CanalSelo canal="whatsapp" />
            <div><div className="font-medium">{c.nome}</div><div className="text-xs text-muted-foreground">{c.identificador}{c.atendente_fixo_id ? ` · fixo: ${d.atendentes.find((a) => a.id === c.atendente_fixo_id)?.nome ?? ""}` : ""}</div></div>
            <Status ok={c.status === "conectado"} />
          </div>
        ))}
      </div>
      <Dialog open={qr} onOpenChange={setQr}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nova conexão (UAZ API)</DialogTitle></DialogHeader>
          <Input placeholder="Nome da conexão, ex.: Atacado" value={nome} onChange={(e) => setNome(e.target.value)} />
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-6">
            <div className="grid size-40 grid-cols-8 gap-0.5 bg-card p-2">
              {Array.from({ length: 64 }, (_, i) => <span key={i} className={(i * 7 + (i % 5)) % 3 === 0 ? "bg-foreground" : "bg-transparent"} />)}
            </div>
            <QrCode className="size-4 text-muted-foreground" />
            <p className="text-center text-xs text-muted-foreground">No celular, abra o WhatsApp &gt; Aparelhos conectados &gt; Conectar aparelho e aponte para o QR Code.</p>
          </div>
          <DialogFooter><Button onClick={() => { toast.success("Aguardando leitura do QR Code"); setQr(false); }}>Concluir</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Bloco>
  );
}

function MercadoPago() {
  const [ok, setOk] = useState(false);
  return (
    <Bloco icon={CreditCard} titulo="Mercado Pago">
      <p className="text-sm text-muted-foreground">Gere links de pagamento direto no chat e confirme pagamentos automaticamente.</p>
      {ok ? <div className="mt-3 flex items-center rounded-lg border p-2.5 text-sm">Conta Mania de Mulher LTDA<Status ok /></div>
        : <Button className="mt-3 w-full" onClick={() => { setOk(true); toast.success("Mercado Pago conectado"); }}>Conectar Mercado Pago</Button>}
    </Bloco>
  );
}

function Horario({ d }: { d: D }) {
  const [feriados, setFeriados] = useState(d.feriados);
  const [novo, setNovo] = useState("");
  return (
    <Bloco icon={Clock} titulo="Horário comercial">
      <div className="space-y-1.5">
        {d.horarios.map((h) => (
          <div key={h.dia_semana} className="flex items-center gap-2 text-sm">
            <span className="w-20">{DIAS[h.dia_semana]}</span>
            <Switch defaultChecked={!!h.abre} />
            <Input type="time" defaultValue={h.abre ?? "09:00"} className="h-8 w-28" /><span className="text-muted-foreground">às</span>
            <Input type="time" defaultValue={h.fecha ?? "18:00"} className="h-8 w-28" />
          </div>
        ))}
      </div>
      <div className="mt-3 text-sm font-medium">Feriados</div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {feriados.map((f) => <span key={f} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">{new Date(`${f}T12:00:00`).toLocaleDateString("pt-BR")}<button onClick={() => setFeriados(feriados.filter((x) => x !== f))} aria-label="Remover feriado"><Trash2 className="size-3" /></button></span>)}
      </div>
      <div className="mt-2 flex gap-2"><Input type="date" value={novo} onChange={(e) => setNovo(e.target.value)} className="h-8" /><Button size="sm" variant="outline" disabled={!novo} onClick={() => { setFeriados([...feriados, novo]); setNovo(""); }}>Adicionar</Button></div>
    </Bloco>
  );
}

function ForaHorario({ d }: { d: D }) {
  const [ativo, setAtivo] = useState(d.config.foraHorario.ativo);
  return (
    <Bloco icon={MoonStar} titulo="Resposta fora do horário" acao={<Switch checked={ativo} onCheckedChange={setAtivo} aria-label="Ativar resposta fora do horário" />}>
      <textarea disabled={!ativo} defaultValue={d.config.foraHorario.mensagem} rows={4} className="w-full rounded-md border bg-card p-2 text-sm disabled:opacity-50" />
      <p className="mt-1 text-xs text-muted-foreground">Enviada fora dos dias e horários definidos em Horário comercial e nos feriados.</p>
    </Bloco>
  );
}

function RespostasRapidas() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ["respostas"], queryFn: listRespostasRapidas });
  const [edit, setEdit] = useState<{ r: RespostaRapida; antigo?: string } | null>(null);
  const salvar = async () => {
    if (!edit) return;
    const atalho = edit.r.atalho.startsWith("/") ? edit.r.atalho : `/${edit.r.atalho}`;
    await salvarRespostaRapida({ ...edit.r, atalho }, edit.antigo);
    void qc.invalidateQueries({ queryKey: ["respostas"] }); setEdit(null); toast.success("Resposta rápida salva");
  };
  return (
    <Bloco icon={MessageSquareReply} titulo="Respostas rápidas" acao={<Button size="sm" variant="outline" onClick={() => setEdit({ r: { atalho: "/", texto: "" } })}><Plus />Nova</Button>}>
      <ul className="divide-y text-sm">
        {data.map((r) => (
          <li key={r.atalho} className="flex items-start gap-2 py-2">
            <span className="w-20 shrink-0 font-semibold text-primary">{r.atalho}</span>
            <span className="line-clamp-2 flex-1 text-muted-foreground">{r.texto}</span>
            <button onClick={() => setEdit({ r, antigo: r.atalho })} aria-label="Editar"><Pencil className="size-4 text-muted-foreground" /></button>
            <button onClick={async () => { await excluirRespostaRapida(r.atalho); void qc.invalidateQueries({ queryKey: ["respostas"] }); }} aria-label="Excluir"><Trash2 className="size-4 text-destructive" /></button>
          </li>
        ))}
      </ul>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit?.antigo ? "Editar" : "Nova"} resposta rápida</DialogTitle></DialogHeader>
          {edit && (<>
            <Input value={edit.r.atalho} onChange={(e) => setEdit({ ...edit, r: { ...edit.r, atalho: e.target.value } })} placeholder="/atalho" />
            <textarea value={edit.r.texto} onChange={(e) => setEdit({ ...edit, r: { ...edit.r, texto: e.target.value } })} rows={4} className="w-full rounded-md border bg-card p-2 text-sm" placeholder="Texto. Variáveis: {nome_cliente} {atendente}" />
          </>)}
          <DialogFooter><Button disabled={!edit?.r.texto.trim() || (edit?.r.atalho.length ?? 0) < 2} onClick={() => void salvar()}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Bloco>
  );
}

function IA({ d }: { d: D }) {
  const qc = useQueryClient();
  const upd = async (id: string, p: Parameters<typeof atualizarConhecimento>[1]) => { await atualizarConhecimento(id, p); void qc.invalidateQueries({ queryKey: ["admin"] }); };
  return (
    <Bloco icon={BrainCircuit} titulo="Inteligência artificial" className="lg:col-span-2 2xl:col-span-1">
      <p className="mb-2 text-xs text-muted-foreground">Base de conhecimento aprendida com as conversas. Revise e aprove antes de a IA usar.</p>
      <div className="space-y-2">
        {d.conhecimento.map((k) => (
          <div key={k.id} className="rounded-lg border p-2.5 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-semibold">{k.assunto}</span>
              <span className={cn("rounded-full px-1.5 py-px text-[10px] font-medium", k.status === "aprovado" ? "bg-success-soft text-success" : k.status === "pendente" ? "bg-warn-soft text-warn" : "bg-muted text-muted-foreground")}>{k.status}</span>
              <div className="ml-auto flex rounded-md border p-0.5 text-[11px]">
                {(["sugerir", "responder_sozinha"] as const).map((m) => (
                  <button key={m} onClick={() => void upd(k.id, { modo: m })} className={cn("rounded px-1.5 py-0.5", k.modo === m ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{m === "sugerir" ? "Só sugerir" : "Responder sozinha"}</button>
                ))}
              </div>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">P: {k.pergunta}</p>
            <p className="text-xs">R: {k.resposta}</p>
            {k.status === "pendente" && (
              <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => void upd(k.id, { status: "aprovado" })}>Aprovar</Button><Button size="sm" variant="outline" onClick={() => void upd(k.id, { status: "rejeitado" })}>Rejeitar</Button></div>
            )}
          </div>
        ))}
      </div>
    </Bloco>
  );
}

function Fluxos({ d }: { d: D }) {
  return (
    <Bloco icon={Workflow} titulo="Retornos automáticos">
      <p className="mb-2 text-xs text-muted-foreground">Param automaticamente se o cliente responder ou pagar. Variáveis: {"{nome_cliente} {atendente} {produto} {link_pagamento} {valor}"}</p>
      <div className="space-y-3">
        {d.fluxos.map((f) => (
          <div key={f.id} className="rounded-lg border p-2.5">
            <div className="flex items-center gap-2 text-sm"><span className="font-semibold">{f.nome}</span><Switch className="ml-auto" defaultChecked={f.ativo} aria-label={`Ativar ${f.nome}`} /></div>
            <div className="text-xs text-muted-foreground">Gatilho: {f.gatilho}</div>
            <ol className="mt-2 space-y-1.5 border-l-2 border-accent pl-3">
              {f.etapas.map((e) => (
                <li key={e.id} className="text-xs"><span className="inline-flex items-center gap-1 font-medium"><Timer className="size-3" />Esperar {e.espera_horas}h</span><p className="text-muted-foreground">{e.mensagem}</p></li>
              ))}
            </ol>
            <button className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary"><Plus className="size-3" />Adicionar etapa</button>
          </div>
        ))}
      </div>
    </Bloco>
  );
}

function Pesquisa({ d }: { d: D }) {
  const [perguntas, setPerguntas] = useState<PesquisaPergunta[]>(d.perguntas);
  const [ver, setVer] = useState(false);
  const rs = d.respostasPesquisa;
  const media = rs.length ? rs.reduce((s, r) => s + r.nota, 0) / rs.length : 0;
  const pctCompra = rs.length ? Math.round((rs.filter((r) => r.comprou).length / rs.length) * 100) : 0;
  const top = (lista: string[]) => Object.entries(lista.reduce<Record<string, number>>((a, m) => ({ ...a, [m]: (a[m] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "-";
  return (
    <Bloco icon={Star} titulo="Pesquisa de satisfação" className="lg:col-span-2">
      <p className="mb-3 text-xs text-muted-foreground">Enviada {d.config.pesquisaHorasApos}h após Finalizar o atendimento.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <div className="mb-1 text-sm font-medium">Perguntas</div>
          <ol className="space-y-1.5">
            {perguntas.map((p, i) => (
              <li key={p.id} className={cn("rounded-lg border p-2 text-sm", p.mostrar_se_pergunta_id && "ml-5 border-dashed")}>
                {p.mostrar_se_pergunta_id && <div className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-info"><GitBranch className="size-3" />Se "{perguntas.find((x) => x.id === p.mostrar_se_pergunta_id)?.texto}" = {p.mostrar_se_resposta}</div>}
                <div className="flex items-center gap-2"><span className="text-muted-foreground">{i + 1}.</span><span className="flex-1">{p.texto}</span>
                  <span className="rounded bg-muted px-1.5 text-[10px]">{{ nota_1_5: "Nota 1-5", sim_nao: "Sim/Não", escolha: "Escolha", texto: "Texto" }[p.tipo]}</span></div>
                {p.opcoes && <div className="mt-1 text-xs text-muted-foreground">{p.opcoes.join(" · ")}</div>}
              </li>
            ))}
          </ol>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => setPerguntas([...perguntas, { id: `q${perguntas.length + 1}`, ordem: perguntas.length + 1, texto: "Deixe um comentário (opcional)", tipo: "texto", opcoes: null, mostrar_se_pergunta_id: null, mostrar_se_resposta: null }])}><Plus />Pergunta</Button>
        </div>
        <div>
          <div className="mb-1 text-sm font-medium">Resultados</div>
          <div className="grid grid-cols-2 gap-2">
            {[["Nota média", media.toFixed(1)], ["Finalizou compra", `${pctCompra}%`], ["Motivo de compra", top(rs.filter((r) => r.comprou).map((r) => r.motivo))], ["Motivo de não compra", top(rs.filter((r) => !r.comprou).map((r) => r.motivo))]].map(([k, v]) => (
              <div key={k} className="rounded-lg border p-2"><div className="text-[11px] text-muted-foreground">{k}</div><div className="font-semibold">{v}</div></div>
            ))}
          </div>
          <div className="mt-3 text-xs font-medium">Nota por atendente</div>
          {d.atendentes.map((a) => { const n = rs.filter((r) => r.atendente_id === a.id); if (!n.length) return null; const m = n.reduce((s, r) => s + r.nota, 0) / n.length;
            return <div key={a.id} className="mt-1 flex items-center gap-2 text-xs"><span className="w-28">{a.nome}</span><div className="h-2 flex-1 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${(m / 5) * 100}%` }} /></div><span>{m.toFixed(1)}</span></div>; })}
          <Button size="sm" variant="link" className="mt-1 px-0" onClick={() => setVer(true)}>Ver respostas</Button>
        </div>
      </div>
      <Dialog open={ver} onOpenChange={setVer}>
        <DialogContent>
          <DialogHeader><DialogTitle>Respostas da pesquisa</DialogTitle></DialogHeader>
          <ul className="divide-y text-sm">
            {rs.map((r) => <li key={r.id} className="py-2"><div className="flex justify-between"><span className="font-medium">{d.atendentes.find((a) => a.id === r.atendente_id)?.nome}</span><span>Nota {r.nota}</span></div>
              <div className="text-xs text-muted-foreground">{r.comprou ? "Comprou" : "Não comprou"} · {r.motivo}{r.comentario ? ` · "${r.comentario}"` : ""}</div></li>)}
          </ul>
        </DialogContent>
      </Dialog>
    </Bloco>
  );
}

function Equipe({ d }: { d: D }) {
  const qc = useQueryClient();
  const [de, setDe] = useState(""); const [para, setPara] = useState("");
  const regras = [["Conversa nova vai para quem tem menos abertas", d.config.roteamento.menosAbertas], ["Cliente que volta vai para a mesma atendente", d.config.roteamento.mesmaAtendente],
    ["Atendente ausente: redistribuir conversas", d.config.roteamento.redistribuirAusente], ["Respeitar número fixo por atendente", d.config.roteamento.numeroFixo]] as const;
  return (
    <Bloco icon={Users} titulo="Atendentes e roteamento">
      <ul className="space-y-1.5">
        {d.atendentes.map((a) => (
          <li key={a.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
            <span className={cn("size-2 rounded-full", a.online ? "bg-success" : "bg-muted-foreground/40")} />
            <span className="flex-1 font-medium">{a.nome}</span>
            <span className="text-xs text-muted-foreground">{a.abertas} abertas · {a.online ? "online" : "ausente"}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 text-sm font-medium">Transferir em massa</div>
      <div className="mt-1 flex items-center gap-2">
        <select value={de} onChange={(e) => setDe(e.target.value)} className="h-9 flex-1 rounded-md border bg-card px-2 text-sm" aria-label="De"><option value="">De...</option>{d.atendentes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select>
        <ArrowRightLeft className="size-4 shrink-0 text-muted-foreground" />
        <select value={para} onChange={(e) => setPara(e.target.value)} className="h-9 flex-1 rounded-md border bg-card px-2 text-sm" aria-label="Para"><option value="">Para...</option>{d.atendentes.filter((a) => a.id !== de).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select>
      </div>
      <Button size="sm" className="mt-2 w-full" disabled={!de || !para} onClick={async () => { const n = await transferirEmMassa(de, para); void qc.invalidateQueries(); toast.success(`${n} conversas transferidas`); }}>Transferir conversas abertas</Button>
      <div className="mt-3 space-y-2">
        {regras.map(([t, v]) => <label key={t} className="flex items-center justify-between gap-2 text-sm"><span>{t}</span><Switch defaultChecked={v} /></label>)}
      </div>
    </Bloco>
  );
}
