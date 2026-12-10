import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, Plus, ShoppingCart, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { alternarMarcacao, notaNoPedido, type Marcacao, type StatusPedido } from "@/lib/data";
import { brl, dataCurta, diffMin, duracao } from "@/lib/data/tempo";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Foto, Vip } from "./ui";
import type { Detalhe } from "./ChatPanel";

const STATUS: Record<StatusPedido, { nome: string; cls: string }> = {
  NP: { nome: "não pago", cls: "bg-destructive/10 text-destructive" },
  P: { nome: "processando", cls: "bg-warn-soft text-warn" },
  E: { nome: "enviado", cls: "bg-info-soft text-info" },
  EN: { nome: "entregue", cls: "bg-success-soft text-success" },
  C: { nome: "cancelado", cls: "bg-muted text-muted-foreground" },
  PG: { nome: "pago por link", cls: "bg-accent text-accent-foreground" },
};

export function ClientPanel({ d, marcacoes, autorId }: { d: Detalhe; marcacoes: Marcacao[]; autorId: string }) {
  const qc = useQueryClient();
  const [resumo, setResumo] = useState<string[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [notas, setNotas] = useState<Record<string, string>>({});
  useEffect(() => { setResumo(null); }, [d.conversa.id]);
  const s = d.shopify;
  const ticket = s && s.pedidos_total ? s.total_gasto / s.pedidos_total : 0;
  const ativas = new Set(d.marcacoes.map((m) => m.id));

  // TODO: substituir este resumo local demonstrativo pela IA real.
  const resumir = () => {
    setCarregando(true);
    window.setTimeout(() => {
      const doCliente = d.mensagens.filter((m) => m.direcao === "cliente").map((m) => m.texto ?? m.transcricao ?? "").filter(Boolean);
      setResumo([
        `Cliente ${d.contato.vip ? "VIP " : ""}com ${s?.pedidos_total ?? 0} pedidos anteriores.`,
        `Pedido principal: ${doCliente[0] ?? "sem mensagens"}`,
        doCliente.length > 1 ? `Última mensagem: ${doCliente[doCliente.length - 1]}` : "Ainda sem retorno adicional da cliente.",
        d.pagamentos.length ? `Pagamento: ${d.pagamentos.map((p) => `${brl(p.valor)} (${p.status})`).join(", ")}.` : "Nenhum pagamento gerado ainda.",
        s?.carrinho ? `Tem carrinho aberto de ${brl(s.carrinho.total)}: oportunidade de fechar a venda.` : "Próximo passo: confirmar interesse e enviar link.",
      ]);
      setCarregando(false);
    }, 700);
  };

  return (
    <aside className="w-[340px] shrink-0 overflow-y-auto border-l bg-card">
      <div className="flex flex-col items-center border-b px-4 py-5 text-center">
        <Foto nome={d.contato.nome} url={d.contato.foto_url} size={72} />
        <div className="mt-2 flex items-center gap-1.5 font-semibold">{d.contato.nome}{d.contato.vip && <Vip />}</div>
        <div className="text-xs text-muted-foreground">{[d.contato.telefone, d.contato.instagram_usuario].filter(Boolean).join(" · ")}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">Cliente desde {dataCurta(d.contato.primeiro_contato_em)}</div>
      </div>

      <div className="space-y-4 p-4">
        {!s && !d.shopifyErro && <p className="rounded-md bg-muted px-2 py-1.5 text-[11px] text-muted-foreground">Nenhum cadastro na Shopify encontrado com o telefone desta cliente.</p>}
        {d.shopifyErro && <p className="rounded-md bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">Shopify não respondeu: {d.shopifyErro}</p>}
        <div className="grid grid-cols-3 gap-2">
          {[["Pedidos", String(s?.pedidos_total ?? 0)], ["Total gasto", brl(s?.total_gasto ?? 0)], ["Ticket médio", brl(ticket)]].map(([k, v]) => (
            <div key={k} className="rounded-lg border bg-background/50 p-2 text-center">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{k}</div>
              <div className="text-sm font-semibold">{v}</div>
            </div>
          ))}
        </div>

        {s?.carrinho && (
          <div className="rounded-lg border border-warn/40 bg-warn-soft p-3">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-warn"><ShoppingCart className="size-4" />Carrinho aberto na Shopify</div>
            <ul className="mt-2 space-y-1 text-xs">
              {s.carrinho.itens.map((i) => <li key={i.nome} className="flex justify-between gap-2"><span>{i.qtd}x {i.nome}</span><span>{brl(i.preco)}</span></li>)}
            </ul>
            <div className="mt-2 flex justify-between border-t border-warn/30 pt-1.5 text-sm font-semibold"><span>Total</span><span>{brl(s.carrinho.total)}</span></div>
            <div className="text-[11px] text-muted-foreground">Atualizado há {duracao(diffMin(s.carrinho.atualizado_em))}</div>
            <Button size="sm" className="mt-2 w-full bg-warn text-primary-foreground hover:bg-warn/90" onClick={() => { void navigator.clipboard?.writeText(s.carrinho?.link ?? ""); toast.success("Link do carrinho copiado para enviar"); }}>Enviar link do carrinho</Button>
          </div>
        )}

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Últimos 2 pedidos (Shopify)</h3>
          {s && s.ultimos.length ? (
            <div className="space-y-2">
              <table className="w-full text-xs">
                <thead><tr className="text-left text-muted-foreground"><th className="pb-1 font-medium">Pedido</th><th className="font-medium">Data</th><th className="font-medium">Valor</th><th className="font-medium">Status</th></tr></thead>
                <tbody>
                  {s.ultimos.slice(0, 2).map((p) => (
                    <tr key={p.id} className="border-t align-top">
                      <td className="py-1.5"><a href={p.admin_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">{p.numero}<ExternalLink className="size-3" /></a></td>
                      <td className="py-1.5">{dataCurta(p.data)}</td>
                      <td className="py-1.5">{brl(p.valor)}</td>
                      <td className="py-1.5"><span title={STATUS[p.status].nome} className={cn("rounded px-1.5 py-px text-[10px] font-bold", STATUS[p.status].cls)}>{p.status}</span>{p.status === "PG" && <div className="mt-0.5 text-[10px] text-muted-foreground">Link MP</div>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {s.ultimos.slice(0, 2).map((p) => (
                <div key={p.id}>
                  {(p.nota || notas[p.id]) && <div className="rounded border border-note-border/60 bg-note px-2 py-1.5 text-xs"><span className="font-semibold">Nota {p.numero}:</span> {notas[p.id] ?? p.nota}</div>}
                </div>
              ))}
              <button onClick={() => { const p = s.ultimos[0]; if (!p) return; const t = window.prompt(`Nota no pedido ${p.numero}`); if (t) { notaNoPedido(p.id, t).then((r) => { setNotas({ ...notas, [p.id]: r.nota }); toast.success("Nota adicionada ao pedido na Shopify"); }).catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar a nota.")); } }}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"><Plus className="size-3.5" />Nota no pedido</button>
              <p className="text-[10px] leading-relaxed text-muted-foreground">NP não pago · P processando · E enviado · EN entregue · C cancelado · PG pago por link</p>
              {s.pedidos_total > 2 && <p className="text-xs">Cliente possui mais {s.pedidos_total - 2} pedidos · <a href={s.admin_cliente_url ?? "#"} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">Ver todos</a></p>}
            </div>
          ) : <p className="text-xs text-muted-foreground">Nenhum pedido encontrado na Shopify.</p>}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Marcações</h3>
          <div className="flex flex-wrap gap-1.5">
            {marcacoes.map((m) => (
              <button key={m.id} onClick={async () => { await alternarMarcacao(d.conversa.id, m.id, autorId); void qc.invalidateQueries({ queryKey: ["conversas"] }); void qc.invalidateQueries({ queryKey: ["conversa", d.conversa.id] }); }}
                className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", ativas.has(m.id) ? "border-transparent text-primary-foreground" : "text-foreground/70 hover:bg-muted")}
                style={ativas.has(m.id) ? { backgroundColor: m.cor } : undefined}>
                {!ativas.has(m.id) && <span className="size-1.5 rounded-full" style={{ backgroundColor: m.cor }} />}{m.nome}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">CRM Mania de Mulher</h3>
          {d.crm ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              {[["Segmento", d.crm.segmento], ["Cidade", d.crm.cidade], ["Aniversário", d.crm.aniversario], ["Tamanho", d.crm.tamanho], ["Preferências", d.crm.preferencias]].map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          ) : <p className="text-xs text-muted-foreground">Sem cadastro no CRM.</p>}
        </div>

        <div>
          <p className="mb-2 text-[11px] text-muted-foreground">Resumo local demonstrativo; a IA ainda não está conectada.</p>
          <Button onClick={resumir} disabled={carregando} className="w-full bg-info text-primary-foreground hover:bg-info/90">
            {carregando ? <Loader2 className="animate-spin" /> : <Sparkles />}Resumir conversa com IA
          </Button>
          {resumo && (
            <ul className="mt-2 list-disc space-y-1 rounded-lg border border-info/30 bg-info-soft py-2 pl-6 pr-3 text-xs">
              {resumo.map((r) => <li key={r}>{r}</li>)}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
}
