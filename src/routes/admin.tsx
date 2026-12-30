import { instagram, statusShopify } from "@/lib/data";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft, Bell, BrainCircuit, CalendarClock, Clock, Crown, CreditCard, GitBranch, Instagram, Link2, MessageSquareReply,
  MoonStar, Pencil, Plus, QrCode, Smartphone, Star, Trash2, Users, Workflow, Timer,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AppHeader } from "@/components/AppHeader";
import { CanalSelo } from "@/components/atendimento/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { RequireAuth, useAuth } from "@/lib/auth";
import {
  adicionarEtapaFluxo, adicionarFeriado, adicionarPerguntaPesquisa, atualizarConhecimento, criarFluxo, criarPesquisa,
  excluirRespostaRapida, getAdmin, listRespostasRapidas, removerFeriado, salvarConfig, salvarFluxoAtivo,
  salvarHorarioComercial, salvarPesquisa, salvarRespostaRapida, transferirEmMassa, whatsapp, mercadoPago, type RespostaRapida,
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
  const { data, isLoading, error } = useQuery({ queryKey: ["admin"], queryFn: getAdmin });
  if (!data) return <div className="min-h-screen bg-background pl-16"><AppHeader /><main className="p-6">{error ? <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error.message}</p> : <p className="text-sm text-muted-foreground">{isLoading ? "Carregando configurações..." : "Nenhuma configuração encontrada."}</p>}</main></div>;
  return (
    <div className="min-h-screen bg-background pl-16">
      <AppHeader />
      <main className="mx-auto max-w-[1400px] p-6">
        <h1 className="mb-5 text-xl font-semibold">Administração</h1>
        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          <Conexoes d={data} />
          <Bloco icon={Instagram} titulo="Instagram">
            {!data.conexoes.some((c) => c.canal === "instagram") && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Instagram não conectado.</p>}
            {data.conexoes.filter((c) => c.canal === "instagram").map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2.5 text-sm">
                <CanalSelo canal="instagram" />
                <div><div className="font-medium">{c.nome && c.nome !== c.identificador ? c.nome : "Instagram"}</div><div className="text-xs text-muted-foreground">{c.identificador}</div></div>
                <Status ok={c.status === "conectado"} />
                <ExcluirConexao id={c.id} canal="instagram" nome={c.nome || c.identificador} />
              </div>
            ))}
            <InstagramAcoes temConexao={data.conexoes.some((c) => c.canal === "instagram")} conexoes={data.conexoes.filter((c) => c.canal === "instagram").map((c) => c.id)} />
          </Bloco>
          <Integracoes />
          <MercadoPago />
          <Horario d={data} />
          <ForaHorario d={data} />
          <RespostasRapidas />
          <IA d={data} />
          <Fluxos d={data} />
          <Aguardando d={data} />
          <Alerta d={data} />
          <Vip d={data} />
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

