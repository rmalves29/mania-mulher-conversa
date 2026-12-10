import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Loader2, LogIn, MailCheck, UserPlus } from "lucide-react";
import { AcessoPendente, useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Modo = "entrar" | "cadastrar" | "esquecer";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Entrar ou criar conta | Atendimento Mania de Mulher" },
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
  const { user, ready, pendente, entrar, cadastrar, esquecerSenha } = useAuth();
  const navigate = useNavigate();
  const [modo, setModo] = useState<Modo>("entrar");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [confirmacaoEnviada, setConfirmacaoEnviada] = useState(false);
  const [linkEnviado, setLinkEnviado] = useState(false);

  useEffect(() => { if (ready && user) void navigate({ to: "/atendimento", replace: true }); }, [ready, user, navigate]);

  if (ready && pendente) return <AcessoPendente />;

  const trocarModo = (novo: Modo) => {
    setModo(novo);
    setErro("");
    setConfirmacaoEnviada(false);
    setLinkEnviado(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    try {
      if (modo === "entrar") {
        await entrar(email, senha);
      } else if (modo === "esquecer") {
        await esquecerSenha(email);
        setLinkEnviado(true);
      } else {
        const resultado = await cadastrar(nome, email, senha);
        if (resultado === "confirmacao") setConfirmacaoEnviada(true);
        else if (resultado === "ja_existe") setErro("Este e-mail já tem conta. Use Entrar ou Esqueci minha senha.");
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Não foi possível concluir o acesso.";
      if (msg.toLowerCase().includes("invalid login")) setErro("E-mail ou senha incorretos.");
      else if (msg.toLowerCase().includes("already registered")) setErro("Este e-mail já tem conta. Use Entrar ou Esqueci minha senha.");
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
            <p className="text-sm text-muted-foreground">Acesso da equipe ao atendimento</p>
          </div>
        </div>

        {modo === "esquecer" ? (
          linkEnviado ? (
            <div className="py-4 text-center">
              <MailCheck className="mx-auto size-10 text-primary" />
              <h2 className="mt-4 font-semibold">Confira seu e-mail</h2>
              <p className="mt-2 text-sm text-muted-foreground">Se o e-mail estiver cadastrado, enviamos um link para criar uma nova senha.</p>
              <Button variant="outline" className="mt-5" onClick={() => trocarModo("entrar")}>Voltar para entrar</Button>
            </div>
          ) : (
            <form onSubmit={(e) => void submit(e)} className="space-y-4">
              <button type="button" onClick={() => trocarModo("entrar")} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
                <ArrowLeft className="size-4" />
                Voltar para entrar
              </button>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">E-mail</span>
                <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@maniademulher.com.br" />
                <span className="block text-xs text-muted-foreground">Use o e-mail cadastrado no sistema.</span>
              </label>
              {erro && <p role="alert" className="rounded-md bg-destructive/10 p-2.5 text-sm text-destructive">{erro}</p>}
              <Button type="submit" className="w-full" disabled={carregando || !ready}>
                {carregando ? <Loader2 className="animate-spin" /> : <MailCheck />}
                Enviar link de redefinição
              </Button>
            </form>
          )
        ) : (
          <>
            <div className="mb-5 grid grid-cols-2 rounded-lg bg-muted p-1" aria-label="Opções de acesso">
              <button type="button" aria-pressed={modo === "entrar"} onClick={() => trocarModo("entrar")} className={cn("rounded-md px-3 py-2 text-sm font-medium", modo === "entrar" ? "bg-card shadow-xs" : "text-muted-foreground")}>Entrar</button>
              <button type="button" aria-pressed={modo === "cadastrar"} onClick={() => trocarModo("cadastrar")} className={cn("rounded-md px-3 py-2 text-sm font-medium", modo === "cadastrar" ? "bg-card shadow-xs" : "text-muted-foreground")}>Criar conta</button>
            </div>

            {confirmacaoEnviada ? (
              <div className="py-4 text-center">
                <MailCheck className="mx-auto size-10 text-primary" />
                <h2 className="mt-4 font-semibold">Confirme seu e-mail</h2>
                <p className="mt-2 text-sm text-muted-foreground">Enviamos um link de confirmação para seu e-mail.</p>
                <Button variant="outline" className="mt-5" onClick={() => trocarModo("entrar")}>Voltar para entrar</Button>
              </div>
            ) : (
              <form onSubmit={(e) => void submit(e)} className="space-y-4">
                {modo === "cadastrar" && (
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">Nome</span>
                    <Input autoComplete="name" required minLength={2} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Seu nome completo" />
                  </label>
                )}
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">E-mail</span>
                  <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@maniademulher.com.br" />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">Senha</span>
                  <Input type="password" autoComplete={modo === "cadastrar" ? "new-password" : "current-password"} required minLength={modo === "cadastrar" ? 6 : undefined} value={senha} onChange={(e) => setSenha(e.target.value)} />
                  {modo === "cadastrar" && <span className="block text-xs text-muted-foreground">Use pelo menos 6 caracteres.</span>}
                </label>
                {erro && <p role="alert" className="rounded-md bg-destructive/10 p-2.5 text-sm text-destructive">{erro}</p>}
                <Button type="submit" className="w-full" disabled={carregando || !ready}>
                  {carregando ? <Loader2 className="animate-spin" /> : modo === "cadastrar" ? <UserPlus /> : <LogIn />}
                  {modo === "cadastrar" ? "Criar conta" : "Entrar"}
                </Button>
                <button type="button" onClick={() => trocarModo("esquecer")} className="w-full text-center text-sm font-medium text-primary hover:underline">
                  Esqueci minha senha
                </button>
                {modo === "cadastrar" && <p className="text-center text-xs text-muted-foreground">Após criar a conta, um administrador precisa liberar seu acesso.</p>}
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
