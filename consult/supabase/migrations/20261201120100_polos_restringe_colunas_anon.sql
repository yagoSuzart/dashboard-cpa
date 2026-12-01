-- A tabela "polos" (cadastros e-MEC) hoje permite que o anon leia TODAS as colunas,
-- inclusive endereco, representante, razao_social_parceiro e raw_data.
-- Como a chave anon está no HTML público, qualquer pessoa consegue consultar esses
-- campos direto pela API REST, mesmo que a tela não os mostre.
--
-- O front só usa esta tabela para CONTAR cadastros (select=id&situacao=eq.ativo).
-- Esta migration deixa o anon com o mínimo necessário, no mesmo modelo já usado
-- em polos_em_atividade (GRANT por coluna). As Edge Functions usam service role
-- e não são afetadas.

revoke select on public.polos from anon, authenticated;
grant select (id, situacao) on public.polos to anon, authenticated;
