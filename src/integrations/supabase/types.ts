export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.4"
  }
  public: {
    Tables: {
      abandoned_checkout_items: {
        Row: {
          abandoned_checkout_id: string
          event_type: string
          id: string
          product_title: string
          shopify_product_id: string | null
        }
        ComputedFields: never
        Insert: {
          abandoned_checkout_id: string
          event_type: string
          id?: string
          product_title: string
          shopify_product_id?: string | null
        }
        Update: {
          abandoned_checkout_id?: string
          event_type?: string
          id?: string
          product_title?: string
          shopify_product_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "abandoned_checkout_items_abandoned_checkout_id_fkey"
            columns: ["abandoned_checkout_id"]
            isOneToOne: false
            referencedRelation: "abandoned_checkouts"
            referencedColumns: ["id"]
          },
        ]
      }
      abandoned_checkouts: {
        Row: {
          abandoned_at: string
          abandonment_type: string
          cart_url: string | null
          customer_id: string | null
          id: string
          recovered: boolean
          shopify_checkout_id: string
          synced_at: string
          visit_started_at: string | null
        }
        ComputedFields: never
        Insert: {
          abandoned_at: string
          abandonment_type: string
          cart_url?: string | null
          customer_id?: string | null
          id?: string
          recovered?: boolean
          shopify_checkout_id: string
          synced_at?: string
          visit_started_at?: string | null
        }
        Update: {
          abandoned_at?: string
          abandonment_type?: string
          cart_url?: string | null
          customer_id?: string | null
          id?: string
          recovered?: boolean
          shopify_checkout_id?: string
          synced_at?: string
          visit_started_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "abandoned_checkouts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      action_templates: {
        Row: {
          channels: string[]
          created_at: string
          estimated_conversion: number | null
          id: string
          objective: string
          offer: string | null
          segment_id: string | null
          title: string
          window_hours: number | null
        }
        ComputedFields: never
        Insert: {
          channels?: string[]
          created_at?: string
          estimated_conversion?: number | null
          id?: string
          objective: string
          offer?: string | null
          segment_id?: string | null
          title: string
          window_hours?: number | null
        }
        Update: {
          channels?: string[]
          created_at?: string
          estimated_conversion?: number | null
          id?: string
          objective?: string
          offer?: string | null
          segment_id?: string | null
          title?: string
          window_hours?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "action_templates_segment_id_fkey"
            columns: ["segment_id"]
            isOneToOne: false
            referencedRelation: "segments"
            referencedColumns: ["id"]
          },
        ]
      }
      afl_tiktok_conexoes: {
        Row: {
          access_expira: string | null
          access_token: string | null
          atualizado_em: string | null
          criado_em: string | null
          refresh_expira: string | null
          refresh_token: string | null
          regiao: string | null
          shop_cipher: string | null
          shop_id: string
          shop_nome: string | null
          ultima_sync: string | null
          vendedor: string | null
        }
        ComputedFields: never
        Insert: {
          access_expira?: string | null
          access_token?: string | null
          atualizado_em?: string | null
          criado_em?: string | null
          refresh_expira?: string | null
          refresh_token?: string | null
          regiao?: string | null
          shop_cipher?: string | null
          shop_id: string
          shop_nome?: string | null
          ultima_sync?: string | null
          vendedor?: string | null
        }
        Update: {
          access_expira?: string | null
          access_token?: string | null
          atualizado_em?: string | null
          criado_em?: string | null
          refresh_expira?: string | null
          refresh_token?: string | null
          regiao?: string | null
          shop_cipher?: string | null
          shop_id?: string
          shop_nome?: string | null
          ultima_sync?: string | null
          vendedor?: string | null
        }
        Relationships: []
      }
      afl_tiktok_pedidos: {
        Row: {
          criado_em: string | null
          itens: Json | null
          moeda: string | null
          order_id: string
          shop_id: string | null
          sincronizado_em: string | null
          status: string | null
          total: number | null
        }
        ComputedFields: never
        Insert: {
          criado_em?: string | null
          itens?: Json | null
          moeda?: string | null
          order_id: string
          shop_id?: string | null
          sincronizado_em?: string | null
          status?: string | null
          total?: number | null
        }
        Update: {
          criado_em?: string | null
          itens?: Json | null
          moeda?: string | null
          order_id?: string
          shop_id?: string | null
          sincronizado_em?: string | null
          status?: string | null
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "afl_tiktok_pedidos_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "afl_tiktok_conexoes"
            referencedColumns: ["shop_id"]
          },
        ]
      }
      atendimento_atendentes: {
        Row: {
          ativo: boolean
          auth_user_id: string | null
          criado_em: string
          id: string
          nome: string
          online: boolean
          papel: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          auth_user_id?: string | null
          criado_em?: string
          id?: string
          nome: string
          online?: boolean
          papel?: string
        }
        Update: {
          ativo?: boolean
          auth_user_id?: string | null
          criado_em?: string
          id?: string
          nome?: string
          online?: boolean
          papel?: string
        }
        Relationships: []
      }
      atendimento_atendimentos: {
        Row: {
          atendente_id: string | null
          comprou: boolean
          conversa_id: string
          finalizado_automatico: boolean
          finalizado_em: string | null
          id: string
          iniciado_em: string
          pedido_shopify: string | null
          primeira_resposta_em: string | null
          resolvido_pela_ia: boolean
          resumo: string | null
          valor_venda: number | null
        }
        ComputedFields: never
        Insert: {
          atendente_id?: string | null
          comprou?: boolean
          conversa_id: string
          finalizado_automatico?: boolean
          finalizado_em?: string | null
          id?: string
          iniciado_em: string
          pedido_shopify?: string | null
          primeira_resposta_em?: string | null
          resolvido_pela_ia?: boolean
          resumo?: string | null
          valor_venda?: number | null
        }
        Update: {
          atendente_id?: string | null
          comprou?: boolean
          conversa_id?: string
          finalizado_automatico?: boolean
          finalizado_em?: string | null
          id?: string
          iniciado_em?: string
          pedido_shopify?: string | null
          primeira_resposta_em?: string | null
          resolvido_pela_ia?: boolean
          resumo?: string | null
          valor_venda?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_atendimentos_atendente_id_fkey"
            columns: ["atendente_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_atendimentos_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "atendimento_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_conexoes: {
        Row: {
          atendente_fixo_id: string | null
          canal: string
          criado_em: string
          historico_importado_em: string | null
          id: string
          identificador: string
          nome: string
          status: string
          uazapi_instancia: string | null
        }
        ComputedFields: never
        Insert: {
          atendente_fixo_id?: string | null
          canal: string
          criado_em?: string
          historico_importado_em?: string | null
          id?: string
          identificador: string
          nome: string
          status?: string
          uazapi_instancia?: string | null
        }
        Update: {
          atendente_fixo_id?: string | null
          canal?: string
          criado_em?: string
          historico_importado_em?: string | null
          id?: string
          identificador?: string
          nome?: string
          status?: string
          uazapi_instancia?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_conexoes_atendente_fixo_id_fkey"
            columns: ["atendente_fixo_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_conexoes_tokens: {
        Row: {
          conexao_id: string
          criado_em: string
          uazapi_token: string
        }
        ComputedFields: never
        Insert: {
          conexao_id: string
          criado_em?: string
          uazapi_token: string
        }
        Update: {
          conexao_id?: string
          criado_em?: string
          uazapi_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_conexoes_tokens_conexao_id_fkey"
            columns: ["conexao_id"]
            isOneToOne: true
            referencedRelation: "atendimento_conexoes"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_config: {
        Row: {
          chave: string
          valor: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          chave: string
          valor: NonNullable<Json>
        }
        Update: {
          chave?: string
          valor?: NonNullable<Json>
        }
        Relationships: []
      }
      atendimento_conhecimento: {
        Row: {
          assunto: string
          atualizado_em: string
          exemplos_mensagem_ids: string[] | null
          id: string
          modo: string
          pergunta: string
          resposta: string
          status: string
          vezes_encontrada: number | null
        }
        ComputedFields: never
        Insert: {
          assunto: string
          atualizado_em?: string
          exemplos_mensagem_ids?: string[] | null
          id?: string
          modo?: string
          pergunta: string
          resposta: string
          status?: string
          vezes_encontrada?: number | null
        }
        Update: {
          assunto?: string
          atualizado_em?: string
          exemplos_mensagem_ids?: string[] | null
          id?: string
          modo?: string
          pergunta?: string
          resposta?: string
          status?: string
          vezes_encontrada?: number | null
        }
        Relationships: []
      }
      atendimento_contatos: {
        Row: {
          criado_em: string
          crm_customer_id: string | null
          foto_atualizada_em: string | null
          foto_url: string | null
          id: string
          instagram_id: string | null
          instagram_usuario: string | null
          nome: string | null
          primeiro_contato_em: string
          shopify_customer_id: string | null
          telefone: string | null
          vip: boolean
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          crm_customer_id?: string | null
          foto_atualizada_em?: string | null
          foto_url?: string | null
          id?: string
          instagram_id?: string | null
          instagram_usuario?: string | null
          nome?: string | null
          primeiro_contato_em?: string
          shopify_customer_id?: string | null
          telefone?: string | null
          vip?: boolean
        }
        Update: {
          criado_em?: string
          crm_customer_id?: string | null
          foto_atualizada_em?: string | null
          foto_url?: string | null
          id?: string
          instagram_id?: string | null
          instagram_usuario?: string | null
          nome?: string | null
          primeiro_contato_em?: string
          shopify_customer_id?: string | null
          telefone?: string | null
          vip?: boolean
        }
        Relationships: []
      }
      atendimento_conversas: {
        Row: {
          aguardando_resposta_desde: string | null
          atendente_id: string | null
          conexao_id: string
          contato_id: string
          grupo: boolean
          id: string
          status: string
          transferida_em: string | null
          ultima_mensagem_direcao: string | null
          ultima_mensagem_em: string | null
        }
        ComputedFields: never
        Insert: {
          aguardando_resposta_desde?: string | null
          atendente_id?: string | null
          conexao_id: string
          contato_id: string
          grupo?: boolean
          id?: string
          status?: string
          transferida_em?: string | null
          ultima_mensagem_direcao?: string | null
          ultima_mensagem_em?: string | null
        }
        Update: {
          aguardando_resposta_desde?: string | null
          atendente_id?: string | null
          conexao_id?: string
          contato_id?: string
          grupo?: boolean
          id?: string
          status?: string
          transferida_em?: string | null
          ultima_mensagem_direcao?: string | null
          ultima_mensagem_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_conversas_atendente_id_fkey"
            columns: ["atendente_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_conversas_conexao_id_fkey"
            columns: ["conexao_id"]
            isOneToOne: false
            referencedRelation: "atendimento_conexoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_conversas_contato_id_fkey"
            columns: ["contato_id"]
            isOneToOne: false
            referencedRelation: "atendimento_contatos"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_feriados: {
        Row: {
          data: string
          descricao: string | null
        }
        ComputedFields: never
        Insert: {
          data: string
          descricao?: string | null
        }
        Update: {
          data?: string
          descricao?: string | null
        }
        Relationships: []
      }
      atendimento_fluxo_agendamentos: {
        Row: {
          cancelado_motivo: string | null
          conversa_id: string
          enviar_em: string
          etapa_id: string
          id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          cancelado_motivo?: string | null
          conversa_id: string
          enviar_em: string
          etapa_id: string
          id?: string
          status?: string
        }
        Update: {
          cancelado_motivo?: string | null
          conversa_id?: string
          enviar_em?: string
          etapa_id?: string
          id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_fluxo_agendamentos_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "atendimento_conversas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_fluxo_agendamentos_etapa_id_fkey"
            columns: ["etapa_id"]
            isOneToOne: false
            referencedRelation: "atendimento_fluxo_etapas"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_fluxo_etapas: {
        Row: {
          esperar_minutos: number
          fluxo_id: string
          id: string
          mensagem: string
          ordem: number
          so_em_horario_comercial: boolean
        }
        ComputedFields: never
        Insert: {
          esperar_minutos: number
          fluxo_id: string
          id?: string
          mensagem: string
          ordem: number
          so_em_horario_comercial?: boolean
        }
        Update: {
          esperar_minutos?: number
          fluxo_id?: string
          id?: string
          mensagem?: string
          ordem?: number
          so_em_horario_comercial?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_fluxo_etapas_fluxo_id_fkey"
            columns: ["fluxo_id"]
            isOneToOne: false
            referencedRelation: "atendimento_fluxos"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_fluxos: {
        Row: {
          ativo: boolean
          gatilho: string
          id: string
          marcacao_id: string | null
          nome: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          gatilho: string
          id?: string
          marcacao_id?: string | null
          nome: string
        }
        Update: {
          ativo?: boolean
          gatilho?: string
          id?: string
          marcacao_id?: string | null
          nome?: string
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_fluxos_marcacao_id_fkey"
            columns: ["marcacao_id"]
            isOneToOne: false
            referencedRelation: "atendimento_marcacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_horario_comercial: {
        Row: {
          abre: string | null
          dia_semana: number
          fecha: string | null
        }
        ComputedFields: never
        Insert: {
          abre?: string | null
          dia_semana: number
          fecha?: string | null
        }
        Update: {
          abre?: string | null
          dia_semana?: number
          fecha?: string | null
        }
        Relationships: []
      }
      atendimento_integracoes_tokens: {
        Row: {
          atualizado_em: string
          chave: string
          valor: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          chave: string
          valor: NonNullable<Json>
        }
        Update: {
          atualizado_em?: string
          chave?: string
          valor?: NonNullable<Json>
        }
        Relationships: []
      }
      atendimento_marcacoes: {
        Row: {
          automatica: boolean
          cor: string | null
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          automatica?: boolean
          cor?: string | null
          id?: string
          nome: string
        }
        Update: {
          automatica?: boolean
          cor?: string | null
          id?: string
          nome?: string
        }
        Relationships: []
      }
      atendimento_marcacoes_atendimento: {
        Row: {
          atendimento_id: string
          marcacao_id: string
        }
        ComputedFields: never
        Insert: {
          atendimento_id: string
          marcacao_id: string
        }
        Update: {
          atendimento_id?: string
          marcacao_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_marcacoes_atendimento_atendimento_id_fkey"
            columns: ["atendimento_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_marcacoes_atendimento_marcacao_id_fkey"
            columns: ["marcacao_id"]
            isOneToOne: false
            referencedRelation: "atendimento_marcacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_mensagens: {
        Row: {
          autor_id: string | null
          autor_nome: string | null
          busca: unknown
          conversa_id: string
          direcao: string
          enviada_em: string
          id: string
          id_externo: string | null
          midia_url: string | null
          nota_interna: boolean
          origem: string
          produto_shopify_id: string | null
          texto: string | null
          tipo: string
          transcricao: string | null
        }
        ComputedFields: never
        Insert: {
          autor_id?: string | null
          autor_nome?: string | null
          busca?: never
          conversa_id: string
          direcao: string
          enviada_em: string
          id?: string
          id_externo?: string | null
          midia_url?: string | null
          nota_interna?: boolean
          origem?: string
          produto_shopify_id?: string | null
          texto?: string | null
          tipo?: string
          transcricao?: string | null
        }
        Update: {
          autor_id?: string | null
          autor_nome?: string | null
          busca?: never
          conversa_id?: string
          direcao?: string
          enviada_em?: string
          id?: string
          id_externo?: string | null
          midia_url?: string | null
          nota_interna?: boolean
          origem?: string
          produto_shopify_id?: string | null
          texto?: string | null
          tipo?: string
          transcricao?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_mensagens_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_mensagens_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "atendimento_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_mensagens_agendadas: {
        Row: {
          autor_id: string | null
          conversa_id: string
          enviar_em: string
          id: string
          status: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          autor_id?: string | null
          conversa_id: string
          enviar_em: string
          id?: string
          status?: string
          texto: string
        }
        Update: {
          autor_id?: string | null
          conversa_id?: string
          enviar_em?: string
          id?: string
          status?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_mensagens_agendadas_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_mensagens_agendadas_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "atendimento_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_pagamentos: {
        Row: {
          atendente_id: string | null
          atendimento_id: string | null
          conversa_id: string
          criado_em: string
          descricao: string | null
          id: string
          link: string | null
          mp_payment_id: string | null
          mp_preference_id: string | null
          pago_em: string | null
          status: string
          tipo: string
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          atendente_id?: string | null
          atendimento_id?: string | null
          conversa_id: string
          criado_em?: string
          descricao?: string | null
          id?: string
          link?: string | null
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          pago_em?: string | null
          status?: string
          tipo?: string
          valor?: number | null
        }
        Update: {
          atendente_id?: string | null
          atendimento_id?: string | null
          conversa_id?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          link?: string | null
          mp_payment_id?: string | null
          mp_preference_id?: string | null
          pago_em?: string | null
          status?: string
          tipo?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_pagamentos_atendente_id_fkey"
            columns: ["atendente_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_pagamentos_atendimento_id_fkey"
            columns: ["atendimento_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_pagamentos_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "atendimento_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_pesquisa_perguntas: {
        Row: {
          id: string
          mostrar_se_pergunta_id: string | null
          mostrar_se_resposta: string | null
          opcoes: string[] | null
          ordem: number
          pesquisa_id: string
          texto: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          mostrar_se_pergunta_id?: string | null
          mostrar_se_resposta?: string | null
          opcoes?: string[] | null
          ordem: number
          pesquisa_id: string
          texto: string
          tipo: string
        }
        Update: {
          id?: string
          mostrar_se_pergunta_id?: string | null
          mostrar_se_resposta?: string | null
          opcoes?: string[] | null
          ordem?: number
          pesquisa_id?: string
          texto?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_pesquisa_perguntas_mostrar_se_pergunta_id_fkey"
            columns: ["mostrar_se_pergunta_id"]
            isOneToOne: false
            referencedRelation: "atendimento_pesquisa_perguntas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_pesquisa_perguntas_pesquisa_id_fkey"
            columns: ["pesquisa_id"]
            isOneToOne: false
            referencedRelation: "atendimento_pesquisas"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_pesquisa_respostas: {
        Row: {
          atendente_id: string | null
          atendimento_id: string
          id: string
          nota: number | null
          pergunta_id: string
          respondida_em: string
          resposta: string | null
        }
        ComputedFields: never
        Insert: {
          atendente_id?: string | null
          atendimento_id: string
          id?: string
          nota?: number | null
          pergunta_id: string
          respondida_em?: string
          resposta?: string | null
        }
        Update: {
          atendente_id?: string | null
          atendimento_id?: string
          id?: string
          nota?: number | null
          pergunta_id?: string
          respondida_em?: string
          resposta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_pesquisa_respostas_atendente_id_fkey"
            columns: ["atendente_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_pesquisa_respostas_atendimento_id_fkey"
            columns: ["atendimento_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendimentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_pesquisa_respostas_pergunta_id_fkey"
            columns: ["pergunta_id"]
            isOneToOne: false
            referencedRelation: "atendimento_pesquisa_perguntas"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_pesquisas: {
        Row: {
          ativa: boolean
          enviar_apos_minutos: number
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          ativa?: boolean
          enviar_apos_minutos?: number
          id?: string
          nome: string
        }
        Update: {
          ativa?: boolean
          enviar_apos_minutos?: number
          id?: string
          nome?: string
        }
        Relationships: []
      }
      atendimento_respostas_rapidas: {
        Row: {
          atalho: string
          ativo: boolean
          id: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          atalho: string
          ativo?: boolean
          id?: string
          texto: string
        }
        Update: {
          atalho?: string
          ativo?: boolean
          id?: string
          texto?: string
        }
        Relationships: []
      }
      atendimento_sugestoes: {
        Row: {
          codigo: number
          conhecimento_id: string | null
          conversa_id: string | null
          criado_em: string
          decidido_em: string | null
          grupo_msg_id: string | null
          id: string
          mensagem_id: string | null
          pergunta: string
          resposta_final: string | null
          status: string
          sugestao: string
        }
        ComputedFields: never
        Insert: {
          codigo?: number
          conhecimento_id?: string | null
          conversa_id?: string | null
          criado_em?: string
          decidido_em?: string | null
          grupo_msg_id?: string | null
          id?: string
          mensagem_id?: string | null
          pergunta: string
          resposta_final?: string | null
          status?: string
          sugestao: string
        }
        Update: {
          codigo?: number
          conhecimento_id?: string | null
          conversa_id?: string | null
          criado_em?: string
          decidido_em?: string | null
          grupo_msg_id?: string | null
          id?: string
          mensagem_id?: string | null
          pergunta?: string
          resposta_final?: string | null
          status?: string
          sugestao?: string
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_sugestoes_conhecimento_id_fkey"
            columns: ["conhecimento_id"]
            isOneToOne: false
            referencedRelation: "atendimento_conhecimento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_sugestoes_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "atendimento_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
      atendimento_transferencias: {
        Row: {
          conversa_id: string
          criada_em: string
          de_atendente_id: string | null
          feita_por: string | null
          id: string
          nota: string | null
          para_atendente_id: string | null
        }
        ComputedFields: never
        Insert: {
          conversa_id: string
          criada_em?: string
          de_atendente_id?: string | null
          feita_por?: string | null
          id?: string
          nota?: string | null
          para_atendente_id?: string | null
        }
        Update: {
          conversa_id?: string
          criada_em?: string
          de_atendente_id?: string | null
          feita_por?: string | null
          id?: string
          nota?: string | null
          para_atendente_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "atendimento_transferencias_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "atendimento_conversas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_transferencias_de_atendente_id_fkey"
            columns: ["de_atendente_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_transferencias_feita_por_fkey"
            columns: ["feita_por"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "atendimento_transferencias_para_atendente_id_fkey"
            columns: ["para_atendente_id"]
            isOneToOne: false
            referencedRelation: "atendimento_atendentes"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          body: string
          clicks: number | null
          failed: number | null
          id: string
          recipients: number | null
          sent_at: string | null
          title: string
          unsubscribed: number | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          clicks?: number | null
          failed?: number | null
          id?: string
          recipients?: number | null
          sent_at?: string | null
          title: string
          unsubscribed?: number | null
          url?: string | null
        }
        Update: {
          body?: string
          clicks?: number | null
          failed?: number | null
          id?: string
          recipients?: number | null
          sent_at?: string | null
          title?: string
          unsubscribed?: number | null
          url?: string | null
        }
        Relationships: []
      }
      channel_costs: {
        Row: {
          channel: string
          cost_per_send: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          cost_per_send?: number
          updated_at?: string
        }
        Update: {
          channel?: string
          cost_per_send?: number
          updated_at?: string
        }
        Relationships: []
      }
      crm_edges: {
        Row: {
          created_at: string
          from_id: string
          from_type: string
          id: string
          metadata: NonNullable<Json>
          relation: string
          to_id: string
          to_type: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_id: string
          from_type: string
          id?: string
          metadata?: NonNullable<Json>
          relation: string
          to_id: string
          to_type: string
          weight?: number
        }
        Update: {
          created_at?: string
          from_id?: string
          from_type?: string
          id?: string
          metadata?: NonNullable<Json>
          relation?: string
          to_id?: string
          to_type?: string
          weight?: number
        }
        Relationships: []
      }
      customers: {
        Row: {
          created_at: string
          email: string | null
          first_name: string | null
          first_order_at: string | null
          id: string
          last_name: string | null
          last_order_at: string | null
          orders_count: number
          phone: string | null
          shopify_customer_id: string | null
          total_spent: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          first_name?: string | null
          first_order_at?: string | null
          id?: string
          last_name?: string | null
          last_order_at?: string | null
          orders_count?: number
          phone?: string | null
          shopify_customer_id?: string | null
          total_spent?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          first_name?: string | null
          first_order_at?: string | null
          id?: string
          last_name?: string | null
          last_order_at?: string | null
          orders_count?: number
          phone?: string | null
          shopify_customer_id?: string | null
          total_spent?: number
          updated_at?: string
        }
        Relationships: []
      }
      nfa_canais: {
        Row: {
          atualizado_em: string
          bling_loja_id: number
          campanha_fim: string | null
          campanha_inicio: string | null
          criado_em: string
          desconto_pct: number
          emitir_nota: boolean
          id: string
          nome: string
          oculto: boolean
          processar_desde: string
          simulacao: boolean
          situacoes_ids: number[]
          tipo: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          bling_loja_id: number
          campanha_fim?: string | null
          campanha_inicio?: string | null
          criado_em?: string
          desconto_pct?: number
          emitir_nota?: boolean
          id?: string
          nome: string
          oculto?: boolean
          processar_desde?: string
          simulacao?: boolean
          situacoes_ids?: number[]
          tipo?: string | null
          user_id: string
        }
        Update: {
          atualizado_em?: string
          bling_loja_id?: number
          campanha_fim?: string | null
          campanha_inicio?: string | null
          criado_em?: string
          desconto_pct?: number
          emitir_nota?: boolean
          id?: string
          nome?: string
          oculto?: boolean
          processar_desde?: string
          simulacao?: boolean
          situacoes_ids?: number[]
          tipo?: string | null
          user_id?: string
        }
        Relationships: []
      }
      nfa_contas_bling: {
        Row: {
          access_token: string | null
          atualizado_em: string
          conectado_em: string | null
          expira_em: string | null
          refresh_token: string | null
          status: string
          ultimo_erro: string | null
          ultimo_processamento: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          atualizado_em?: string
          conectado_em?: string | null
          expira_em?: string | null
          refresh_token?: string | null
          status?: string
          ultimo_erro?: string | null
          ultimo_processamento?: string | null
          user_id: string
        }
        Update: {
          access_token?: string | null
          atualizado_em?: string
          conectado_em?: string | null
          expira_em?: string | null
          refresh_token?: string | null
          status?: string
          ultimo_erro?: string | null
          ultimo_processamento?: string | null
          user_id?: string
        }
        Relationships: []
      }
      nfa_oauth_estados: {
        Row: {
          criado_em: string
          expira_em: string
          state: string
          usado_em: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          expira_em: string
          state: string
          usado_em?: string | null
          user_id: string
        }
        Update: {
          criado_em?: string
          expira_em?: string
          state?: string
          usado_em?: string | null
          user_id?: string
        }
        Relationships: []
      }
      nfa_pedidos: {
        Row: {
          acao: string
          bling_pedido_id: number
          campanha_pct: number | null
          canal_id: string | null
          data_pedido: string | null
          desconto_antes: number | null
          desconto_depois: number | null
          erro: string | null
          frete: number | null
          id: string
          motivo: string | null
          nfe_id: number | null
          nfe_numero: string | null
          nfe_situacao: string | null
          numero: string | null
          numero_loja: string | null
          processado_em: string
          simulacao: boolean
          tentativas: number
          total_antes: number | null
          total_final: number | null
          total_produtos: number | null
          user_id: string
          valor_pago: number | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          bling_pedido_id: number
          campanha_pct?: number | null
          canal_id?: string | null
          data_pedido?: string | null
          desconto_antes?: number | null
          desconto_depois?: number | null
          erro?: string | null
          frete?: number | null
          id?: string
          motivo?: string | null
          nfe_id?: number | null
          nfe_numero?: string | null
          nfe_situacao?: string | null
          numero?: string | null
          numero_loja?: string | null
          processado_em?: string
          simulacao?: boolean
          tentativas?: number
          total_antes?: number | null
          total_final?: number | null
          total_produtos?: number | null
          user_id: string
          valor_pago?: number | null
        }
        Update: {
          acao?: string
          bling_pedido_id?: number
          campanha_pct?: number | null
          canal_id?: string | null
          data_pedido?: string | null
          desconto_antes?: number | null
          desconto_depois?: number | null
          erro?: string | null
          frete?: number | null
          id?: string
          motivo?: string | null
          nfe_id?: number | null
          nfe_numero?: string | null
          nfe_situacao?: string | null
          numero?: string | null
          numero_loja?: string | null
          processado_em?: string
          simulacao?: boolean
          tentativas?: number
          total_antes?: number | null
          total_final?: number | null
          total_produtos?: number | null
          user_id?: string
          valor_pago?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "nfa_pedidos_canal_id_fkey"
            columns: ["canal_id"]
            isOneToOne: false
            referencedRelation: "nfa_canais"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          id: string
          order_id: string
          price: number
          product_title: string
          quantity: number
          shopify_product_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          order_id: string
          price?: number
          product_title: string
          quantity?: number
          shopify_product_id?: string | null
        }
        Update: {
          id?: string
          order_id?: string
          price?: number
          product_title?: string
          quantity?: number
          shopify_product_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          city: string | null
          currency: string
          customer_id: string | null
          financial_status: string | null
          id: string
          landing_site: string | null
          order_number: string | null
          ordered_at: string
          province: string | null
          referrer_url: string | null
          shopify_order_id: string
          source_name: string | null
          synced_at: string
          total_price: number
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          currency?: string
          customer_id?: string | null
          financial_status?: string | null
          id?: string
          landing_site?: string | null
          order_number?: string | null
          ordered_at: string
          province?: string | null
          referrer_url?: string | null
          shopify_order_id: string
          source_name?: string | null
          synced_at?: string
          total_price?: number
        }
        Update: {
          city?: string | null
          currency?: string
          customer_id?: string | null
          financial_status?: string | null
          id?: string
          landing_site?: string | null
          order_number?: string | null
          ordered_at?: string
          province?: string | null
          referrer_url?: string | null
          shopify_order_id?: string
          source_name?: string | null
          synced_at?: string
          total_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      request_events: {
        Row: {
          author: string
          created_at: string
          id: string
          message: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          author?: string
          created_at?: string
          id?: string
          message: string
          request_id: string
        }
        Update: {
          author?: string
          created_at?: string
          id?: string
          message?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "return_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      retention_offer_impressions: {
        Row: {
          cpf: string
          id: string
          request_id: string
          shown_at: string
        }
        ComputedFields: never
        Insert: {
          cpf: string
          id?: string
          request_id: string
          shown_at?: string
        }
        Update: {
          cpf?: string
          id?: string
          request_id?: string
          shown_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "retention_offer_impressions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "return_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      return_items: {
        Row: {
          action: Database["public"]["Enums"]["item_action"]
          created_at: string
          id: string
          notes: string | null
          photos: string[]
          product_id: string | null
          product_image: string | null
          product_name: string
          quantity: number
          reason: string
          request_id: string
          unit_price: number
          variant: string | null
        }
        ComputedFields: never
        Insert: {
          action: Database["public"]["Enums"]["item_action"]
          created_at?: string
          id?: string
          notes?: string | null
          photos?: string[]
          product_id?: string | null
          product_image?: string | null
          product_name: string
          quantity?: number
          reason: string
          request_id: string
          unit_price?: number
          variant?: string | null
        }
        Update: {
          action?: Database["public"]["Enums"]["item_action"]
          created_at?: string
          id?: string
          notes?: string | null
          photos?: string[]
          product_id?: string | null
          product_image?: string | null
          product_name?: string
          quantity?: number
          reason?: string
          request_id?: string
          unit_price?: number
          variant?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "return_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "return_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      return_requests: {
        Row: {
          address: NonNullable<Json>
          admin_notes: string | null
          completed_at: string | null
          correios_prepostagem_id: string | null
          coupon_code: string | null
          coupon_created_at: string | null
          coupon_sent_at: string | null
          cpf: string | null
          created_at: string
          customer_email: string | null
          customer_name: string | null
          customer_phone: string | null
          deadline_at: string | null
          delivered_at: string | null
          exception_reason: string | null
          id: string
          is_exception: boolean
          order_number: string
          order_snapshot: NonNullable<Json>
          posting_code: string | null
          protocol: string
          refund_amount: number | null
          reversa_entregue_em: string | null
          reversa_previsao_entrega: string | null
          reversa_status: string | null
          reversa_status_checked_at: string | null
          shipping_method: string | null
          status: Database["public"]["Enums"]["request_status"]
          terms_accepted_at: string | null
          tracking_code: string | null
          updated_at: string
          whatsapp_sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: NonNullable<Json>
          admin_notes?: string | null
          completed_at?: string | null
          correios_prepostagem_id?: string | null
          coupon_code?: string | null
          coupon_created_at?: string | null
          coupon_sent_at?: string | null
          cpf?: string | null
          created_at?: string
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          deadline_at?: string | null
          delivered_at?: string | null
          exception_reason?: string | null
          id?: string
          is_exception?: boolean
          order_number: string
          order_snapshot?: NonNullable<Json>
          posting_code?: string | null
          protocol?: string
          refund_amount?: number | null
          reversa_entregue_em?: string | null
          reversa_previsao_entrega?: string | null
          reversa_status?: string | null
          reversa_status_checked_at?: string | null
          shipping_method?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          terms_accepted_at?: string | null
          tracking_code?: string | null
          updated_at?: string
          whatsapp_sent_at?: string | null
        }
        Update: {
          address?: NonNullable<Json>
          admin_notes?: string | null
          completed_at?: string | null
          correios_prepostagem_id?: string | null
          coupon_code?: string | null
          coupon_created_at?: string | null
          coupon_sent_at?: string | null
          cpf?: string | null
          created_at?: string
          customer_email?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          deadline_at?: string | null
          delivered_at?: string | null
          exception_reason?: string | null
          id?: string
          is_exception?: boolean
          order_number?: string
          order_snapshot?: NonNullable<Json>
          posting_code?: string | null
          protocol?: string
          refund_amount?: number | null
          reversa_entregue_em?: string | null
          reversa_previsao_entrega?: string | null
          reversa_status?: string | null
          reversa_status_checked_at?: string | null
          shipping_method?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          terms_accepted_at?: string | null
          tracking_code?: string | null
          updated_at?: string
          whatsapp_sent_at?: string | null
        }
        Relationships: []
      }
      scheduled_actions: {
        Row: {
          actual_revenue: number | null
          channels: string[]
          computed_cost: number
          created_at: string
          estimated_conversion: number | null
          id: string
          objective: string
          offer: string | null
          projected_revenue: number
          scheduled_date: string
          segment_id: string | null
          status: string
          template_id: string | null
          title: string
          updated_at: string
          window_hours: number | null
        }
        ComputedFields: never
        Insert: {
          actual_revenue?: number | null
          channels?: string[]
          computed_cost?: number
          created_at?: string
          estimated_conversion?: number | null
          id?: string
          objective: string
          offer?: string | null
          projected_revenue?: number
          scheduled_date: string
          segment_id?: string | null
          status?: string
          template_id?: string | null
          title: string
          updated_at?: string
          window_hours?: number | null
        }
        Update: {
          actual_revenue?: number | null
          channels?: string[]
          computed_cost?: number
          created_at?: string
          estimated_conversion?: number | null
          id?: string
          objective?: string
          offer?: string | null
          projected_revenue?: number
          scheduled_date?: string
          segment_id?: string | null
          status?: string
          template_id?: string | null
          title?: string
          updated_at?: string
          window_hours?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_actions_segment_id_fkey"
            columns: ["segment_id"]
            isOneToOne: false
            referencedRelation: "segments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scheduled_actions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "action_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      segments: {
        Row: {
          created_at: string
          description: string | null
          id: string
          member_count: number
          member_count_updated_at: string | null
          name: string
          rule_key: string
          rule_params: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          member_count?: number
          member_count_updated_at?: string | null
          name: string
          rule_key: string
          rule_params?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          member_count?: number
          member_count_updated_at?: string | null
          name?: string
          rule_key?: string
          rule_params?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      store_settings: {
        Row: {
          correios_cartao_postagem: string | null
          correios_codigo_acesso: string | null
          correios_codigo_servico_reversa: string | null
          correios_contrato: string | null
          correios_dr: string | null
          correios_usuario: string | null
          id: boolean
          retention_offer_max_times: string | null
          retention_offer_message: string | null
          retention_offer_percent: string | null
          retention_offer_window_days: string | null
          shopify_admin_access_token: string | null
          shopify_client_id: string | null
          shopify_client_secret: string | null
          shopify_store_domain: string | null
          store_return_city: string | null
          store_return_cnpj: string | null
          store_return_complement: string | null
          store_return_district: string | null
          store_return_email: string | null
          store_return_name: string | null
          store_return_number: string | null
          store_return_phone: string | null
          store_return_state: string | null
          store_return_street: string | null
          store_return_zip: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          correios_cartao_postagem?: string | null
          correios_codigo_acesso?: string | null
          correios_codigo_servico_reversa?: string | null
          correios_contrato?: string | null
          correios_dr?: string | null
          correios_usuario?: string | null
          id?: boolean
          retention_offer_max_times?: string | null
          retention_offer_message?: string | null
          retention_offer_percent?: string | null
          retention_offer_window_days?: string | null
          shopify_admin_access_token?: string | null
          shopify_client_id?: string | null
          shopify_client_secret?: string | null
          shopify_store_domain?: string | null
          store_return_city?: string | null
          store_return_cnpj?: string | null
          store_return_complement?: string | null
          store_return_district?: string | null
          store_return_email?: string | null
          store_return_name?: string | null
          store_return_number?: string | null
          store_return_phone?: string | null
          store_return_state?: string | null
          store_return_street?: string | null
          store_return_zip?: string | null
          updated_at?: string
        }
        Update: {
          correios_cartao_postagem?: string | null
          correios_codigo_acesso?: string | null
          correios_codigo_servico_reversa?: string | null
          correios_contrato?: string | null
          correios_dr?: string | null
          correios_usuario?: string | null
          id?: boolean
          retention_offer_max_times?: string | null
          retention_offer_message?: string | null
          retention_offer_percent?: string | null
          retention_offer_window_days?: string | null
          shopify_admin_access_token?: string | null
          shopify_client_id?: string | null
          shopify_client_secret?: string | null
          shopify_store_domain?: string | null
          store_return_city?: string | null
          store_return_cnpj?: string | null
          store_return_complement?: string | null
          store_return_district?: string | null
          store_return_email?: string | null
          store_return_name?: string | null
          store_return_number?: string | null
          store_return_phone?: string | null
          store_return_state?: string | null
          store_return_street?: string | null
          store_return_zip?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      subscribers: {
        Row: {
          auth: string
          created_at: string | null
          endpoint: string
          id: string
          label: string | null
          origin: string | null
          p256dh: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string | null
          endpoint: string
          id?: string
          label?: string | null
          origin?: string | null
          p256dh: string
        }
        Update: {
          auth?: string
          created_at?: string | null
          endpoint?: string
          id?: string
          label?: string | null
          origin?: string | null
          p256dh?: string
        }
        Relationships: []
      }
    }
    Views: {
      nfa_minha_conta: {
        Row: {
          conectado_em: string | null
          expira_em: string | null
          status: string | null
          ultimo_erro: string | null
          ultimo_processamento: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          conectado_em?: string | null
          expira_em?: string | null
          status?: string | null
          ultimo_erro?: string | null
          ultimo_processamento?: string | null
          user_id?: string | null
        }
        Update: {
          conectado_em?: string | null
          expira_em?: string | null
          status?: string | null
          ultimo_erro?: string | null
          ultimo_processamento?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      afl_limpeza_retencao: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      atendimento_eh_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      atendimento_eh_equipe: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      atendimento_meu_id: { Args: Record<PropertyKey, never>; Returns: string }
      atendimento_ultimas_mensagens: {
        Args: { ids: string[] }
        Returns: {
          autor_id: string | null
          autor_nome: string | null
          busca: unknown
          conversa_id: string
          direcao: string
          enviada_em: string
          id: string
          id_externo: string | null
          midia_url: string | null
          nota_interna: boolean
          origem: string
          produto_shopify_id: string | null
          texto: string | null
          tipo: string
          transcricao: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "atendimento_mensagens"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      atendimento_ultimos_atendimentos: {
        Args: { ids: string[] }
        Returns: {
          atendente_id: string | null
          comprou: boolean
          conversa_id: string
          finalizado_automatico: boolean
          finalizado_em: string | null
          id: string
          iniciado_em: string
          pedido_shopify: string | null
          primeira_resposta_em: string | null
          resolvido_pela_ia: boolean
          resumo: string | null
          valor_venda: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "atendimento_atendimentos"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      atendimento_vejo_conversa: { Args: { c: string }; Returns: boolean }
    }
    Enums: {
      item_action: "trocar" | "devolver"
      request_status:
        | "rascunho"
        | "aguardando_analise"
        | "aprovada"
        | "recusada"
        | "postada"
        | "recebida"
        | "concluida"
        | "cancelada"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      item_action: ["trocar", "devolver"],
      request_status: [
        "rascunho",
        "aguardando_analise",
        "aprovada",
        "recusada",
        "postada",
        "recebida",
        "concluida",
        "cancelada",
      ],
    },
  },
} as const
