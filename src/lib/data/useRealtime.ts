import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Realtime respeita as mesmas políticas de acesso das consultas.
export function useAtendimentoRealtime() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const canal = supabase.channel("atendimento-tempo-real");
    canal.on("postgres_changes", { event: "INSERT", schema: "public", table: "atendimento_mensagens" }, () => {
      void queryClient.invalidateQueries({ queryKey: ["conversas"] });
      void queryClient.invalidateQueries({ queryKey: ["conversa"] });
      void queryClient.invalidateQueries({ queryKey: ["kpis"] });
    });
    canal.on("postgres_changes", { event: "UPDATE", schema: "public", table: "atendimento_mensagens" }, () => {
      void queryClient.invalidateQueries({ queryKey: ["conversa"] });
    });
    canal.on("postgres_changes", { event: "INSERT", schema: "public", table: "atendimento_conversas" }, () => {
      void queryClient.invalidateQueries({ queryKey: ["conversas"] });
    });
    canal.on("postgres_changes", { event: "UPDATE", schema: "public", table: "atendimento_conversas" }, () => {
      void queryClient.invalidateQueries({ queryKey: ["conversas"] });
      void queryClient.invalidateQueries({ queryKey: ["conversa"] });
    });
    canal.subscribe();
    return () => { void supabase.removeChannel(canal); };
  }, [queryClient]);
}
