import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { atendentes } from "@/lib/data/mock";
import { iniciais } from "@/lib/data/tempo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Entrar | Atendimento Mania de Mulher" },
      { name: "description", content: "Acesso ao sistema de atendimento da Mania de Mulher." },
      { property: "og:title", content: "Atendimento Mania de Mulher" },
      { property: "og:description", content: "Acesso ao sistema de atendimento da Mania de Mulher." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Login,
});

function Login() {
  const { user, ready, entrar } = useAuth();
  const navigate = useNavigate();
  const [sel, setSel] = useState("a1");
  useEffect(() => { if (ready && user) void navigate({ to: "/atendimento" }); }, [ready, user, navigate]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-xl border bg-card p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground">MM</div>
          <div>
            <h1 className="text-lg font-semibold">Atendimento Mania de Mulher</h1>
            <p className="text-sm text-muted-foreground">Entre para acessar suas conversas</p>
          </div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); entrar(sel); }} className="space-y-4">
          <div className="space-y-2">
            <span className="text-sm font-medium">Quem está entrando?</span>
            <div className="space-y-2">
              {atendentes.map((a) => (
                <button type="button" key={a.id} onClick={() => setSel(a.id)}
                  className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors ${sel === a.id ? "border-primary bg-accent" : "hover:bg-muted"}`}>
                  <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold">{iniciais(a.nome)}</span>
                  <span className="flex-1 text-sm font-medium">{a.nome}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    {a.papel === "admin" ? <ShieldCheck className="size-3.5" /> : <UserRound className="size-3.5" />}
                    {a.papel === "admin" ? "Admin" : "Atendente"}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Senha</span>
            <Input type="password" defaultValue="demonstracao" />
          </label>
          <Button type="submit" className="w-full">Entrar</Button>
          <p className="text-center text-xs text-muted-foreground">Ambiente de demonstração com dados de exemplo.</p>
        </form>
      </div>
    </div>
  );
}