// Conexões reais pela UAZ API: cria a instância, mostra o QR Code e acompanha até conectar.
function Conexoes({ d }: { d: D }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [conexaoId, setConexaoId] = useState<string | null>(null);
  const [qrcode, setQrcode] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [conectado, setConectado] = useState(false);

  const fechar = () => { setAberto(false); setNome(""); setConexaoId(null); setQrcode(null); setConectado(false); void qc.invalidateQueries(); };

  const criar = async () => {
    setCarregando(true);
    try {
      const r = await whatsapp<{ conexao_id: string; qrcode: string | null }>("criar", { nome: nome.trim() || "WhatsApp" });
      setConexaoId(r.conexao_id);
      setQrcode(r.qrcode);
      void qc.invalidateQueries();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível criar a conexão.");
    } finally {
      setCarregando(false);
    }
  };

  const novoQr = async (id: string) => {
    try {
      const r = await whatsapp<{ qrcode: string | null }>("qrcode", { conexao_id: id });
      setQrcode(r.qrcode);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar o QR Code.");
    }
  };

  useEffect(() => {
    if (!conexaoId || conectado) return;
    const t = setInterval(async () => {
      try {
        const r = await whatsapp<{ conectado: boolean; telefone: string | null; qrcode: string | null }>("status", { conexao_id: conexaoId });
        if (r.conectado) {
          setConectado(true);
          toast.success(`WhatsApp conectado${r.telefone ? `: ${r.telefone}` : ""}. Importando as conversas recentes…`);
          void qc.invalidateQueries();
          void importar(conexaoId);
        } else if (r.qrcode) {
          setQrcode(r.qrcode);
        }
      } catch { /* tenta de novo no próximo ciclo */ }
    }, 4000);
    return () => clearInterval(t);
  }, [conexaoId, conectado, qc]);

  const [importando, setImportando] = useState<string | null>(null);
  const importar = async (id: string, retomar = false) => {
    setImportando(id);
    const aviso = toast.loading("Importando conversas…");
    try {
      let offset: number | null | undefined;
      let mensagemOffset: number | undefined;
      let conversas = 0;
      let mensagens = 0;
      while (offset !== null) {
        const r: { conversas: number; mensagens: number; proximo: number | null; mensagem_offset: number } = await whatsapp("importar", { conexao_id: id, offset, mensagem_offset: mensagemOffset, retomar });
        conversas += r.conversas;
        mensagens += r.mensagens;
        offset = r.proximo;
        mensagemOffset = r.mensagem_offset;
        toast.loading(`Importando conversas… ${conversas} até agora`, { id: aviso });
        void qc.invalidateQueries();
      }
      toast.success(`${conversas} conversas percorridas e ${mensagens} mensagens processadas. A busca das mensagens antigas continua pelos lotes do celular. Isso ainda não confirma histórico completo; mantenha o celular conectado.`, { id: aviso, duration: 12000 });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível importar as conversas.", { id: aviso, duration: 8000 });
    } finally {
      setImportando(null);
    }
  };
  // Número conectado que ainda não teve o histórico importado: importa sozinho ao abrir o admin (no máximo 1x a cada 30 min).
  useEffect(() => {
    const pendente = d.conexoes.find((c) => c.canal === "whatsapp" && c.status === "conectado" && !c.historico_importado_em);
    if (!pendente || importando) return;
    const chave = `historico-${pendente.id}`;
    try {
      const ultima = Number(localStorage.getItem(chave) || 0);
      if (Date.now() - ultima < 30 * 60 * 1000) return;
      localStorage.setItem(chave, String(Date.now()));
    } catch { /* sem armazenamento local: importa mesmo assim */ }
    void importar(pendente.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.conexoes]);
  const reconectar = async (id: string) => {
    setAberto(true); setConexaoId(id); setConectado(false); setQrcode(null);
    await novoQr(id);
  };
  const desconectar = async (id: string) => {
    try { await whatsapp("desconectar", { conexao_id: id }); toast.success("Número desconectado"); void qc.invalidateQueries(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível desconectar."); }
  };

  const imagemQr = qrcode ? (qrcode.startsWith("data:") ? qrcode : `data:image/png;base64,${qrcode}`) : null;

  return (
    <Bloco icon={Smartphone} titulo="Números de WhatsApp" acao={<Button size="sm" onClick={() => setAberto(true)}><Plus />Criar conexão</Button>}>
      <div className="space-y-2">
        {!d.conexoes.some((c) => c.canal === "whatsapp") && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhum número conectado.</p>}
        {d.conexoes.filter((c) => c.canal === "whatsapp").map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2.5 text-sm">
            <CanalSelo canal="whatsapp" />
            <div><div className="font-medium">{c.nome}</div><div className="text-xs text-muted-foreground">{c.identificador.startsWith("aguardando-") ? "Aguardando leitura do QR Code" : c.identificador}{c.atendente_fixo_id ? ` · fixo: ${d.atendentes.find((a) => a.id === c.atendente_fixo_id)?.nome ?? ""}` : ""}</div></div>
            <Status ok={c.status === "conectado"} />
            {c.status === "conectado" && <HistoricoWhatsApp conexaoId={c.id} />}
            {c.status === "conectado"
              ? <>
                  <Button size="sm" variant="outline" disabled={importando === c.id} onClick={() => void importar(c.id, true)}>{importando === c.id ? "Importando…" : "Importar conversas"}</Button>
                  <Button size="sm" variant="outline" onClick={() => void desconectar(c.id)}>Desconectar</Button>
                </>
              : <Button size="sm" variant="outline" onClick={() => void reconectar(c.id)}><QrCode />Ler QR Code</Button>}
            <ExcluirConexao id={c.id} canal="whatsapp" nome={`${c.nome} (${c.identificador.startsWith("aguardando-") ? "sem número" : c.identificador})`} />
          </div>
        ))}
      </div>
      <Dialog open={aberto} onOpenChange={(v) => (v ? setAberto(true) : fechar())}>
        <DialogContent>
          <DialogHeader><DialogTitle>{conexaoId ? "Leia o QR Code" : "Nova conexão de WhatsApp"}</DialogTitle></DialogHeader>
          {!conexaoId && (
            <Input placeholder="Nome da conexão, ex.: Loja 1" value={nome} onChange={(e) => setNome(e.target.value)} />
          )}
          {conexaoId && (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-6">
              {conectado ? (
                <p className="text-center text-sm font-medium text-success">Número conectado. As conversas começam a entrar no atendimento.</p>
              ) : imagemQr ? (
                <img src={imagemQr} alt="QR Code para conectar o WhatsApp" className="size-56" />
              ) : (
                <p className="text-sm text-muted-foreground">Gerando QR Code…</p>
              )}
              {!conectado && (
                <>
                  <p className="text-center text-xs text-muted-foreground">No celular, abra o WhatsApp &gt; Aparelhos conectados &gt; Conectar aparelho e aponte para o QR Code. Ele se atualiza sozinho.</p>
                  <Button size="sm" variant="outline" onClick={() => void novoQr(conexaoId)}>Gerar novo QR Code</Button>
                </>
              )}
            </div>
          )}
          <DialogFooter>
            {!conexaoId
              ? <Button onClick={() => void criar()} disabled={carregando}>{carregando ? "Criando…" : "Criar e gerar QR Code"}</Button>
              : <Button onClick={fechar}>{conectado ? "Concluir" : "Fechar"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Bloco>
  );
}

function HistoricoWhatsApp({ conexaoId }: { conexaoId: string }) {
  const consulta = useQuery({
    queryKey: ["historico-whatsapp", conexaoId],
    queryFn: () => whatsapp<{ pedidos: Record<string, number> }>("historico_status", { conexao_id: conexaoId }),
    refetchInterval: (query) => (query.state.data?.pedidos["aguardando"] || 0) > 0 ? 30000 : false,
  });
  if (consulta.isError) return <p className="w-full text-xs text-destructive">Não foi possível consultar o progresso do histórico.</p>;
  const p = consulta.data?.pedidos;
  if (!p) return null;
  return <p className="w-full text-xs text-muted-foreground" role="status">
    Histórico: {p["completo"] || 0} pedidos completos · {p["aguardando"] || 0} aguardando · {(p["parcial"] || 0) + (p["inconclusivo"] || 0)} parciais/inconclusivos.
    {" "}Um pedido completo não garante que todas as conversas foram recuperadas. Use Importar conversas para retomar a varredura.
  </p>;
}

// Mercado Pago: conexão em um clique (OAuth) pela função atendimento-mercadopago.
function MercadoPago() {
  const status = useQuery({ queryKey: ["mp-status"], queryFn: () => mercadoPago<{ conectado: boolean }>("status") });
  const [indo, setIndo] = useState(false);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("mp");
    if (p === "conectado") toast.success("Mercado Pago conectado");
    if (p === "erro") toast.error("Não foi possível conectar o Mercado Pago. Tente de novo.");
  }, []);
  const conectar = async () => {
    setIndo(true);
    try {
      const r = await mercadoPago<{ url: string }>("auth_url");
      window.location.href = r.url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível iniciar a conexão.");
      setIndo(false);
    }
  };
  return (
    <Bloco icon={CreditCard} titulo="Mercado Pago">
      <p className="text-sm text-muted-foreground">Gere links de pagamento direto no chat e confirme pagamentos automaticamente.</p>
      {status.data?.conectado
        ? <div className="mt-3 flex items-center rounded-lg border p-2.5 text-sm">Conta do Mercado Pago conectada<Status ok /></div>
        : <Button className="mt-3 w-full" disabled={indo || status.isLoading} onClick={() => void conectar()}>{indo ? "Abrindo o Mercado Pago…" : "Conectar Mercado Pago"}</Button>}
      {status.data?.conectado && <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => void conectar()}>Reconectar</Button>}
    </Bloco>
  );
}

