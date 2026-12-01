-- Coluna O da planilha "INFORMAÇÕES CURSOS ATIVOS": "NÚMERO DE VAGAS ATUAIS".
-- Exibida no Consult no lugar de "Vagas/ano" (vagas anuais autorizadas continua na ficha do curso).
--
-- Segurança: a tabela "cursos" já tem RLS com policy de leitura pública e escrita
-- revogada de anon/authenticated no nível da TABELA. Uma coluna nova herda essas
-- permissões; nenhum GRANT adicional é necessário.
--
-- ORDEM DE PUBLICAÇÃO: aplicar esta migration ANTES de publicar a nova versão da
-- Edge Function sync-sheet (que passa a gravar vagas_atuais). Se a função for
-- publicada antes, o insert falha depois do delete e a tabela fica vazia até a
-- próxima sincronização bem-sucedida.

alter table public.cursos
  add column if not exists vagas_atuais text;

comment on column public.cursos.vagas_atuais is
  'Número de vagas atuais (planilha CONSULTAR, aba INFORMAÇÕES CURSOS ATIVOS, coluna "NÚMERO DE VAGAS ATUAIS").';
