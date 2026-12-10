import { Link } from "@tanstack/react-router";
import { BarChart3, LogOut, MessagesSquare, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth } from "@/lib/auth";

export function AppHeader({ children }: { children?: ReactNode }) {
  const { user, sair } = useAuth();
  const link = "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-primary-foreground/75 hover:bg-primary-foreground/10 hover:text-primary-foreground";
  const ativo = { className: "bg-primary-foreground/15 text-primary-foreground" };
  return (
    <header className="flex h-14 shrink-0 items-center gap-4 bg-primary px-4 text-primary-foreground">
      <div className="flex shrink-0 items-center gap-2">
        <div className="flex size-8 items-center justify-center rounded-md bg-primary-foreground text-sm font-bold text-primary">MM</div>
        <div className="leading-tight">
          <div className="text-sm font-semibold">Atendimento</div>
          <div className="text-[11px] text-primary-foreground/70">Mania de Mulher</div>
        </div>
      </div>
      <nav className="flex items-center gap-1">
        <Link to="/atendimento" className={link} activeProps={ativo}><MessagesSquare className="size-4" />Atendimento</Link>
        {user?.papel === "admin" && (
          <>
            <Link to="/relatorio" className={link} activeProps={ativo}><BarChart3 className="size-4" />Relatório</Link>
            <Link to="/admin" className={link} activeProps={ativo}><Settings className="size-4" />Admin</Link>
          </>
        )}
      </nav>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-4">{children}</div>
      {user && (
        <div className="flex shrink-0 items-center gap-3 border-l border-primary-foreground/20 pl-4">
          <div className="text-right leading-tight">
            <div className="text-sm font-medium">{user.nome}</div>
            <div className="text-[11px] text-primary-foreground/70">{user.papel === "admin" ? "Administrador" : "Atendente"}</div>
          </div>
          <button onClick={() => void sair()} className="rounded-md p-1.5 hover:bg-primary-foreground/10" aria-label="Sair"><LogOut className="size-4" /></button>
        </div>
      )}
    </header>
  );
}