function Horario({ d }: { d: D }) {
  const qc = useQueryClient();
  const [horarios, setHorarios] = useState(d.horarios);
  const [novo, setNovo] = useState("");
  const [prazo, setPrazo] = useState(d.config.prazoEnvioDias);
  const [salvando, setSalvando] = useState(false);
  const dias = Array.from({ length: 7 }, (_, dia) => horarios.find((h) => h.dia_semana === dia) ?? { dia_semana: dia, abre: null, fecha: null });
  const mudar = (dia: number, campo: "abre" | "fecha", valor: string | null) => setHorarios((atual) => {
    const existe = atual.some((h) => h.dia_semana === dia);
    return existe ? atual.map((h) => h.dia_semana === dia ? { ...h, [campo]: valor } : h) : [...atual, { dia_semana: dia, abre: campo === "abre" ? valor : null, fecha: campo === "fecha" ? valor : null }];
  });
  const salvar = async () => {
    setSalvando(true);
    try {
      await Promise.all(dias.map((h) => salvarHorarioComercial(h)));
      await salvarConfig("prazo_envio_dias_uteis", prazo);
      await qc.invalidateQueries({ queryKey: ["admin"] });
      toast.success("Horários e prazo salvos");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setSalvando(false); }
  };
  return (
    <Bloco icon={Clock} titulo="Horário comercial" acao={<Button size="sm" variant="outline" disabled={salvando} onClick={() => void salvar()}>Salvar</Button>}>
      <div className="space-y-1.5">
        {dias.map((h) => (
          <div key={h.dia_semana} className="flex items-center gap-2 text-sm">
            <span className="w-20">{DIAS[h.dia_semana]}</span>
            <Switch checked={!!h.abre} onCheckedChange={(ativo) => setHorarios((atual) => atual.some((x) => x.dia_semana === h.dia_semana) ? atual.map((x) => x.dia_semana === h.dia_semana ? { ...x, abre: ativo ? "09:00" : null, fecha: ativo ? (x.fecha ?? "18:00") : null } : x) : [...atual, { dia_semana: h.dia_semana, abre: ativo ? "09:00" : null, fecha: ativo ? "18:00" : null }])} aria-label={`Ativar ${DIAS[h.dia_semana]}`} />
            <Input type="time" disabled={!h.abre} value={h.abre?.slice(0, 5) ?? "09:00"} onChange={(e) => mudar(h.dia_semana, "abre", e.target.value)} className="h-8 w-28" /><span className="text-muted-foreground">às</span>
            <Input type="time" disabled={!h.abre} value={h.fecha?.slice(0, 5) ?? "18:00"} onChange={(e) => mudar(h.dia_semana, "fecha", e.target.value)} className="h-8 w-28" />
          </div>
        ))}
      </div>
      <Linha rotulo="Prazo de envio (dias úteis)"><Input type="number" min={0} className="w-20" value={prazo} onChange={(e) => setPrazo(Number(e.target.value))} /></Linha>
      <div className="mt-3 text-sm font-medium">Feriados</div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {d.feriados.map((f) => <span key={f.data} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">{new Date(`${f.data}T12:00:00`).toLocaleDateString("pt-BR")}<button onClick={async () => { try { await removerFeriado(f.data); await qc.invalidateQueries({ queryKey: ["admin"] }); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível remover."); } }} aria-label="Remover feriado"><Trash2 className="size-3" /></button></span>)}
        {!d.feriados.length && <span className="text-xs text-muted-foreground">Nenhum feriado cadastrado.</span>}
      </div>
      <div className="mt-2 flex gap-2"><Input type="date" value={novo} onChange={(e) => setNovo(e.target.value)} className="h-8" /><Button size="sm" variant="outline" disabled={!novo} onClick={async () => { try { await adicionarFeriado(novo); setNovo(""); await qc.invalidateQueries({ queryKey: ["admin"] }); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível adicionar."); } }}>Adicionar</Button></div>
    </Bloco>
  );
}

function ForaHorario({ d }: { d: D }) {
  const qc = useQueryClient();
  const [ativo, setAtivo] = useState(d.config.foraHorario.ativo);
  const [mensagem, setMensagem] = useState(d.config.foraHorario.mensagem);
  const salvar = async () => {
    try {
      await salvarConfig("fora_do_horario", { ativa: ativo, mensagem, usar_horario_comercial: true });
      await qc.invalidateQueries({ queryKey: ["admin"] }); toast.success("Resposta fora do horário salva");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); }
  };
  return (
    <Bloco icon={MoonStar} titulo="Resposta fora do horário" acao={<Switch checked={ativo} onCheckedChange={setAtivo} aria-label="Ativar resposta fora do horário" />}>
      <textarea disabled={!ativo} value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={4} className="w-full rounded-md border bg-card p-2 text-sm disabled:opacity-50" />
      <p className="mt-1 text-xs text-muted-foreground">Enviada fora dos dias e horários definidos em Horário comercial e nos feriados.</p>
      <Button size="sm" variant="outline" className="mt-2" disabled={!mensagem.trim()} onClick={() => void salvar()}>Salvar mensagem</Button>
    </Bloco>
  );
}

