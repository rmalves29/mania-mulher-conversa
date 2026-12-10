import type { Canal } from "@/lib/data/types";
import { iniciais } from "@/lib/data/tempo";
import { cn } from "@/lib/utils";

export function CanalSelo({ canal, className }: { canal: Canal; className?: string }) {
  return (
    <span className={cn("inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-primary-foreground",
      canal === "whatsapp" ? "bg-whatsapp" : "bg-instagram", className)}>
      {canal === "whatsapp" ? "W" : "IG"}
    </span>
  );
}

export function Foto({ nome, url, canal, size = 44 }: { nome: string; url: string | null; canal?: Canal; size?: number }) {
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {url ? <img src={url} alt={nome} className="size-full rounded-full object-cover" /> : (
        <div className="flex size-full items-center justify-center rounded-full bg-accent font-semibold text-accent-foreground" style={{ fontSize: size * 0.34 }}>
          {iniciais(nome)}
        </div>
      )}
      {canal && <CanalSelo canal={canal} className="absolute -bottom-0.5 -right-0.5 ring-2 ring-card" />}
    </div>
  );
}

export function Etiqueta({ nome, cor }: { nome: string; cor: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px] font-medium text-foreground/80">
      <span className="size-1.5 rounded-full" style={{ backgroundColor: cor }} />{nome}
    </span>
  );
}

export function Vip() {
  return <span className="rounded bg-warn-soft px-1 py-px text-[9px] font-bold tracking-wide text-warn">VIP</span>;
}

export function Destaque({ texto, termo }: { texto: string; termo: string }) {
  const t = termo.trim();
  if (!t) return <>{texto}</>;
  const i = texto.toLowerCase().indexOf(t.toLowerCase());
  if (i < 0) return <>{texto}</>;
  const ini = Math.max(0, i - 30);
  return (
    <>{ini > 0 ? "..." : ""}{texto.slice(ini, i)}<mark className="rounded bg-note px-0.5 font-semibold text-foreground">{texto.slice(i, i + t.length)}</mark>{texto.slice(i + t.length)}</>
  );
}
