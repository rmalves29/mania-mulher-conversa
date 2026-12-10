# Mania Mulher Conversa

Crie o "Atendimento Mania de Mulher": um sistema de atendimento estilo WhatsApp Web (desktop, em português do Brasil) para a loja Mania de Mulher.

IMPORTANTE SOBRE O BANCO: NÃO habilite o Lovable Cloud e NÃO crie banco, tabelas nem migrations. O backend será um Supabase EXTERNO já existente (projeto "venda_live1", ref letaopgwhwniovmwehfm), com as tabelas já criadas, que o dono vai conectar pelas integrações. Nesta primeira etapa, construa só a interface, com uma camada de dados isolada em src/lib/data (funções tipadas) usando dados de exemplo em memória, já com os tipos iguais ao schema abaixo, para depois trocar pela consulta real ao Supabase.

Schema (tabelas já existentes, prefixo atendimento_): atendentes(id, nome, papel admin|atendente, online), conexoes(id, canal whatsapp|instagram, nome, identificador, status, atendente_fixo_id), contatos(id, nome, telefone, instagram_usuario, foto_url, shopify_customer_id, vip, primeiro_contato_em), conversas(id, contato_id, conexao_id, atendente_id, status novo|em_atendimento|aguardando_cliente|finalizado, ultima_mensagem_em, ultima_mensagem_direcao, aguardando_resposta_desde), mensagens(id, conversa_id, direcao cliente|atendente|ia|sistema, autor_id, origem sistema|celular|automatica, tipo texto|imagem|audio|video|documento, texto, midia_url, transcricao, nota_interna, enviada_em), atendimentos(id, conversa_id, atendente_id, iniciado_em, primeira_resposta_em, finalizado_em, finalizado_automatico, resolvido_pela_ia, comprou, valor_venda, resumo), marcacoes(id, nome, cor, automatica), respostas_rapidas(atalho, texto), pagamentos(id, conversa_id, tipo link_mp|pix_manual, valor, link, status pendente|pago|expirado|cancelado, pago_em), horario_comercial(dia_semana, abre, fecha), config(chave, valor jsonb), fluxos/fluxo_etapas, pesquisas/pesquisa_perguntas(tipo nota_1_5|sim_nao|escolha|texto, opcoes, mostrar_se_pergunta_id, mostrar_se_resposta)/pesquisa_respostas, conhecimento(assunto, pergunta, resposta, status, modo sugerir|responder_sozinha), transferencias, mensagens_agendadas.