function Aguardando({ d }: { d: D }) {
  const qc = useQueryClient();
  const [lembrete, setLembrete] = useState(d.config.aguardandoCliente.lembreteDias);
  const [finalizar, setFinalizar] = useState(d.config.aguardandoCliente.finalizarDias);
  const salvar = async () => {
    try {
      await Promise.all([salvarConfig("aguardando_cliente_lembrete_dias", lembrete), salvarConfig("aguardando_cliente_finalizar_dias", finalizar)]);
      await qc.invalidateQueries({ queryKey: ["admin"] }); toast.success("Prazos de aguardando cliente salvos");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); }
  };
  return <Bloco icon={CalendarClock} titulo="Aguardando cliente" acao={<Button size="sm" variant="outline" onClick={() => void salvar()}>Salvar</Button>}>
    <Linha rotulo="Enviar lembrete após"><Input type="number" min={1} className="w-20" value={lembrete} onChange={(e) => setLembrete(Number(e.target.value))} /> dias</Linha>
    <textarea value={d.config.aguardandoCliente.lembreteMensagem} readOnly rows={2} className="mt-2 w-full rounded-md border bg-muted p-2 text-sm" />
    <Linha rotulo="Finalizar sozinha após"><Input type="number" min={1} className="w-20" value={finalizar} onChange={(e) => setFinalizar(Number(e.target.value))} /> dias</Linha>
  </Bloco>;
}

