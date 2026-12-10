// Data de referência fixa para os dados de exemplo (evita divergência entre servidor e navegador).
export const AGORA = new Date("2026-12-10T15:30:00-03:00").getTime();
export const agora = () => AGORA;
export const minutosAtras = (m: number) => new Date(AGORA - m * 60000).toISOString();
export const diffMin = (a: string, b: string | number = Date.now()) =>
  Math.round(((typeof b === "number" ? b : new Date(b).getTime()) - new Date(a).getTime()) / 60000);
export const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
export const dataCurta = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "America/Sao_Paulo" });
export const horaOuData = (iso: string | null) => (iso ? (diffMin(iso) < 60 * 15 ? hora(iso) : dataCurta(iso)) : "");
export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const duracao = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`);
export const iniciais = (nome: string) =>
  nome.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
