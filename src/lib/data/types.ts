// Modelos usados pela interface, alinhados às tabelas atendimento_* do Supabase externo.
export type Papel = "admin" | "atendente";
export type Canal = "whatsapp" | "instagram";
export type StatusConversa = "novo" | "em_atendimento" | "aguardando_cliente" | "finalizado";
export type Direcao = "cliente" | "atendente" | "ia" | "sistema";
export type Origem = "sistema" | "celular" | "automatica";
export type TipoMensagem = "texto" | "imagem" | "audio" | "video" | "documento";

export interface Atendente {
  id: string;
  auth_user_id: string | null;
  nome: string;
  papel: Papel;
  online: boolean;
  ativo: boolean;
}
export interface Conexao {
  id: string;
  canal: Canal;
  nome: string;
  identificador: string;
  status: "conectado" | "desconectado" | "aguardando_qr";
  atendente_fixo_id: string | null;
  historico_importado_em?: string | null;
}
export interface Contato {
  id: string;
  nome: string;
  telefone: string | null;
  instagram_usuario: string | null;
  foto_url: string | null;
  shopify_customer_id: string | null;
  vip: boolean;
  primeiro_contato_em: string;
}
export interface Conversa {
  id: string;
  contato_id: string;
  conexao_id: string;
  atendente_id: string | null;
  status: StatusConversa;
  ultima_mensagem_em: string | null;
  ultima_mensagem_direcao: Direcao | null;
  aguardando_resposta_desde: string | null;
  /** Encaminhada pela IA e ainda sem resposta da equipe (etiqueta "Transferida") */
  transferida_em?: string | null;
  /** Grupo de WhatsApp (fica fora da fila de atendimento) */
  grupo?: boolean;
}
export interface Mensagem {
  id: string;
  conversa_id: string;
  direcao: Direcao;
  autor_id: string | null;
  origem: Origem;
  tipo: TipoMensagem;
  texto: string | null;
  midia_url: string | null;
  transcricao: string | null;
  nota_interna: boolean;
  enviada_em: string;
  /** Nome de quem enviou (mensagens de grupo) */
  autor_nome?: string | null;
}
export interface Atendimento {
  id: string;
  conversa_id: string;
  atendente_id: string | null;
  iniciado_em: string;
  primeira_resposta_em: string | null;
  finalizado_em: string | null;
  finalizado_automatico: boolean;
  resolvido_pela_ia: boolean;
  comprou: boolean;
  valor_venda: number | null;
  resumo: string | null;
}
export interface Marcacao { id: string; nome: string; cor: string; automatica: boolean }
export interface RespostaRapida { id: string; atalho: string; texto: string; ativo: boolean }
export interface Pagamento {
  id: string;
  conversa_id: string;
  tipo: "link_mp" | "pix_manual";
  valor: number;
  link: string | null;
  status: "pendente" | "pago" | "expirado" | "cancelado";
  pago_em: string | null;
}
export interface MensagemAgendada {
  id: string;
  conversa_id: string;
  autor_id: string | null;
  texto: string;
  enviar_em: string;
  status: string;
}
export interface HorarioComercial { dia_semana: number; abre: string | null; fecha: string | null }
export interface Feriado { data: string; descricao: string | null }
export interface Conhecimento {
  id: string;
  assunto: string;
  pergunta: string;
  resposta: string;
  status: "pendente" | "aprovado" | "rejeitado";
  modo: "sugerir" | "responder_sozinha";
}
export interface FluxoEtapa {
  id: string;
  ordem: number;
  espera_horas: number;
  mensagem: string;
  so_em_horario_comercial: boolean;
}
export interface Fluxo { id: string; nome: string; gatilho: string; ativo: boolean; etapas: FluxoEtapa[] }
export type TipoPergunta = "nota_1_5" | "sim_nao" | "escolha" | "texto";
export interface Pesquisa { id: string; nome: string; ativa: boolean; enviar_apos_minutos: number }
export interface PesquisaPergunta {
  id: string;
  pesquisa_id: string;
  ordem: number;
  texto: string;
  tipo: TipoPergunta;
  opcoes: string[] | null;
  mostrar_se_pergunta_id: string | null;
  mostrar_se_resposta: string | null;
}
export interface PesquisaResposta {
  id: string;
  conversa_id: string;
  atendente_id: string | null;
  nota: number;
  comprou: boolean;
  motivo: string;
  comentario: string | null;
}

// TODO: substituir estes modelos de demonstração pelas integrações reais de Shopify e CRM.
export type StatusPedido = "NP" | "P" | "E" | "EN" | "C" | "PG";
export interface PedidoShopify { id: string; numero: string; data: string; valor: number; status: StatusPedido; nota: string | null; admin_url: string }
export interface CarrinhoShopify { itens: { nome: string; qtd: number; preco: number }[]; total: number; atualizado_em: string; link: string }
export interface ClienteShopify { pedidos_total: number; total_gasto: number; ultimos: PedidoShopify[]; carrinho: CarrinhoShopify | null; admin_cliente_url?: string }
export interface CrmCliente { segmento: string; cidade: string; aniversario: string; tamanho: string; preferencias: string }

export interface ConversaResumo {
  conversa: Conversa;
  contato: Contato;
  conexao: Conexao;
  atendente: Atendente | null;
  ultima: Mensagem | null;
  marcacoes: Marcacao[];
  carrinhoAberto: boolean;
  jaComprou: boolean;
  alertaHoras: number;
}