function Alerta({ d }: { d: D }) {
  const qc = useQueryClient();
  const [horas, setHoras] = useState(d.config.alertaHoras);
  return <Bloco icon={Bell} titulo="Alerta sem resposta" acao={<Button size="sm" variant="outline" onClick={async () => { try { await salvarConfig("alerta_sem_resposta_horas", horas); await qc.invalidateQueries({ queryKey: ["admin"] }); toast.success("Alerta salvo"); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); } }}>Salvar</Button>}>
    <Linha rotulo="Mostrar alerta vermelho após"><Input type="number" min={1} className="w-20" value={horas} onChange={(e) => setHoras(Number(e.target.value))} /> horas</Linha>
    <p className="mt-2 text-xs text-muted-foreground">A conversa ganha a marca de espera e entra no filtro de alertas.</p>
  </Bloco>;
}

function Vip({ d }: { d: D }) {
  const qc = useQueryClient();
  const [pedidos, setPedidos] = useState(d.vip.pedidosMin);
  const [gasto, setGasto] = useState(d.vip.gastoMin);
  return <Bloco icon={Crown} titulo="Cliente VIP" acao={<Button size="sm" variant="outline" onClick={async () => { try { await salvarConfig("vip_criterio", { pedidos_minimos: pedidos, gasto_minimo: gasto }); await qc.invalidateQueries({ queryKey: ["admin"] }); toast.success("Critério VIP salvo"); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); } }}>Salvar</Button>}>
    <Linha rotulo="Pedidos a partir de"><Input type="number" min={0} className="w-20" value={pedidos} onChange={(e) => setPedidos(Number(e.target.value))} /></Linha>
    <Linha rotulo="ou total gasto a partir de (R$)"><Input type="number" min={0} className="w-28" value={gasto} onChange={(e) => setGasto(Number(e.target.value))} /></Linha>
  </Bloco>;
}

