import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, Loader2, MailWarning } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { emRecuperacao, useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/redefinir-senha")({
  head: () => ({
    meta: [
      { title: "Redefinir senha | Atendimento Mania de Mulher" },
      { name: "description", content: "Crie uma nova senha para acessar o atendimento da Mania de Mulher." },
      { property: "og:title", content: "Redefinir senha | Atendimento Mania de Mulher" },
      { property: "og:description", content: "Crie uma nova senha para acessar o atendimento da Mania de Mulher." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RedefinirSenha,
});

type Estado = "verificando" | "form" | "sem_link";

// O link chega com o token no hash (#access_token=...&type=recovery) ou, no fluxo PKCE, com code=.
function linkDeRecuperacao() {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return false;
  const parametros = new URLSearchParams(hash);
  return parametros.get("type") === "recovery" || parametros.has("code");
}

function RedefinirSenha() {
  const navigate = useNavigate();
  const { redefinirSenha } = useAuth();
  const [estado, setEstado] = useState<Estado>("verificando");
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    let ativo = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" && ativo) setEstado("form");
    });
    if (linkDeRecuperacao() || emRecuperacao()) {
      setEstado("form");
    } else {
      // O Supabase pode já ter consumido o hash: confirma pela sessão salva.
      void supabase.auth.getSession().then(({ data: { session } }) => {
        if (!ativo) return;
        setEstado(emRecuperacao() && session ? "form" : "sem_link");
      });
    }
    return () => {
      ativo = false;
      subscription.unsubscribe();
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (senha.length < 6) {
      setErro("Use pelo menos 6 caracteres.");
      return;
    }
    if (senha !== confirmar) {
      setErro("As senhas não conferem.");
      return;
    }
    setCarregando(true);
    try {
      await redefinirSenha(senha);
      await navigate({ to: "/atendimento", replace: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Não foi possível redefinir a senha.";
      if (msg.toLowerCase().includes("session")) setErro("Este link de redefinição expirou. Solicite um novo.");
      else setErro(msg);
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm rounded-xl border bg-card p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground">MM</div>
          <div>
            <h1 className="text-lg font-semibold">Atendimento Mania de Mulher</h1>
            <p className="text-sm text-muted-foreground">Redefinição de senha</p>
          </div>
        </div>

        {estado === "verificando" && (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="animate-spin" />
            Verificando seu link de recuperação…
          </div>
        )}

        {estado === "sem_link" && (
          <div className="py-4 text-center">
            <MailWarning className="mx-auto size-10 text-muted-foreground" />
            <h2 className="mt-4 font-semibold">Link inválido ou expirado</h2>
            <p className="mt-2 text-sm text-muted-foreground">Abra o link recebido por e-mail ou solicite um novo na tela de entrada.</p>
            <Button variant="outline" className="mt-5" asChild>
              <Link to="/">Voltar para entrar</Link>
            </Button>
          </div>
        )}

        {estado === "form" && (
          <form onSubmit={(e) => void submit(e)} className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <KeyRound className="size-4 text-primary" />
              Criar nova senha
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Nova senha</span>
              <Input type="password" autoComplete="new-password" required minLength={6} value={senha} onChange={(e) => setSenha(e.target.value)} />
              <span className="block text-xs text-muted-foreground">Use pelo menos 6 caracteres.</span>
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Confirmar senha</span>
              <Input type="password" autoComplete="new-password" required minLength={6} value={confirmar} onChange={(e) => setConfirmar(e.target.value)} />
            </label>
            {erro && <p role="alert" className="rounded-md bg-destructive/10 p-2.5 text-sm text-destructive">{erro}</p>}
            <Button type="submit" className="w-full" disabled={carregando}>
              {carregando ? <Loader2 className="animate-spin" /> : <KeyRound />}
              Salvar nova senha
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
