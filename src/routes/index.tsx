import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2, LogIn } from "lucide-react";
import { AcessoPendente, useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Entrar | Atendimento Mania de Mulher" },
      { name: "description", content: "Acesso seguro ao sistema de atendimento da Mania de Mulher." },
      { property: "og:title", content: "Atendimento Mania de Mulher" },
      { property: "og:description", content: "Acesso seguro ao sistema de atendimento da Mania de Mulher." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Login,
});

function Login() {
  const { user, ready, pendente, entrar } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  useEffect(() => { if (ready && user) void navigate({ to: "/atendimento", replace: true }); }, [ready, user, navigate]);

  if (ready && pendente) return <AcessoPendente />;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    try {
      await entrar(email, senha);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Não foi possível entrar.";
      setErro(msg.toLowerCase().includes("invalid login") ? "E-mail ou senha incorretos." : msg);
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm rounded-xl border bg-card p-8 shadow-sm">
        <div className="mb-7 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground">MM</div>
          <div>
            <h1 className="text-lg font-semibold">Atendimento Mania de Mulher</h1>
            <p className="text-sm text-muted-foreground">Entre com seu e-mail e senha</p>
          </div>
        </div>
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">E-mail</span>
            <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@maniademulher.com.br" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Senha</span>
            <Input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
          {erro && <p role="alert" className="rounded-md bg-destructive/10 p-2.5 text-sm text-destructive">{erro}</p>}
          <Button type="submit" className="w-full" disabled={carregando || !ready}>
            {carregando ? <Loader2 className="animate-spin" /> : <LogIn />}Entrar
          </Button>
        </form>
      </div>
    </div>
  );
}