function RespostasRapidas() {
  const qc = useQueryClient();
  const { data = [] } = useQuery({ queryKey: ["respostas"], queryFn: listRespostasRapidas });
  const [edit, setEdit] = useState<{ r: RespostaRapida; antigo?: string } | null>(null);
  const salvar = async () => {
    if (!edit) return;
    const atalho = edit.r.atalho.startsWith("/") ? edit.r.atalho : `/${edit.r.atalho}`;
    try {
      await salvarRespostaRapida({ ...edit.r, atalho }, edit.antigo);
      void qc.invalidateQueries({ queryKey: ["respostas"] }); setEdit(null); toast.success("Resposta rápida salva");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); }
  };
  return (
    <Bloco icon={MessageSquareReply} titulo="Respostas rápidas" acao={<Button size="sm" variant="outline" onClick={() => setEdit({ r: { id: "", atalho: "/", texto: "", ativo: true } })}><Plus />Nova</Button>}>
      <ul className="divide-y text-sm">
        {data.map((r) => (
          <li key={r.id} className="flex items-start gap-2 py-2">
            <span className="w-20 shrink-0 font-semibold text-primary">{r.atalho}</span>
            <span className="line-clamp-2 flex-1 text-muted-foreground">{r.texto}</span>
            <button onClick={() => setEdit({ r, antigo: r.id })} aria-label="Editar"><Pencil className="size-4 text-muted-foreground" /></button>
            <button onClick={async () => { try { await excluirRespostaRapida(r.id); void qc.invalidateQueries({ queryKey: ["respostas"] }); toast.success("Resposta rápida excluída"); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível excluir."); } }} aria-label="Excluir"><Trash2 className="size-4 text-destructive" /></button>
          </li>
        ))}
      </ul>
      {!data.length && <p className="py-3 text-center text-xs text-muted-foreground">Nenhuma resposta rápida cadastrada.</p>}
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
  const upd = async (id: string, p: Parameters<typeof atualizarConhecimento>[1]) => { try { await atualizarConhecimento(id, p); void qc.invalidateQueries({ queryKey: ["admin"] }); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível atualizar."); } };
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
      {!d.conhecimento.length && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhum conhecimento para revisar.</p>}
    </Bloco>
  );
}

function Fluxos({ d }: { d: D }) {
  const qc = useQueryClient();
  const atualizar = async (acao: () => Promise<void>, sucesso: string) => {
    try { await acao(); await qc.invalidateQueries({ queryKey: ["admin"] }); toast.success(sucesso); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); }
  };
  const novoFluxo = () => {
    const nome = window.prompt("Nome do fluxo");
    if (!nome?.trim()) return;
    const gatilho = window.prompt("Gatilho do fluxo", "Marcação adicionada") ?? "";
    void atualizar(() => criarFluxo(nome.trim(), gatilho.trim()), "Fluxo criado");
  };
  const novaEtapa = (fluxoId: string, ordem: number) => {
    const espera = window.prompt("Espera em minutos", "60");
    if (!espera) return;
    const mensagem = window.prompt("Mensagem da etapa", "Oi, {nome_cliente}!");
    if (!mensagem?.trim()) return;
    void atualizar(() => adicionarEtapaFluxo(fluxoId, ordem, Number(espera), mensagem.trim()), "Etapa adicionada");
  };
  return (
    <Bloco icon={Workflow} titulo="Retornos automáticos" acao={<Button size="sm" variant="outline" onClick={novoFluxo}><Plus />Novo fluxo</Button>}>
      <p className="mb-2 text-xs text-muted-foreground">Param automaticamente se o cliente responder ou pagar. Variáveis: {"{nome_cliente} {atendente} {produto} {link_pagamento} {valor}"}</p>
      <div className="space-y-3">
        {d.fluxos.map((f) => (
          <div key={f.id} className="rounded-lg border p-2.5">
            <div className="flex items-center gap-2 text-sm"><span className="font-semibold">{f.nome}</span><Switch className="ml-auto" checked={f.ativo} onCheckedChange={(ativo) => void atualizar(() => salvarFluxoAtivo(f.id, ativo), "Fluxo atualizado")} aria-label={`Ativar ${f.nome}`} /></div>
            <div className="text-xs text-muted-foreground">Gatilho: {f.gatilho}</div>
            <ol className="mt-2 space-y-1.5 border-l-2 border-accent pl-3">
              {f.etapas.map((e) => (
                <li key={e.id} className="text-xs"><span className="inline-flex items-center gap-1 font-medium"><Timer className="size-3" />Esperar {e.espera_horas}h{e.so_em_horario_comercial ? " · horário comercial" : ""}</span><p className="text-muted-foreground">{e.mensagem}</p></li>
              ))}
            </ol>
            <button onClick={() => novaEtapa(f.id, f.etapas.length + 1)} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary"><Plus className="size-3" />Adicionar etapa</button>
          </div>
        ))}
        {!d.fluxos.length && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhum retorno automático cadastrado.</p>}
      </div>
    </Bloco>
  );
}

function Pesquisa({ d }: { d: D }) {
  const qc = useQueryClient();
  const [ver, setVer] = useState(false);
  const pesquisa = d.pesquisas[0];
  const [horas, setHoras] = useState(d.config.pesquisaHorasApos);
  const rs = d.respostasPesquisa;
  const media = rs.length ? rs.reduce((s, r) => s + r.nota, 0) / rs.length : 0;
  const pctCompra = rs.length ? Math.round((rs.filter((r) => r.comprou).length / rs.length) * 100) : 0;
  const top = (lista: string[]) => Object.entries(lista.reduce<Record<string, number>>((a, m) => ({ ...a, [m]: (a[m] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "-";
  const executar = async (acao: () => Promise<void>, sucesso: string) => {
    try { await acao(); await qc.invalidateQueries({ queryKey: ["admin"] }); toast.success(sucesso); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); }
  };
  const novaPergunta = () => {
    if (!pesquisa) return;
    const texto = window.prompt("Texto da nova pergunta");
    if (texto?.trim()) void executar(() => adicionarPerguntaPesquisa(pesquisa.id, d.perguntas.length + 1, texto.trim()), "Pergunta adicionada");
  };
  return (
    <Bloco icon={Star} titulo="Pesquisa de satisfação" className="lg:col-span-2" acao={pesquisa ? <Switch checked={pesquisa.ativa} onCheckedChange={(ativa) => void executar(() => salvarPesquisa(pesquisa.id, { ativa }), "Pesquisa atualizada")} aria-label="Ativar pesquisa" /> : undefined}>
      {!pesquisa ? <div className="rounded-lg border border-dashed p-6 text-center"><p className="text-sm text-muted-foreground">Nenhuma pesquisa cadastrada.</p><Button size="sm" className="mt-3" onClick={() => void executar(criarPesquisa, "Pesquisa criada")}><Plus />Criar pesquisa</Button></div> : <>
        <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">Enviar <Input type="number" min={0.5} step={0.5} className="h-8 w-20" value={horas} onChange={(e) => setHoras(Number(e.target.value))} /> horas após finalizar <Button size="sm" variant="outline" onClick={() => void executar(() => salvarPesquisa(pesquisa.id, { enviar_apos_minutos: Math.round(horas * 60) }), "Tempo de envio salvo")}>Salvar</Button></div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1 text-sm font-medium">Perguntas</div>
            <ol className="space-y-1.5">
              {d.perguntas.map((p, i) => (
                <li key={p.id} className={cn("rounded-lg border p-2 text-sm", p.mostrar_se_pergunta_id && "ml-5 border-dashed")}>
                  {p.mostrar_se_pergunta_id && <div className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-info"><GitBranch className="size-3" />Se "{d.perguntas.find((x) => x.id === p.mostrar_se_pergunta_id)?.texto}" = {p.mostrar_se_resposta}</div>}
                  <div className="flex items-center gap-2"><span className="text-muted-foreground">{i + 1}.</span><span className="flex-1">{p.texto}</span>
                    <span className="rounded bg-muted px-1.5 text-[10px]">{{ nota_1_5: "Nota 1-5", sim_nao: "Sim/Não", escolha: "Escolha", texto: "Texto" }[p.tipo]}</span></div>
                  {p.opcoes && <div className="mt-1 text-xs text-muted-foreground">{p.opcoes.join(" · ")}</div>}
                </li>
              ))}
              {!d.perguntas.length && <li className="rounded-lg border border-dashed p-3 text-center text-xs text-muted-foreground">Nenhuma pergunta ainda.</li>}
            </ol>
            <Button size="sm" variant="outline" className="mt-2" onClick={novaPergunta}><Plus />Pergunta</Button>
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
      </>}
      <Dialog open={ver} onOpenChange={setVer}>
        <DialogContent>
          <DialogHeader><DialogTitle>Respostas da pesquisa</DialogTitle></DialogHeader>
          <ul className="divide-y text-sm">
            {rs.map((r) => <li key={r.id} className="py-2"><div className="flex justify-between"><span className="font-medium">{d.atendentes.find((a) => a.id === r.atendente_id)?.nome ?? "Sem atendente"}</span><span>Nota {r.nota}</span></div>
              <div className="text-xs text-muted-foreground">{r.comprou ? "Comprou" : "Não comprou"} · {r.motivo}{r.comentario ? ` · "${r.comentario}"` : ""}</div></li>)}
            {!rs.length && <li className="py-6 text-center text-muted-foreground">Nenhuma resposta recebida.</li>}
          </ul>
        </DialogContent>
      </Dialog>
    </Bloco>
  );
}

function Equipe({ d }: { d: D }) {
  const { user } = useAuth();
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
      {!d.atendentes.length && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhum atendente cadastrado.</p>}
      <div className="mt-3 text-sm font-medium">Transferir em massa</div>
      <div className="mt-1 flex items-center gap-2">
        <select value={de} onChange={(e) => setDe(e.target.value)} className="h-9 flex-1 rounded-md border bg-card px-2 text-sm" aria-label="De"><option value="">De...</option>{d.atendentes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select>
        <ArrowRightLeft className="size-4 shrink-0 text-muted-foreground" />
        <select value={para} onChange={(e) => setPara(e.target.value)} className="h-9 flex-1 rounded-md border bg-card px-2 text-sm" aria-label="Para"><option value="">Para...</option>{d.atendentes.filter((a) => a.id !== de).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select>
      </div>
      <Button size="sm" className="mt-2 w-full" disabled={!de || !para || !user} onClick={async () => { if (!user) return; try { const n = await transferirEmMassa(de, para, user.id); void qc.invalidateQueries(); toast.success(`${n} conversas transferidas`); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível transferir."); } }}>Transferir conversas abertas</Button>
      <div className="mt-3 space-y-2">
        {regras.map(([t, v]) => <label key={t} className="flex items-center justify-between gap-2 text-sm"><span>{t}</span><Switch checked={v} disabled /></label>)}
      </div>
    </Bloco>
  );
}

function Integracoes() {
  const shop = useQuery({ queryKey: ["shopify-status"], queryFn: statusShopify, retry: false, staleTime: 60 * 1000 });
  return (
    <Bloco icon={Link2} titulo="Integrações">
      <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm">
        <div className="min-w-0">
          <div className="font-medium">Shopify</div>
          <div className="truncate text-xs text-muted-foreground">
            {shop.isLoading ? "Verificando..." : shop.data ? `${shop.data.loja} · ${shop.data.dominio}` : shop.error instanceof Error ? shop.error.message : "Sem resposta"}
          </div>
        </div>
        <Status ok={!!shop.data} />
      </div>
      <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm">
        <div><div className="font-medium">CRM Mania de Mulher</div><div className="text-xs text-muted-foreground">O CRM fica em outro banco de dados; falta liberar o acesso a ele.</div></div>
        <Status ok={false} />
      </div>
    </Bloco>
  );
}

// Instagram: login do Instagram (OAuth) pela função atendimento-instagram; os directs chegam pelo webhook do Cartzy, que repassa.
function InstagramAcoes({ temConexao, conexoes }: { temConexao: boolean; conexoes: string[] }) {
  const qc = useQueryClient();
  const [indo, setIndo] = useState(false);
  const [importando, setImportando] = useState(false);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("ig");
    if (p === "conectado") toast.success("Instagram conectado. Clique em Importar conversas para trazer os directs.");
    if (p === "erro") toast.error("Não foi possível conectar o Instagram. Tente de novo.");
  }, []);
  const conectar = async () => {
    setIndo(true);
    try {
      const r = await instagram<{ url: string }>("auth_url");
      window.location.href = r.url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir o login do Instagram.");
      setIndo(false);
    }
  };
  const importar = async () => {
    setImportando(true);
    const aviso = toast.loading("Importando directs…");
    try {
      let conversas = 0, mensagens = 0;
      for (const id of conexoes) {
        let proxima: string | null = null;
        do {
          const r: { conversas: number; mensagens: number; proxima: string | null } = await instagram("importar", { conexao_id: id, proxima });
          conversas += r.conversas; mensagens += r.mensagens; proxima = r.proxima;
          toast.loading(`Importando directs… ${conversas} conversas`, { id: aviso });
          void qc.invalidateQueries();
        } while (proxima);
      }
      toast.success(`${conversas} conversas e ${mensagens} mensagens do Instagram importadas`, { id: aviso });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível importar os directs.", { id: aviso });
    } finally {
      setImportando(false);
    }
  };
  return (
    <div className="mt-3 grid gap-2">
      {temConexao && <Button variant="outline" className="w-full" disabled={importando} onClick={() => void importar()}>{importando ? "Importando…" : "Importar conversas"}</Button>}
      <Button variant="outline" className="w-full" disabled={indo} onClick={() => void conectar()}><Instagram />{indo ? "Abrindo o Instagram…" : temConexao ? "Reconectar Instagram" : "Conectar Instagram"}</Button>
    </div>
  );
}

// Exclui o número ou a conta do Instagram e apaga todas as conversas dela (pede confirmação).
function ExcluirConexao({ id, canal, nome }: { id: string; canal: "whatsapp" | "instagram"; nome: string }) {
  const qc = useQueryClient();
  const [apagando, setApagando] = useState(false);
  const excluir = async () => {
    setApagando(true);
    const aviso = toast.loading("Excluindo e apagando as conversas…");
    try {
      const r = canal === "whatsapp"
        ? await whatsapp<{ conversas: number }>("excluir", { conexao_id: id })
        : await instagram<{ conversas: number }>("excluir", { conexao_id: id });
      toast.success(`${canal === "whatsapp" ? "Número excluído" : "Instagram excluído"}. ${r.conversas} conversas apagadas.`, { id: aviso });
      void qc.invalidateQueries();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível excluir.", { id: aviso });
    } finally {
      setApagando(false);
    }
  };
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={apagando} className="text-destructive hover:text-destructive">{apagando ? "Excluindo…" : "Excluir"}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir {canal === "whatsapp" ? "o número" : "a conta do Instagram"} {nome}?</AlertDialogTitle>
          <AlertDialogDescription>
            Isso apaga de vez todas as conversas, mensagens, atendimentos, áudios, fotos e vídeos {canal === "whatsapp" ? "deste número" : "desta conta"} no atendimento. Não dá para desfazer.
            {canal === "whatsapp" ? " O número também é desligado e para de receber mensagens aqui." : " Para usar o Instagram de novo, será preciso conectar outra vez."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => void excluir()}>Excluir e apagar conversas</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
