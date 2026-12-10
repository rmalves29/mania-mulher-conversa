import { describe, expect, it } from "vitest";
import { aplicarFiltro } from "@/components/atendimento/ConversationList";
import type { ConversaResumo } from "@/lib/data";

function conversaComEspera(minutos: number, alertaHoras: number): ConversaResumo {
  const esperandoDesde = new Date(Date.now() - minutos * 60_000).toISOString();
  return {
    conversa: {
      id: "conversa-1", contato_id: "contato-1", conexao_id: "conexao-1", atendente_id: null,
      status: "novo", ultima_mensagem_em: esperandoDesde, ultima_mensagem_direcao: "cliente",
      aguardando_resposta_desde: esperandoDesde,
    },
    contato: { id: "contato-1", nome: "Cliente Teste", telefone: null, instagram_usuario: null, foto_url: null, shopify_customer_id: null, vip: false, primeiro_contato_em: esperandoDesde },
    conexao: { id: "conexao-1", canal: "whatsapp", nome: "Principal", identificador: "000", status: "conectado", atendente_fixo_id: null },
    atendente: null, ultima: null, marcacoes: [], carrinhoAberto: false, jaComprou: false, alertaHoras,
  };
}

describe("Filtro de alerta sem resposta", () => {
  it("usa exatamente o limite de horas configurado no banco", () => {
    const esperaDeQuatroHoras = conversaComEspera(240, 3);
    expect(aplicarFiltro([esperaDeQuatroHoras], "alerta")).toHaveLength(1);

    const mesmoClienteComLimiteDeCincoHoras = { ...esperaDeQuatroHoras, alertaHoras: 5 };
    expect(aplicarFiltro([mesmoClienteComLimiteDeCincoHoras], "alerta")).toHaveLength(0);
  });
});
