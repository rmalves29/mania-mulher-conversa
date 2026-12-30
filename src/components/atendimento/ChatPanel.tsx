import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft, CheckCheck, CheckCircle2, Clock, CreditCard, FileText, Film, Image as ImageIcon, Images, Link2, Mic, Package,
  Download, Loader2, Paperclip, Play, Plus, Trash2, RefreshCw, Send, Smartphone, Sparkles, Square, Tag, Truck, History,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  agendarMensagem, alternarMarcacao, enviarMensagem, enviarMidia, finalizarConversa, linkMidia, produtosShopify, mercadoPago, transferirConversa,
  type Atendente, type Marcacao, type Mensagem, type RespostaRapida,
} from "@/lib/data";
import { brl, dataCurta, diffMin, hora } from "@/lib/data/tempo";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { CanalSelo, Foto, Vip } from "./ui";
import type { getConversa } from "@/lib/data";

export type Detalhe = NonNullable<Awaited<ReturnType<typeof getConversa>>>;


export function ChatPanel({ d, user, atendentes, marcacoes, respostas }: {
  d: Detalhe; user: Atendente; atendentes: Atendente[]; marcacoes: Marcacao[]; respostas: RespostaRapida[];
}) {
  const qc = useQueryClient();
  const atualizar = () => { void qc.invalidateQueries({ queryKey: ["conversas"] }); void qc.invalidateQueries({ queryKey: ["conversa", d.conversa.id] }); };
  const [aba, setAba] = useState<"mensagem" | "nota">("mensagem");
  const [texto, setTexto] = useState("");
  const [gravando, setGravando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const gravadorRef = useRef<MediaRecorder | null>(null);
  const pedacosRef = useRef<Blob[]>([]);
  const descartarRef = useRef(false);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [tipoAnexo, setTipoAnexo] = useState<"imagem" | "video" | "documento">("imagem");
  const [dialogo, setDialogo] = useState<null | "transferir" | "finalizar" | "agendar" | "produto" | "mp">(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nomeCliente = d.contato.nome.split(" ")[0] ?? d.contato.nome;
  const variaveis = (t: string) => t.replaceAll("{nome_cliente}", nomeCliente).replaceAll("{atendente}", user.nome.split(" ")[0] ?? user.nome);

  useEffect(() => { fimRef.current?.scrollIntoView({ block: "end" }); }, [d.mensagens.length, d.conversa.id]);
  useEffect(() => { setTexto(""); setAba("mensagem"); }, [d.conversa.id]);

  const enviar = useMutation({
    mutationFn: (v: { texto: string; nota: boolean; tipo?: Mensagem["tipo"] }) => enviarMensagem(d.conversa.id, user, v.texto, v.nota, v.tipo ?? "texto"),
    onSuccess: atualizar,
    onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível concluir a ação."),
  });
  const enviarArquivo = useMutation({
    mutationFn: (v: { arquivo: Blob; tipo: "audio" | "imagem" | "video" | "documento"; nome?: string }) => enviarMidia(d.conversa.id, user, v.arquivo, v.tipo, v.nome),
    onSuccess: atualizar,
    onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível enviar o arquivo."),
  });

  useEffect(() => {
    if (!gravando) return;
    const t = setInterval(() => setSegundos((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [gravando]);
  // Troca de conversa no meio da gravação: descarta
  useEffect(() => () => { descartarRef.current = true; gravadorRef.current?.state === "recording" && gravadorRef.current.stop(); }, [d.conversa.id]);

  const iniciarGravacao = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Este navegador não grava áudio. Use o Chrome ou o Edge atualizados.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const formato = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4"].find((f) => MediaRecorder.isTypeSupported(f));
      const rec = new MediaRecorder(stream, formato ? { mimeType: formato } : undefined);
      pedacosRef.current = [];
      descartarRef.current = false;
      rec.ondataavailable = (e) => { if (e.data.size) pedacosRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setGravando(false);
        if (descartarRef.current || !pedacosRef.current.length) return;
        const audio = new Blob(pedacosRef.current, { type: rec.mimeType || "audio/webm" });
        enviarArquivo.mutate({ arquivo: audio, tipo: "audio" });
      };
      rec.start();
      gravadorRef.current = rec;
      setSegundos(0);
      setGravando(true);
    } catch {
      toast.error("Não consegui acessar o microfone. Libere o microfone para este site no navegador.");
    }
  };
  const pararGravacao = (descartar: boolean) => {
    descartarRef.current = descartar;
    gravadorRef.current?.stop();
  };
  const escolherArquivo = (tipo: "imagem" | "video" | "documento") => {
    setTipoAnexo(tipo);
    if (arquivoRef.current) {
      arquivoRef.current.accept = tipo === "imagem" ? "image/*" : tipo === "video" ? "video/*" : "*/*";
      arquivoRef.current.click();
    }
  };

  const submeter = () => {
    const t = texto.trim();
    if (!t) return;
    enviar.mutate({ texto: t, nota: aba === "nota" });
    setTexto("");
  };
  const inserir = (t: string) => { setTexto(variaveis(t)); inputRef.current?.focus(); };
  const resposta = (atalho: string) => respostas.find((r) => r.atalho === atalho)?.texto ?? "";
  const barra = texto.startsWith("/") && aba === "mensagem";
  const filtradas = respostas.filter((r) => r.atalho.startsWith(texto.split(" ")[0] ?? ""));
  const tagsAtuais = new Set(d.marcacoes.map((m) => m.id));

  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b bg-card px-4">
        <Foto nome={d.contato.nome} url={d.contato.foto_url} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold">{d.contato.nome}</span>
            {d.contato.vip && <Vip />}
          </div>
          <div className="flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs text-muted-foreground">
            <CanalSelo canal={d.conexao.canal} />
            <span>{d.conexao.canal === "whatsapp" ? "WhatsApp" : "Instagram"} · {d.conexao.nome}</span>
            <span>·</span><span>{d.contato.telefone ?? d.contato.instagram_usuario}</span>
            <span>·</span><span>Atendente: {d.atendente?.nome ?? "não atribuída"}</span>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => setDialogo("transferir")}><ArrowRightLeft />Transferir</Button>
        <Popover>
          <PopoverTrigger asChild><Button variant="outline" size="sm"><Tag />Marcar</Button></PopoverTrigger>
          <PopoverContent align="end" className="w-60 p-1">
            {marcacoes.map((m) => (
              <button key={m.id} onClick={async () => { await alternarMarcacao(d.conversa.id, m.id, user.id); atualizar(); }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: m.cor }} />
                <span className="flex-1 text-left">{m.nome}</span>
                {tagsAtuais.has(m.id) && <CheckCircle2 className="size-4 text-primary" />}
              </button>
            ))}
          </PopoverContent>
        </Popover>
        <Button size="sm" disabled={d.conversa.status === "finalizado"} onClick={() => setDialogo("finalizar")}><CheckCircle2 />Finalizar atendimento</Button>
      </div>

      <div className="flex-1 overflow-y-auto bg-chat px-[6%] py-4">
        {d.ultimoAtendimento && (
          <div className="mx-auto mb-4 max-w-2xl rounded-lg border bg-card p-3 text-sm shadow-xs">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-primary"><History className="size-3.5" />Resumo do último atendimento · {dataCurta(d.ultimoAtendimento.finalizado_em ?? d.ultimoAtendimento.iniciado_em)}</div>
            <p className="text-foreground/80">{d.ultimoAtendimento.resumo}</p>
            {d.ultimoAtendimento.comprou && <p className="mt-1 text-xs font-medium text-success">Comprou{d.ultimoAtendimento.valor_venda ? ` · ${brl(d.ultimoAtendimento.valor_venda)}` : ""}</p>}
          </div>
        )}
        <div className="space-y-1.5">
          {d.mensagens.map((m, i) => <Bolha key={m.id} m={m} anterior={d.mensagens.slice(0, i)} atendentes={atendentes} />)}
        </div>
        {d.sugestaoIA && d.conversa.status !== "finalizado" && (
          <div className="ml-auto mt-3 max-w-[70%] rounded-lg border border-info/40 bg-info-soft p-3 text-sm">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-info"><Sparkles className="size-3.5" />Sugestão da IA</div>
            <p>{d.sugestaoIA}</p>
            <div className="mt-2 flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => inserir(d.sugestaoIA ?? "")}>Editar</Button>
              <Button size="sm" className="bg-info text-primary-foreground hover:bg-info/90" onClick={() => enviar.mutate({ texto: d.sugestaoIA ?? "", nota: false })}><Send />Enviar</Button>
            </div>
          </div>
        )}
        <div ref={fimRef} />
      </div>

      <div className="shrink-0 border-t bg-card px-3 pb-2 pt-1.5">
        <div className="mb-1.5 flex gap-4 text-sm">
          {(["mensagem", "nota"] as const).map((a) => (
            <button key={a} onClick={() => setAba(a)} className={cn("border-b-2 pb-1 font-medium", aba === a ? (a === "nota" ? "border-note-border text-foreground" : "border-primary text-primary") : "border-transparent text-muted-foreground")}>
              {a === "mensagem" ? "Mensagem" : "Nota interna"}
            </button>
          ))}
        </div>
        <div className="relative flex items-center gap-1.5">
          {barra && filtradas.length > 0 && (
            <div className="absolute bottom-12 left-20 right-24 z-10 max-h-64 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg">
              <div className="px-2 py-1 text-[11px] font-semibold uppercase text-muted-foreground">Respostas rápidas</div>
              {filtradas.map((r) => (
                <button key={r.atalho} onClick={() => inserir(r.texto)} className="block w-full rounded px-2 py-1.5 text-left hover:bg-muted">
                  <span className="text-sm font-semibold text-primary">{r.atalho}</span>
                  <span className="ml-2 line-clamp-1 text-xs text-muted-foreground">{r.texto}</span>
                </button>
              ))}
            </div>
          )}
          <Popover>
            <PopoverTrigger asChild><button className="rounded-full p-2 text-muted-foreground hover:bg-muted" aria-label="Anexar"><Paperclip className="size-5" /></button></PopoverTrigger>
            <PopoverContent side="top" align="start" className="w-44 p-1">
              {[{ i: ImageIcon, n: "Foto", t: "imagem" as const }, { i: Film, n: "Vídeo", t: "video" as const }, { i: FileText, n: "Documento", t: "documento" as const }].map(({ i: I, n, t }) => (
                <button key={n} onClick={() => escolherArquivo(t)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted"><I className="size-4" />{n}</button>
              ))}
            </PopoverContent>
          </Popover>
          <input ref={arquivoRef} type="file" className="hidden" onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 50 * 1024 * 1024) { toast.error("Arquivo maior que 50 MB."); return; }
            const tipo = tipoAnexo === "documento" && f.type.startsWith("image/") ? "imagem" : tipoAnexo;
            enviarArquivo.mutate({ arquivo: f, tipo, nome: f.name });
          }} />
          <button onClick={() => toast("Galeria de mídias da loja aberta")} className="rounded-full p-2 text-muted-foreground hover:bg-muted" aria-label="Galeria"><Images className="size-5" /></button>
          {gravando ? (
            <div className="flex h-10 flex-1 items-center gap-2 rounded-lg bg-destructive/10 px-3 text-sm text-destructive">
              <span className="size-2 animate-pulse rounded-full bg-destructive" />Gravando áudio... {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, "0")}
              <button onClick={() => pararGravacao(true)} className="ml-auto rounded-full p-1 hover:bg-destructive/10" aria-label="Descartar áudio"><Trash2 className="size-4" /></button>
            </div>
          ) : (
            <input ref={inputRef} value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submeter(); }}
              placeholder={aba === "nota" ? "Escreva uma nota interna (só a equipe vê)" : "Digite uma mensagem ou / para respostas rápidas"}
              className={cn("h-10 min-w-0 flex-1 rounded-lg px-3 text-sm outline-hidden focus:ring-2 focus:ring-ring/30", aba === "nota" ? "border border-dashed border-note-border bg-note" : "bg-muted")} />
          )}
          {texto.trim() && !gravando ? (
            <button onClick={submeter} className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-label="Enviar"><Send className="size-4" /></button>
          ) : (
            <>
              <button onClick={() => setDialogo("agendar")} className="rounded-full p-2 text-muted-foreground hover:bg-muted" aria-label="Agendar mensagem"><Clock className="size-5" /></button>
              <button disabled={enviarArquivo.isPending} onClick={() => (gravando ? pararGravacao(false) : void iniciarGravacao())}
                className={cn("flex size-10 items-center justify-center rounded-full text-primary-foreground disabled:opacity-60", gravando ? "bg-destructive" : "bg-whatsapp")} aria-label={gravando ? "Parar e enviar áudio" : "Gravar áudio"}>
                {enviarArquivo.isPending ? <Loader2 className="size-4 animate-spin" /> : gravando ? <Send className="size-4" /> : <Mic className="size-5" />}
              </button>
            </>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Atalho icon={Truck} onClick={() => inserir(resposta("/rastreio"))}>Rastreio</Atalho>
          <Atalho icon={RefreshCw} onClick={() => inserir(resposta("/troca"))}>Troca</Atalho>
          <Atalho icon={CreditCard} onClick={() => inserir(resposta("/pix"))}>Pix</Atalho>
          <Atalho icon={Plus} onClick={() => setDialogo("produto")}>Produto da Shopify</Atalho>
          <Atalho icon={Link2} onClick={() => setDialogo("mp")}>Link Mercado Pago</Atalho>
          <Atalho icon={Package} onClick={async () => {
            const p = d.pagamentos[0];
            if (!p) { toast("Nenhum pagamento registrado nesta conversa"); return; }
            if (p.status === "pago") { toast.success(`Pagamento de ${brl(p.valor)} confirmado`); return; }
            try {
              const r = await mercadoPago<{ status: string }>("conferir", { pagamento_id: p.id });
              if (r.status === "pago") toast.success(`Pagamento de ${brl(p.valor)} confirmado`);
              else toast.warning(`Pagamento de ${brl(p.valor)} ainda ${r.status}`);
              atualizar();
            } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível conferir o pagamento."); }
          }}>Conferir pagamento</Atalho>
        </div>
      </div>

      <Dialogos dialogo={dialogo} fechar={() => setDialogo(null)} d={d} atendentes={atendentes} atualizar={atualizar} inserir={inserir} autor={user} />
    </section>
  );
}

