// A conclusão de um pedido não é a conclusão de toda a conversa.
export function historyResult(p: Record<string, any>) {
  if (p.error || p.status === "blocked" || p.history_access === "unavailable") return "parcial";
  if (p.has_more === false) return "completo";
  if (p.next_request) return "continuando";
  return "inconclusivo";
}
