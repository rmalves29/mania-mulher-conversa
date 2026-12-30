import { Link } from "@tanstack/react-router";
import { BarChart3, LogOut, MessagesSquare, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth";

// Barra lateral verde-escura com os ícones (fixa à esquerda) + barra de cima clara com o conteúdo de cada página.
// As páginas reservam o espaço da barra lateral com "pl-16".
export function AppHeader({ children }: { children?: ReactNode }) {
  const { user, sair } = useAuth();
  const item = "group relative flex size-11 items-center justify-center rounded-xl text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground";
  const ativo = { className: "bg-sidebar-primary/20 !text-white" };
  const dica = "pointer-events-none absolute left-full z-50 ml-3 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background opacity-0 shadow transition-opacity group-hover:opacity-100";
  return (
    <>
      <nav className="fixed inset-y-0 left-0 z-40 flex w-16 flex-col items-center gap-2 bg-sidebar py-3" aria-label="Menu principal">
        <div className="mb-3 flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-sm font-bold text-white shadow-sm" title="Atendimento Mania de Mulher">MM</div>
        <Link to="/atendimento" className={item} activeProps={ativo} aria-label="Atendimento"><MessagesSquare className="size-5" /><span className={dica}>Atendimento</span></Link>
        {user?.papel === "admin" && (
          <>
            <Link to="/relatorio" className={item} activeProps={ativo} aria-label="Relatório"><BarChart3 className="size-5" /><span className={dica}>Relatório</span></Link>
            <Link to="/admin" className={item} activeProps={ativo} aria-label="Admin"><Settings className="size-5" /><span className={dica}>Admin</span></Link>
          </>
        )}
        <div className="flex-1" />
        {user && (
          <>
            <div className="flex size-10 items-center justify-center rounded-full bg-sidebar-accent text-sm font-semibold text-white" title={`${user.nome} · ${user.papel === "admin" ? "Administrador" : "Atendente"}`}>
              {user.nome.trim().charAt(0).toUpperCase()}
            </div>
            <button onClick={() => void sair()} className={item} aria-label="Sair"><LogOut className="size-5" /><span className={dica}>Sair</span></button>
          </>
        )}
      </nav>
      <header className="flex h-14 shrink-0 items-center gap-4 border-b bg-card px-4 text-foreground">
        <div className="shrink-0 leading-tight">
          <div className="text-sm font-semibold">Atendimento</div>
          <div className="text-[11px] text-muted-foreground">Mania de Mulher</div>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-4">{children}</div>
        {user && (
          <div className="hidden shrink-0 text-right leading-tight sm:block">
            <div className="text-sm font-medium">{user.nome}</div>
            <div className="text-[11px] text-muted-foreground">{user.papel === "admin" ? "Administrador" : "Atendente"}</div>
          </div>
        )}
      </header>
    </>
  );
}
