# Histórico máximo de WhatsApp

## Comportamento

- Novos pareamentos pedem `history_days: 0`: o máximo documentado pela UAZ (atualmente 365 dias). Não desconecta nem repareia números existentes.
- Recuperação sob demanda não descarta mensagens por data. Conversas antigas também entram na varredura.
- `/message/find` é percorrido em páginas de 100 mensagens, uma conversa por chamada. Depois, `/message/history-sync` pede o que o celular ainda disponibiliza.
- O cursor da varredura é persistido no servidor em `atendimento_integracoes_tokens`, com prefixo `historico_cursor:`. Abrir o admin ou usar Importar conversas retoma a página salva. Não há mudança de schema.
- O receptor segue `next_request` mesmo se a mensagem-âncora ainda não foi salva localmente. Não exige que a data dessa mensagem esteja dentro de seis meses.
- Apenas `has_more: false`, sem erro, confirma o início daquela conversa. `completed`, ausência de próxima página e timeout não comprovam histórico completo.
- Resultados e falhas ficam em chaves `historico_resultado:` e `historico_falha:`, acessíveis só no servidor. A tela mostra contagens de pedidos, não promete totalidade de conversas.
- Uma falha ao gravar uma página impede avanço do cursor. Falhas de lote no webhook são registradas e devolvem HTTP 500; a UAZ não garante nova entrega automática, por isso é necessária reconciliação pela varredura.

## Limitações e cuidados operacionais

O celular pode disponibilizar apenas parte do histórico. Mantenha-o conectado e com WhatsApp ativo quando necessário. A opção de maior período só vale para um novo pareamento e não modifica um QR já emitido.

A descoberta de conversas ainda depende da tela de administração aberta. Ao fechá-la, os pedidos já iniciados continuam pelos webhooks, mas a descoberta de novas conversas só retoma ao reabrir o admin ou usar Importar conversas. Isto não implementa um agendador permanente de importação.

O provedor ordena a lista de conversas por última mensagem; mensagens novas podem mudar a posição durante a varredura. A conversa em paginação fica fixada no cursor, mas é recomendada uma segunda varredura para reconciliação da lista inteira. Importações repetidas usam a deduplicação existente por conversa e ID externo. Não execute duas varreduras manuais simultâneas da mesma conexão.

Pedidos inconclusivos e falhas permanecem no diagnóstico até revisão; uma nova tentativa não apaga evidências anteriores automaticamente. Não é um contador de conversas ainda ausentes.

Instagram não foi alterado neste lote.

## Validação

`npm run test:history` (Node 24): executa os handlers reais com banco e provedor simulados, sem mensagens ou dados de clientes.

Cobertura: mensagens com mais de seis meses; paginação além de 100 mensagens; retomada da página salva; máximo no QR; cursor recebido antes da âncora local; status completo, parcial e inconclusivo; falta de acesso; falha de banco/serviço; exclusão de grupos.

Também executar `npm test`, `npm run build` e `deno check` nas duas funções antes da liberação.

## Publicação e teste real

1. Publicar `atendimento-whatsapp` e `atendimento-whatsapp-webhook` com os arquivos de `_shared` deste mesmo commit. Preservar a configuração de autenticação e os segredos existentes. A função de gestão continua validando usuário e papel de administrador.
2. Sincronizar e publicar a interface no Lovable.
3. Usar um número de teste, sem desconectar números de atendimento. Para verificar a opção de maior período, gerar um QR novo depois da atualização.
4. Comparar mensagens antigas e recentes conhecidas no celular com as importadas; verificar ambos os sentidos e datas.
5. Interromper e retomar a varredura; repetir importação e conferir IDs externos sem duplicação. Simular falha apenas fora de produção.
6. Confirmar o resultado de cada pedido no diagnóstico, sem tratar aceitação da solicitação como histórico completo.

Nenhum teste automatizado envia WhatsApp, reconecta números ou altera produção.

Referências: https://docs.uazapi.com/webhook/history e https://docs.uazapi.com/openapi-bundled.json.
