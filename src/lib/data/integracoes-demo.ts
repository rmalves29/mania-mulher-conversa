import type { ClienteShopify, CrmCliente } from "./types";
import { minutosAtras as m } from "./tempo";

// TODO: remover estes dados ao conectar Shopify e CRM. Eles aparecem somente no painel do cliente.
const ped = (n: string, dias: number, valor: number, status: ClienteShopify["ultimos"][number]["status"], nota: string | null = null) =>
  ({ id: n, numero: `#${n}`, data: m(60 * 24 * dias), valor, status, nota, admin_url: `https://admin.shopify.com/store/maniademulher/orders/${n}` });

export const shopify: Record<string, ClienteShopify> = {
  p1: { pedidos_total: 9, total_gasto: 3180.4, ultimos: [ped("10482", 30, 459.8, "EN", "Embalar para presente."), ped("10311", 75, 289.9, "PG")],
    carrinho: { itens: [{ nome: "Vestido Midi Floral Verde M", qtd: 1, preco: 279.9 }, { nome: "Cinto Couro Caramelo", qtd: 1, preco: 89.9 }], total: 369.8, atualizado_em: m(55), link: "https://maniademulher.com.br/cart/c/abc123" } },
  p2: { pedidos_total: 3, total_gasto: 498.7, ultimos: [ped("10455", 12, 129.9, "PG"), ped("10201", 120, 189.4, "EN")], carrinho: null },
  p4: { pedidos_total: 14, total_gasto: 5820, ultimos: [ped("10490", 1, 389.9, "NP"), ped("10377", 40, 712.5, "EN", "Entregar no endereço comercial.")], carrinho: null },
  p5: { pedidos_total: 2, total_gasto: 319.8, ultimos: [ped("10470", 8, 199.9, "E"), ped("10102", 160, 119.9, "EN")], carrinho: null },
  p7: { pedidos_total: 4, total_gasto: 1020, ultimos: [ped("10460", 6, 349, "EN"), ped("10250", 90, 159, "C")],
    carrinho: { itens: [{ nome: "Bolsa Tiracolo Off-white", qtd: 1, preco: 219.9 }], total: 219.9, atualizado_em: m(60 * 26), link: "https://maniademulher.com.br/cart/c/def456" } },
  p8: { pedidos_total: 21, total_gasto: 8740.3, ultimos: [ped("10475", 5, 559.8, "P"), ped("10402", 33, 420, "EN")], carrinho: null },
  p9: { pedidos_total: 1, total_gasto: 149.9, ultimos: [ped("10420", 25, 149.9, "EN")], carrinho: null },
};

export const crm: Record<string, CrmCliente> = {
  p1: { segmento: "Cliente fiel", cidade: "Campinas/SP", aniversario: "14/03", tamanho: "M / 38", preferencias: "Vestidos midi, tons de verde" },
  p2: { segmento: "Recorrente", cidade: "Rio de Janeiro/RJ", aniversario: "22/06", tamanho: "M", preferencias: "Blusas e tricôs" },
  p4: { segmento: "Top 50", cidade: "Belo Horizonte/MG", aniversario: "02/09", tamanho: "P / 36", preferencias: "Alfaiataria, preto e off-white" },
  p5: { segmento: "Recorrente", cidade: "São Paulo/SP", aniversario: "18/11", tamanho: "M", preferencias: "Vestidos casuais" },
  p7: { segmento: "Recorrente", cidade: "Campinas/SP", aniversario: "05/02", tamanho: "P", preferencias: "Bolsas e acessórios" },
  p8: { segmento: "Top 10", cidade: "Curitiba/PR", aniversario: "21/07", tamanho: "G / 42", preferencias: "Vestidos longos para festa" },
  p9: { segmento: "Novo cliente", cidade: "São Paulo/SP", aniversario: "09/10", tamanho: "P", preferencias: "Coleção atual" },
};
