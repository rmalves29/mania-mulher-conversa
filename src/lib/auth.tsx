import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Atendente } from "./data/types";
import { atendentes } from "./data/mock";

// Login simples de demonstração. Trocar pelo Supabase Auth do projeto externo.
interface AuthCtx { user: Atendente | null; ready: boolean; entrar: (id: string) => void; sair: () => void }
const Ctx = createContext<AuthCtx>({ user: null, ready: false, entrar: () => {}, sair: () => {} });
const CHAVE = "mdm-atendente";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Atendente | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = localStorage.getItem(CHAVE);
    setUser(atendentes.find((a) => a.id === id) ?? null);
    setReady(true);
  }, []);
  const entrar = (id: string) => { localStorage.setItem(CHAVE, id); setUser(atendentes.find((a) => a.id === id) ?? null); };
  const sair = () => { localStorage.removeItem(CHAVE); setUser(null); };
  return <Ctx.Provider value={{ user, ready, entrar, sair }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export function RequireAuth({ admin, children }: { admin?: boolean; children: (user: Atendente) => ReactNode }) {
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const negado = ready && (!user || (admin && user.papel !== "admin"));
  useEffect(() => {
    if (!negado) return;
    void navigate({ to: user ? "/atendimento" : "/" });
  }, [negado, user, navigate]);
  if (!ready || !user || negado) return <div className="min-h-screen bg-background" />;
  return <>{children(user)}</>;
}