function Atalho({ icon: I, children, onClick }: { icon: typeof Truck; children: string; onClick: () => void }) {
  return <button onClick={onClick} className="inline-flex items-center gap-1 rounded-md border bg-card px-2 py-1 text-xs font-medium text-foreground/80 hover:bg-muted"><I className="size-3.5" />{children}</button>;
}

function Bolha({ m, anterior, atendentes }: { m: Mensagem; anterior: Mensagem[]; atendentes: Atendente[] }) {
  if (m.direcao === "sistema") return <div className="text-center"><span className="rounded-md bg-card px-2 py-1 text-xs text-muted-foreground">{m.texto}</span></div>;
  const saida = m.direcao !== "cliente";
  const autor = atendentes.find((a) => a.id === m.autor_id);
  if (m.nota_interna) {
    return (
      <div className="ml-auto max-w-[70%] rounded-lg border border-dashed border-note-border bg-note px-3 py-2 text-sm">
        <div className="mb-0.5 text-[11px] font-semibold text-foreground/70">Nota interna · {autor?.nome ?? (m.direcao === "ia" ? "IA" : "Equipe")}</div>
        <p>{m.texto}</p>
        <div className="mt-0.5 text-right text-[10px] text-muted-foreground">{hora(m.enviada_em)}</div>
      </div>
    );
  }
  let respondido: number | null = null;
  if (saida) {
    const prev = anterior.filter((x) => !x.nota_interna);
    const ultima = prev[prev.length - 1];
    if (ultima?.direcao === "cliente") {
      let i = prev.length - 1;
      while (i > 0 && prev[i - 1]?.direcao === "cliente") i--;
      const primeira = prev[i];
      if (primeira) respondido = diffMin(primeira.enviada_em, m.enviada_em);
    }
  }
  return (
    <div className={cn("flex flex-col", saida ? "items-end" : "items-start")}>
      <div className={cn("max-w-[70%] rounded-2xl px-3.5 py-2 text-sm shadow-[0_1px_2px_rgba(15,42,32,0.07)]", saida ? "rounded-tr-md bg-bubble-out" : "rounded-tl-md bg-bubble-in")}>
        {m.direcao === "ia" && <div className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-info"><Sparkles className="size-3" />Resposta automática da IA</div>}
        {saida && autor && m.direcao === "atendente" && <div className="mb-0.5 text-[11px] font-semibold text-primary">{autor.nome}</div>}
        {!saida && m.autor_nome && <div className="mb-0.5 text-[11px] font-semibold text-emerald-700">~{m.autor_nome}</div>}
        {m.tipo !== "texto" && <Midia m={m} />}
        {m.texto && m.tipo !== "audio" && !/^\[(Foto|Vídeo|Documento|Figurinha)\]$/.test(m.texto) && !(m.tipo === "documento" && m.midia_url) && <p className="whitespace-pre-wrap break-words">{m.texto}</p>}
        {m.tipo === "audio" && m.transcricao && (
          <p className="mt-1 border-t border-foreground/10 pt-1 text-xs italic text-foreground/70"><span className="font-semibold not-italic">Transcrição: </span>{m.transcricao}</p>
        )}
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-muted-foreground">
          {m.origem === "celular" && <span className="mr-1 inline-flex items-center gap-0.5"><Smartphone className="size-3" />enviada pelo celular</span>}
          {hora(m.enviada_em)}
          {saida && <CheckCheck className="size-3.5 text-info" />}
        </div>
      </div>
      {respondido !== null && <span className="mt-0.5 text-[10px] text-muted-foreground">Respondido em {respondido} min</span>}
    </div>
  );
}

function Midia({ m }: { m: Mensagem }) {
  // Mídia já guardada carrega sozinha; mídia antiga (histórico) só baixa do WhatsApp quando a atendente clica.
  const [pedido, setPedido] = useState(!!m.midia_url);
  const q = useQuery({ queryKey: ["midia", m.id, m.midia_url], queryFn: () => linkMidia(m), enabled: pedido, staleTime: 50 * 60 * 1000, retry: 1 });
  const nomes = { audio: "áudio", imagem: "foto", video: "vídeo", documento: "documento" } as const;
  const Icone = m.tipo === "imagem" ? ImageIcon : m.tipo === "video" ? Film : m.tipo === "audio" ? Play : FileText;
  if (!q.data) {
    return (
      <button onClick={() => (q.isError ? void q.refetch() : setPedido(true))} disabled={q.isFetching}
        className="mb-1 flex w-60 items-center gap-2 rounded bg-muted px-3 py-2 text-left text-xs hover:bg-muted/70">
        {q.isFetching ? <Loader2 className="size-4 animate-spin" /> : <Icone className="size-4" />}
        {q.isFetching ? "Carregando..." : q.isError ? `Não foi possível carregar o ${nomes[m.tipo as keyof typeof nomes] ?? "arquivo"}. Tentar de novo` : `Carregar ${nomes[m.tipo as keyof typeof nomes] ?? "arquivo"}`}
      </button>
    );
  }
  if (m.tipo === "audio") return <audio controls preload="metadata" src={q.data} className="mb-1 h-10 w-64 max-w-full" />;
  if (m.tipo === "imagem") return <a href={q.data} target="_blank" rel="noreferrer"><img src={q.data} alt="Foto" className="mb-1 max-h-72 max-w-64 rounded object-cover" /></a>;
  if (m.tipo === "video") return <video controls preload="metadata" src={q.data} className="mb-1 max-h-72 w-64 max-w-full rounded" />;
  return (
    <a href={q.data} target="_blank" rel="noreferrer" className="mb-1 flex w-60 items-center gap-2 rounded bg-muted px-3 py-2 text-xs hover:bg-muted/70">
      <FileText className="size-4 shrink-0" /><span className="flex-1 truncate">{m.texto && !m.texto.startsWith("[") ? m.texto : "Documento"}</span><Download className="size-4 shrink-0" />
    </a>
  );
}

function Dialogos({ dialogo, fechar, d, atendentes, atualizar, inserir, autor }: {
  dialogo: string | null; fechar: () => void; d: Detalhe; atendentes: Atendente[]; atualizar: () => void; inserir: (t: string) => void; autor: Atendente;
}) {
  const [para, setPara] = useState("");
  const [comprou, setComprou] = useState(false);
  const [valor, setValor] = useState("");
  const [descMp, setDescMp] = useState("");
  const [gerandoMp, setGerandoMp] = useState(false);
  const [quando, setQuando] = useState(() => {
    const data = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return new Date(data.getTime() - data.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [msgAg, setMsgAg] = useState("");
  return (
    <Dialog open={dialogo !== null} onOpenChange={(o) => !o && fechar()}>
      <DialogContent>
        {dialogo === "transferir" && (<>
          <DialogHeader><DialogTitle>Transferir conversa</DialogTitle></DialogHeader>
          <div className="space-y-1.5">
            {atendentes.filter((a) => a.id !== d.conversa.atendente_id).map((a) => (
              <button key={a.id} onClick={() => setPara(a.id)} className={cn("flex w-full items-center gap-3 rounded-lg border p-2.5 text-left text-sm", para === a.id ? "border-primary bg-accent" : "hover:bg-muted")}>
                <span className={cn("size-2 rounded-full", a.online ? "bg-success" : "bg-muted-foreground/40")} />{a.nome}
                <span className="ml-auto text-xs text-muted-foreground">{a.online ? "Online" : "Ausente"}</span>
              </button>
            ))}
          </div>
          <DialogFooter><Button disabled={!para} onClick={async () => { await transferirConversa(d.conversa.id, para, autor.id); atualizar(); toast.success("Conversa transferida"); fechar(); }}>Transferir</Button></DialogFooter>
        </>)}
        {dialogo === "finalizar" && (<>
          <DialogHeader><DialogTitle>Finalizar atendimento</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">A pesquisa de satisfação será enviada 2 horas após finalizar.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={comprou} onChange={(e) => setComprou(e.target.checked)} className="size-4 accent-primary" />Cliente comprou</label>
          {comprou && <Input placeholder="Valor da venda (R$)" value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" />}
          <DialogFooter><Button onClick={async () => {
            await finalizarConversa(d.conversa.id, autor, comprou, comprou ? Number(valor.replace(",", ".")) || null : null);
            atualizar(); toast.success("Atendimento finalizado"); fechar(); setComprou(false); setValor("");
          }}>Finalizar</Button></DialogFooter>
        </>)}
        {dialogo === "agendar" && (<>
          <DialogHeader><DialogTitle>Agendar mensagem</DialogTitle></DialogHeader>
          <Input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
          <textarea value={msgAg} onChange={(e) => setMsgAg(e.target.value)} rows={3} placeholder="Mensagem" className="w-full rounded-md border bg-card p-2 text-sm" />
          {d.agendadas.filter((m) => m.status === "pendente").length > 0 && <div className="rounded-md bg-muted p-2 text-xs text-muted-foreground">{d.agendadas.filter((m) => m.status === "pendente").length} mensagem(ns) já agendada(s) nesta conversa.</div>}
          <DialogFooter><Button disabled={!msgAg.trim() || new Date(quando).getTime() <= Date.now()} onClick={async () => {
            try {
              await agendarMensagem(d.conversa.id, autor.id, msgAg.trim(), quando);
              atualizar(); toast.success(`Mensagem agendada para ${new Date(quando).toLocaleString("pt-BR")}`); setMsgAg(""); fechar();
            } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível agendar."); }
          }}>Agendar</Button></DialogFooter>
        </>)}
        {dialogo === "produto" && <Produtos inserir={(t) => { inserir(t); fechar(); }} />}
        {dialogo === "mp" && (<>
          <DialogHeader><DialogTitle>Gerar link Mercado Pago</DialogTitle></DialogHeader>
          <Input placeholder="Valor (R$)" value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" />
          <Input placeholder="Descrição (opcional), ex.: Vestido midi + brinco" value={descMp} onChange={(e) => setDescMp(e.target.value)} />
          <DialogFooter><Button disabled={!valor || gerandoMp} onClick={async () => {
            const v = Number(valor.replace(/\./g, "").replace(",", ".")) || 0;
            setGerandoMp(true);
            try {
              const r = await mercadoPago<{ link: string }>("criar_link", { conversa_id: d.conversa.id, valor: v, descricao: descMp || undefined });
              inserir(`Segue o link para pagamento de ${brl(v)}: ${r.link}`);
              setValor(""); setDescMp(""); atualizar(); fechar();
            } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível gerar o link."); }
            finally { setGerandoMp(false); }
          }}>{gerandoMp ? "Gerando…" : "Gerar link"}</Button></DialogFooter>
        </>)}
      </DialogContent>
    </Dialog>
  );
}

function Produtos({ inserir }: { inserir: (t: string) => void }) {
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  useEffect(() => { const t = setTimeout(() => setTermo(busca.trim()), 400); return () => clearTimeout(t); }, [busca]);
  const q = useQuery({ queryKey: ["produtos-shopify", termo], queryFn: () => produtosShopify(termo), staleTime: 5 * 60 * 1000 });
  return (<>
    <DialogHeader><DialogTitle>Produto da Shopify</DialogTitle></DialogHeader>
    <Input autoFocus placeholder="Buscar produto pelo nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
    <div className="max-h-80 space-y-1.5 overflow-y-auto">
      {q.isFetching && !q.data && <p className="flex items-center gap-2 p-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Buscando na Shopify...</p>}
      {q.isError && <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">Shopify não respondeu: {q.error instanceof Error ? q.error.message : "erro"}</p>}
      {q.data?.length === 0 && <p className="p-2 text-sm text-muted-foreground">Nenhum produto encontrado.</p>}
      {q.data?.map((p) => (
        <button key={p.url} onClick={() => inserir(`${p.nome} por ${brl(p.preco)}: ${p.url}`)} className="flex w-full items-center gap-3 rounded-lg border p-2.5 text-left text-sm hover:bg-muted">
          {p.imagem ? <img src={p.imagem} alt="" className="size-10 rounded object-cover" /> : <span className="flex size-10 items-center justify-center rounded bg-muted"><ImageIcon className="size-4 text-muted-foreground" /></span>}
          <span className="flex-1"><span className="block font-medium">{p.nome}</span>{p.estoque !== null && <span className="text-xs text-muted-foreground">{p.estoque} em estoque</span>}</span><span>{brl(p.preco)}</span>
        </button>
      ))}
    </div>
  </>);
}