TELAS (rotas):
1) /atendimento — 3 colunas:
- Topo verde-escuro (#0f3d3e): nome do sistema, seletor "Todos os números", indicador "Instagram conectado". Para admin, KPIs do dia: tempo médio de resposta, média em horário comercial, conversas novas hoje, respondidas, sem resposta.
- Esquerda: busca geral (procura em nome, telefone, @instagram, número de pedido e no texto de todas as mensagens; resultado separado em Contatos e Mensagens com a palavra destacada). Filtros: Fila inteligente (ordena por mais tempo sem resposta e por clientes que já compraram), Todas, Sem resposta, Aguardando cliente (última mensagem foi da loja, não finalizada), Alerta +3h, Finalizadas, Carrinhos abertos. Cada conversa: foto de perfil (ou iniciais), selo W (WhatsApp) ou IG (Instagram), nome, etiqueta VIP, hora, prévia, etiquetas e alerta vermelho "Xh sem resposta" quando passar de 3 horas.
- Centro: chat igual WhatsApp. Cabeçalho com nome, canal, número, atendente e botões Transferir, Marcar, Finalizar atendimento. No topo do chat, "Resumo do último atendimento". Mensagens com horário, ✓✓, "Respondido em X min" abaixo das respostas, marca "enviada pelo celular" quando origem=celular, notas internas em amarelo tracejado, áudio com player e transcrição abaixo, sugestão da IA em azul com Enviar/Editar. Rodapé: abas "Mensagem" | "Nota interna"; linha única com botão anexar (foto, vídeo, documento), botão galeria, campo de texto de uma linha (digitar "/" abre as respostas rápidas), botão relógio (agendar mensagem) e microfone verde (gravar áudio); abaixo, atalhos: Rastreio, Troca, Pix, + Produto da Shopify, Link Mercado Pago, Conferir pagamento.
- Direita: perfil (foto, nome, cliente desde), cards Pedidos / Total gasto / Ticket médio; quadro laranja "Carrinho aberto na Shopify" (itens, total, há quanto tempo, botão Enviar link do carrinho); "Últimos 2 pedidos" (Shopify) com colunas Pedido (link que abre o pedido no admin da Shopify em nova aba), Data, Valor, Status com siglas NP não pago, P processando, E enviado, EN entregue, C cancelado, PG pago por link (pagamento por link aparece como "Link MP"); legenda fixa; nota do pedido em amarelo e botão "+ Nota no pedido"; "Cliente possui mais X pedidos · Ver todos"; marcações (Novo contato, Aguardando pagamento, Comprou, Troca ou devolução, Aguardando cliente, Finalizado); dados do CRM Mania de Mulher; botão azul "Resumir conversa com IA" com o resumo em tópicos.

2) /relatorio (só admin) — filtros Período, Atendente, Canal, botão Exportar. Cards: conversas novas (1ª mensagem do cliente no dia), respondidas/sem resposta, 1ª resposta em horário comercial e fora, espera média do cliente, duração média do atendimento (1ª mensagem até Finalizar, sem contar finalizações automáticas), vendas marcadas Comprou com valor, atendimentos por venda, resolvidos pela IA. Tabela por atendente (atendimentos, mensagens enviadas, 1ª resposta comercial/fora, duração média, finalizados, vendas, valor vendido, atendimentos por venda, alertas +3h, mensagens pelo celular). Gráficos: motivos dos atendimentos, conversas novas por hora (fora do horário em vermelho), lista de clientes esperando agora.

3) /admin (só admin) — cards: Números de WhatsApp (botão "+ Criar conexão" via UAZ API, gera QR Code), Instagram (Conectar Instagram), Integrações (Shopify, CRM), Mercado Pago (Conectar Mercado Pago em um clique), Horário comercial (por dia + feriados), Resposta fora do horário (liga/desliga, mensagem, dias/horários), Respostas rápidas com barra (CRUD), Inteligência artificial (base de conhecimento para revisar/aprovar; por assunto: Só sugerir / Responder sozinha), Retornos automáticos (fluxos com etapas, espera e mensagem com variáveis {nome_cliente} {atendente} {produto} {link_pagamento} {valor}; param se o cliente responder ou pagar), Aguardando cliente (lembrete após 2 dias "Oi, {nome_cliente}, tudo bem? Conseguiu verificar?" e finalizar sozinha após 7 dias), Alerta sem resposta (3 horas), Cliente VIP (critério), Pesquisa de satisfação (enviada 2h após Finalizar; editor de perguntas com caminho condicional Sim/Não; resultados: nota média, % que finalizou compra, principal motivo de compra e de não compra, nota por atendente, ver respostas), Atendentes e roteamento (lista com conversas abertas e online; transferir em massa de uma atendente para outra; regras: conversa nova vai para quem tem menos abertas, cliente que volta vai para a mesma atendente, ausente redistribui, número fixo por atendente).

Visual: limpo e profissional, fonte Inter, base #eef1f4, verde-escuro #0f3d3e como cor principal, sem gradientes nem emojis na interface, ícones lucide. Login simples com dois papéis (admin vê tudo; atendente vê as próprias conversas e não vê relatório nem admin). Use os dados de exemplo para que tudo apareça preenchido.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://mania-mulher-conversa.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/29b2c521-208b-403e-9966-81e41d45ee72).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
