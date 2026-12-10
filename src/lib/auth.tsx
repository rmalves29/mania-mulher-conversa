import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LockKeyhole, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import type { Atendente } from "./data/types";
import { getAtendentePorAuthUserId } from "./data";

// O link de redefinição devolvido pelo Supabase aponta para esta rota pública.
export function enderecoRedefinirSenha() {
  return `${window.location.origin}/redefinir-senha`;
}

// Sessão de recuperação em andamento: o evento PASSWORD_RECOVERY pode chegar antes
// de a página montar, então guardamos a marca fora do React para consulta imediata.
let recuperacaoDetectada = false;
export function emRecuperacao() {
  return recuperacaoDetectada;
}

export type ResultadoCadastro = "confirmacao" | "entrou" | "ja_existe";

// Com confirmação de e-mail ativa, um cadastro de e-mail já usado devolve o usuário
// com `identities` vazio e sessão nula: é conta existente, não nova conta.
export function classificarResultadoCadastro(
  user: { identities?: unknown[] } | null,
  session: unknown | null,
): ResultadoCadastro {
  if (user && Array.isArray(user.identities) && user.identities.length === 0) return "ja_existe";
  if (!session) return "confirmacao";
  return "entrou";
}

interface AuthCtx {
  user: Atendente | null;
  ready: boolean;
  pendente: boolean;
  entrar: (email: string, senha: string) => Promise<void>;
  cadastrar: (nome: string, email: string, senha: string) => Promise<ResultadoCadastro>;
  esquecerSenha: (email: string) => Promise<void>;
  redefinirSenha: (senha: string) => Promise<void>;
  sair: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>({
  user: null,
  ready: false,
  pendente: false,
  entrar: async () => {},
  cadastrar: async () => "confirmacao",
  esquecerSenha: async () => {},
  redefinirSenha: async () => {},
  sair: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Atendente | null>(null);
  const [ready, setReady] = useState(false);
  const [pendente, setPendente] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const carregarAtendente = useCallback(async (authUserId: string) => {
    const atendente = await getAtendentePorAuthUserId(authUserId);
    setUser(atendente?.ativo ? atendente : null);
    setPendente(!atendente?.ativo);
  }, []);

  useEffect(() => {
    let montado = true;
    void supabase.auth.getUser().then(async ({ data, error }) => {
      if (!montado) return;
      if (error || !data.user) {
        setUser(null);
        setPendente(false);
        setReady(true);
        return;
      }
      try {
        await carregarAtendente(data.user.id);
      } catch {
        setUser(null);
        setPendente(true);
      } finally {
        if (montado) setReady(true);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        recuperacaoDetectada = true;
        return;
      }
      if (event === "SIGNED_OUT") {
        setUser(null);
        setPendente(false);
        setReady(true);
        return;
      }
      if ((event === "SIGNED_IN" || event === "USER_UPDATED") && session?.user) {
        const id = session.user.id;
        // O Supabase não permite consultar com o mesmo cliente dentro do callback de auth.
        window.setTimeout(() => { if (montado) void carregarAtendente(id); }, 0);
      }
    });
    return () => { montado = false; subscription.unsubscribe(); };
  }, [carregarAtendente]);

  const entrar = useCallback(async (email: string, senha: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) throw error;
    await carregarAtendente(data.user.id);
    setReady(true);
  }, [carregarAtendente]);

  const cadastrar = useCallback(async (nome: string, email: string, senha: string) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password: senha,
      options: { data: { nome: nome.trim() }, emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
    const resultado = classificarResultadoCadastro(data.user, data.session);
    if (resultado !== "entrou") return resultado;
    if (data.user) await carregarAtendente(data.user.id);
    setReady(true);
    return "entrou";
  }, [carregarAtendente]);

  const esquecerSenha = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: enderecoRedefinirSenha(),
    });
    if (error) throw error;
  }, []);

  const redefinirSenha = useCallback(async (senha: string) => {
    // Sessão de recuperação é isenta de current_password.
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) throw error;
    recuperacaoDetectada = false;
  }, []);

  const sair = useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    setUser(null);
    setPendente(false);
    void navigate({ to: "/", replace: true });
  }, [navigate, queryClient]);

  return <Ctx.Provider value={{ user, ready, pendente, entrar, cadastrar, esquecerSenha, redefinirSenha, sair }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export function AcessoPendente() {
  const { sair } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-xl border bg-card p-8 text-center shadow-sm">
        <LockKeyhole className="mx-auto size-10 text-primary" />
        <h1 className="mt-4 text-xl font-semibold">Acesso pendente</h1>
        <p className="mt-2 text-sm text-muted-foreground">Peça ao administrador para liberar seu usuário.</p>
        <Button variant="outline" className="mt-6" onClick={() => void sair()}><LogOut />Sair</Button>
      </div>
    </div>
  );
}

export function RequireAuth({ admin, children }: { admin?: boolean; children: (user: Atendente) => ReactNode }) {
  const { user, ready, pendente } = useAuth();
  const navigate = useNavigate();
  const negado = ready && !!user && !!admin && user.papel !== "admin";
  useEffect(() => {
    if (!ready || user || pendente) return;
    void navigate({ to: "/", replace: true });
  }, [ready, user, pendente, navigate]);
  useEffect(() => {
    if (negado) void navigate({ to: "/atendimento", replace: true });
  }, [negado, navigate]);
  if (ready && pendente) return <AcessoPendente />;
  if (!ready || !user || negado) return <div className="min-h-screen bg-background" />;
  return <>{children(user)}</>;
}
