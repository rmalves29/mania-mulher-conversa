// Apaga uma conexão (número de WhatsApp ou conta do Instagram) e tudo que pertence a ela no atendimento.
// Ordem: arquivos no armazenamento → registros filhos → conversas → contatos que ficaram sem conversa → tokens → conexão.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const BUCKET = "atendimento-midias";

async function idsEmLotes(db: SupabaseClient, tabela: string, coluna: string, valores: string[], campo = "id") {
  const ids: string[] = [];
  for (let i = 0; i < valores.length; i += 200) {
    const { data, error } = await db.from(tabela).select(campo).in(coluna, valores.slice(i, i + 200)).limit(100000);
    if (error) throw error;
    ids.push(...(data || []).map((r: any) => String(r[campo])));
  }
  return ids;
}

async function apagarEmLotes(db: SupabaseClient, tabela: string, coluna: string, valores: string[]) {
  for (let i = 0; i < valores.length; i += 200) {
    const { error } = await db.from(tabela).delete().in(coluna, valores.slice(i, i + 200));
    if (error) throw new Error(`${tabela}: ${error.message}`);
  }
}

export async function apagarConexao(db: SupabaseClient, conexaoId: string) {
  const { data: convs, error } = await db.from("atendimento_conversas").select("id, contato_id").eq("conexao_id", conexaoId).limit(100000);
  if (error) throw error;
  const conversaIds = (convs || []).map((c: any) => String(c.id));
  const contatoIds = [...new Set((convs || []).map((c: any) => String(c.contato_id)))];

  // Arquivos (áudios, fotos, vídeos): ficam em pastas com o id da conversa
  let arquivos = 0;
  for (const cid of conversaIds) {
    const { data: lista } = await db.storage.from(BUCKET).list(cid, { limit: 1000 });
    const caminhos = (lista || []).map((f) => `${cid}/${f.name}`);
    if (caminhos.length) {
      await db.storage.from(BUCKET).remove(caminhos);
      arquivos += caminhos.length;
    }
  }

  const atendimentoIds = await idsEmLotes(db, "atendimento_atendimentos", "conversa_id", conversaIds);
  await apagarEmLotes(db, "atendimento_pesquisa_respostas", "atendimento_id", atendimentoIds);
  await apagarEmLotes(db, "atendimento_marcacoes_atendimento", "atendimento_id", atendimentoIds);
  await apagarEmLotes(db, "atendimento_pagamentos", "atendimento_id", atendimentoIds);
  await apagarEmLotes(db, "atendimento_pagamentos", "conversa_id", conversaIds);
  await apagarEmLotes(db, "atendimento_fluxo_agendamentos", "conversa_id", conversaIds);
  await apagarEmLotes(db, "atendimento_mensagens_agendadas", "conversa_id", conversaIds);
  await apagarEmLotes(db, "atendimento_transferencias", "conversa_id", conversaIds);
  await apagarEmLotes(db, "atendimento_atendimentos", "id", atendimentoIds);
  await apagarEmLotes(db, "atendimento_mensagens", "conversa_id", conversaIds);
  await apagarEmLotes(db, "atendimento_conversas", "id", conversaIds);

  // Contatos que só existiam nesta conexão
  const aindaUsados = new Set(await idsEmLotes(db, "atendimento_conversas", "contato_id", contatoIds, "contato_id"));
  const orfaos = contatoIds.filter((id) => !aindaUsados.has(id));
  await apagarEmLotes(db, "atendimento_contatos", "id", orfaos);

  // Tokens e marcas desta conexão, e a própria conexão
  await db.from("atendimento_conexoes_tokens").delete().eq("conexao_id", conexaoId);
  await db.from("atendimento_integracoes_tokens").delete().in("chave", [`instagram:${conexaoId}`, `historico_pausado:${conexaoId}`]);
  const { error: eCon } = await db.from("atendimento_conexoes").delete().eq("id", conexaoId);
  if (eCon) throw new Error(`conexão: ${eCon.message}`);

  return { conversas: conversaIds.length, atendimentos: atendimentoIds.length, contatos: orfaos.length, arquivos };
}
