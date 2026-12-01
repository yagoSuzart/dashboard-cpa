-- Período de corte: cada ciclo da CPA (2026.1, 2026.2, …) com notas, comentários e planos próprios.
-- Nada de 2026.1 é recalculado nem apagado: as linhas atuais recebem ciclo = '2026.1' e ficam protegidas.

-- 1) Cópia de segurança de tudo como está hoje (só leitura do banco; sem acesso pela API)
create table if not exists public.bkp_ciclo_curso_categorias as table public.curso_categorias;
create table if not exists public.bkp_ciclo_curso_turmas as table public.curso_turmas;
create table if not exists public.bkp_ciclo_curso_professores as table public.curso_professores;
create table if not exists public.bkp_ciclo_curso_respondentes as table public.curso_respondentes;
create table if not exists public.bkp_ciclo_curso_lives_tutoria as table public.curso_lives_tutoria;
create table if not exists public.bkp_ciclo_comentarios as table public.comentarios;
create table if not exists public.bkp_ciclo_setores as table public.setores;
create table if not exists public.bkp_ciclo_setor_perguntas as table public.setor_perguntas;
create table if not exists public.bkp_ciclo_planos_acao as table public.planos_acao;
alter table public.bkp_ciclo_curso_categorias enable row level security;
alter table public.bkp_ciclo_curso_turmas enable row level security;
alter table public.bkp_ciclo_curso_professores enable row level security;
alter table public.bkp_ciclo_curso_respondentes enable row level security;
alter table public.bkp_ciclo_curso_lives_tutoria enable row level security;
alter table public.bkp_ciclo_comentarios enable row level security;
alter table public.bkp_ciclo_setores enable row level security;
alter table public.bkp_ciclo_setor_perguntas enable row level security;
alter table public.bkp_ciclo_planos_acao enable row level security;

-- 2) Coluna ciclo (o que existe hoje é 2026.1)
alter table public.curso_categorias add column if not exists ciclo text not null default '2026.1';
alter table public.curso_turmas add column if not exists ciclo text not null default '2026.1';
alter table public.curso_professores add column if not exists ciclo text not null default '2026.1';
alter table public.curso_respondentes add column if not exists ciclo text not null default '2026.1';
alter table public.curso_lives_tutoria add column if not exists ciclo text not null default '2026.1';
alter table public.comentarios add column if not exists ciclo text not null default '2026.1';
alter table public.comentarios add column if not exists importacao_id bigint;
alter table public.setor_perguntas add column if not exists ciclo text not null default '2026.1';
alter table public.planos_acao add column if not exists ciclo text not null default '2026.1';

alter table public.curso_categorias drop constraint if exists curso_categorias_pkey;
alter table public.curso_categorias add primary key (curso_id, categoria, ciclo);
alter table public.curso_turmas drop constraint if exists curso_turmas_curso_id_turma_categoria_key;
alter table public.curso_turmas add constraint curso_turmas_curso_turma_cat_ciclo_key unique (curso_id, turma, categoria, ciclo);
alter table public.curso_respondentes drop constraint if exists curso_respondentes_pkey;
alter table public.curso_respondentes add primary key (curso_id, ciclo);
alter table public.curso_lives_tutoria drop constraint if exists curso_lives_tutoria_pkey;
alter table public.curso_lives_tutoria add primary key (curso_id, tipo, ciclo);
alter table public.setor_perguntas drop constraint if exists setor_perguntas_pkey;
alter table public.setor_perguntas add primary key (setor_id, pergunta, ciclo);

create index if not exists comentarios_ciclo_idx on public.comentarios (ciclo, curso_id);
create index if not exists curso_professores_ciclo_idx on public.curso_professores (ciclo, curso_id);
create index if not exists planos_acao_ciclo_idx on public.planos_acao (ciclo);

-- 3) Quem pode importar (mesma regra das tabelas de importação)
create or replace function public.cpa_pode_importar()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from usuarios u where u.id = auth.uid() and u.role in ('admin', 'diretor_cpa'));
$$;

-- 4) Comentários escritos de um ciclo novo (o texto vem da planilha; nada identifica o aluno)
create or replace function public.cpa_gravar_comentarios(p_ciclo text, p_importacao bigint, p_itens jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.cpa_pode_importar() then raise exception 'Só a Coordenação da CPA pode importar.'; end if;
  if p_ciclo = '2026.1' then raise exception 'O ciclo 2026.1 está fechado e protegido.'; end if;
  if p_ciclo !~ '^\d{4}\.[12]$' then raise exception 'Ciclo inválido: use o formato 2026.2.'; end if;
  insert into comentarios (curso_id, turma, professor, categoria, texto, sentimento, ciclo, importacao_id)
  select x->>'curso_id', nullif(x->>'turma', ''), nullif(x->>'professor', ''), x->>'categoria', x->>'texto',
         coalesce(nullif(x->>'sentimento', ''), 'warn'), p_ciclo, p_importacao
  from jsonb_array_elements(p_itens) x
  where x->>'curso_id' in (select id from cursos) and length(trim(x->>'texto')) > 0;
  get diagnostics n = row_count;
  return n;
end $$;

-- 5) Recalcula as notas de um ciclo a partir das respostas importadas (mesma regra usada em 2026.1)
--    e troca os comentários antigos do ciclo pelos da importação nova. Nunca mexe em 2026.1.
create or replace function public.cpa_recalcular_ciclo(p_ciclo text, p_importacao bigint, p_respondentes jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.cpa_pode_importar() then raise exception 'Só a Coordenação da CPA pode importar.'; end if;
  if p_ciclo = '2026.1' then raise exception 'O ciclo 2026.1 está fechado e protegido.'; end if;
  if p_ciclo !~ '^\d{4}\.[12]$' then raise exception 'Ciclo inválido: use o formato 2026.2.'; end if;
  if not exists (select 1 from cpa_resultados where ciclo = p_ciclo) then raise exception 'Não há respostas importadas do ciclo %.', p_ciclo; end if;

  create temp table _base on commit drop as
    select r.* from cpa_resultados r
    join cpa_modelo_oferta m on m.survey_id = r.survey_id and m.modalidade = r.modalidade
    where r.ciclo = p_ciclo and r.n > 0 and r.curso_id is not null;
  create temp table _cat on commit drop as
    select *, case survey_id when 18 then 'Satisfação Geral' when 20 then 'Políticas Acadêmicas' when 21 then 'Políticas de Gestão'
      when 22 then 'Infraestrutura e Atendimento' when 23 then 'Conteúdo das Disciplinas' else 'Docência e Tutoria' end as categoria
    from _base;

  delete from curso_categorias where ciclo = p_ciclo;
  insert into curso_categorias (curso_id, categoria, nota, ciclo)
    select curso_id, categoria, round(sum(soma) / sum(n), 2), p_ciclo from _cat group by 1, 2;

  delete from curso_turmas where ciclo = p_ciclo;
  insert into curso_turmas (curso_id, turma, categoria, nota, ciclo)
    select curso_id, turma, categoria, round(sum(soma) / sum(n), 2), p_ciclo
    from _cat where turma is not null and turma <> '' group by curso_id, turma, categoria;

  delete from curso_lives_tutoria where ciclo = p_ciclo;
  insert into curso_lives_tutoria (curso_id, tipo, nota, respondentes, ciclo)
    select curso_id, case survey_id when 25 then 'lives' else 'tutoria' end, round(sum(soma) / sum(n), 2), sum(n)::int, p_ciclo
    from _base where survey_id in (25, 26) group by 1, 2;

  delete from curso_professores where ciclo = p_ciclo;
  insert into curso_professores (curso_id, nome, disciplina, nota, respondentes, ciclo)
    select curso_id, professor, disciplina, round(sum(soma) / sum(n), 2), sum(n)::int, p_ciclo
    from _base where professor is not null and professor <> '' and escala = '1a5' group by curso_id, professor, disciplina;

  -- Alunos por curso: contagem exata vinda do navegador quando a planilha tem o código do aluno;
  -- senão, o maior número de respostas numa mesma pergunta dos questionários do curso.
  delete from curso_respondentes where ciclo = p_ciclo;
  if p_respondentes is not null and jsonb_typeof(p_respondentes) = 'object' and p_respondentes <> '{}'::jsonb then
    insert into curso_respondentes (curso_id, respondentes, ciclo)
      select key, value::text::int, p_ciclo from jsonb_each(p_respondentes) where key in (select id from cursos);
  else
    insert into curso_respondentes (curso_id, respondentes, ciclo)
      select curso_id, max(t)::int, p_ciclo from (
        select curso_id, survey_id, pergunta_posicao, sum(n + nao_utilizo) t from cpa_resultados
        where ciclo = p_ciclo and curso_id is not null and survey_id not in (24, 25, 26) group by 1, 2, 3) q
      group by 1;
  end if;

  -- Setores: mesmas perguntas de 2026.1, nota do ciclo novo
  delete from setor_perguntas where ciclo = p_ciclo;
  insert into setor_perguntas (setor_id, pergunta, nota, ciclo)
    select sp.setor_id, sp.pergunta, round(sum(g.soma) / nullif(sum(g.n), 0), 2), p_ciclo
    from (select distinct setor_id, pergunta from setor_perguntas where ciclo = '2026.1') sp
    join cpa_resultado_geral g on g.pergunta = sp.pergunta and g.ciclo = p_ciclo and g.n > 0
    group by sp.setor_id, sp.pergunta;

  if p_importacao is not null then
    delete from comentarios where ciclo = p_ciclo and importacao_id is distinct from p_importacao;
  end if;

  select jsonb_build_object(
    'cursos', (select count(distinct curso_id) from curso_categorias where ciclo = p_ciclo),
    'notas', (select count(*) from curso_categorias where ciclo = p_ciclo),
    'turmas', (select count(*) from curso_turmas where ciclo = p_ciclo),
    'professores', (select count(*) from curso_professores where ciclo = p_ciclo),
    'respondentes', (select coalesce(sum(respondentes), 0) from curso_respondentes where ciclo = p_ciclo),
    'setores', (select count(*) from setor_perguntas where ciclo = p_ciclo),
    'comentarios', (select count(*) from comentarios where ciclo = p_ciclo)
  ) into r;
  return r;
end $$;

-- Apaga um ciclo inteiro importado por engano (nunca 2026.1)
create or replace function public.cpa_apagar_ciclo(p_ciclo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.cpa_pode_importar() then raise exception 'Só a Coordenação da CPA pode importar.'; end if;
  if p_ciclo = '2026.1' then raise exception 'O ciclo 2026.1 está fechado e protegido.'; end if;
  if exists (select 1 from planos_acao where ciclo = p_ciclo) then raise exception 'Já existem planos de ação no ciclo %: ele não pode ser apagado.', p_ciclo; end if;
  delete from curso_categorias where ciclo = p_ciclo;
  delete from curso_turmas where ciclo = p_ciclo;
  delete from curso_lives_tutoria where ciclo = p_ciclo;
  delete from curso_professores where ciclo = p_ciclo;
  delete from curso_respondentes where ciclo = p_ciclo;
  delete from setor_perguntas where ciclo = p_ciclo;
  delete from comentarios where ciclo = p_ciclo;
  delete from cpa_importacoes where ciclo = p_ciclo;
end $$;

revoke all on function public.cpa_pode_importar() from public, anon;
revoke all on function public.cpa_gravar_comentarios(text, bigint, jsonb) from public, anon;
revoke all on function public.cpa_recalcular_ciclo(text, bigint, jsonb) from public, anon;
revoke all on function public.cpa_apagar_ciclo(text) from public, anon;
grant execute on function public.cpa_pode_importar() to authenticated;
grant execute on function public.cpa_gravar_comentarios(text, bigint, jsonb) to authenticated;
grant execute on function public.cpa_recalcular_ciclo(text, bigint, jsonb) to authenticated;
grant execute on function public.cpa_apagar_ciclo(text) to authenticated;

-- 6) Página aberta: o histórico usa só o ciclo da última importação (sem somar ciclos)
create or replace function public.cpa_ao_vivo_publico()
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  with ult as (select ciclo, dados, publicado_em from cpa_ao_vivo order by publicado_em desc limit 1),
  imp as (select ciclo from cpa_importacoes where status = 'concluida' and exists (select 1 from curso_categorias c where c.ciclo = cpa_importacoes.ciclo) order by ciclo desc limit 1),
  dims as (
    select cc.categoria, round(sum(cc.nota * coalesce(r.respondentes, 1)) / nullif(sum(coalesce(r.respondentes, 1)), 0), 2) as nota
    from curso_categorias cc left join curso_respondentes r on r.curso_id = cc.curso_id and r.ciclo = cc.ciclo
    where cc.nota is not null and cc.ciclo = coalesce((select ciclo from imp), '2026.1')
    group by cc.categoria
  ),
  rciclo as (select ciclo from cpa_respostas_perguntas order by publicado_em desc limit 1),
  rdist as (
    select p.modalidade, p.pesquisa, p.n_pergunta, p.pergunta, p.escala, d.key as valor, sum(d.value::int) as qtd
    from cpa_respostas_perguntas p cross join lateral jsonb_each_text(p.distribuicao) d
    where p.ciclo = (select ciclo from rciclo) and p.tipo <> 'textarea'
    group by 1, 2, 3, 4, 5, 6
  ),
  rperg as (
    select modalidade, pesquisa, n_pergunta, pergunta, max(escala) as escala, jsonb_object_agg(valor, qtd) as dist
    from rdist group by 1, 2, 3, 4
  )
  select jsonb_build_object(
    'respostas', jsonb_build_object(
      'ciclo', (select ciclo from rciclo),
      'publicado_em', (select max(publicado_em) from cpa_respostas_perguntas where ciclo = (select ciclo from rciclo)),
      'pesquisas', coalesce((select jsonb_agg(jsonb_build_object('modalidade', modalidade, 'pesquisa', pesquisa, 'alunos', alunos, 'concluiram', concluiram))
                             from cpa_respostas_pesquisas where ciclo = (select ciclo from rciclo)), '[]'::jsonb),
      'perguntas', coalesce((select jsonb_agg(jsonb_build_object('modalidade', modalidade, 'pesquisa', pesquisa, 'n', n_pergunta, 'pergunta', pergunta, 'escala', escala, 'dist', dist) order by modalidade, pesquisa, n_pergunta)
                             from rperg), '[]'::jsonb)
    ),
    'ao_vivo', (select jsonb_build_object('ciclo', ciclo, 'dados', dados, 'publicado_em', publicado_em) from ult),
    'historico', jsonb_build_object(
      'ciclo', coalesce((select ciclo from imp), '2026.1'),
      'respondentes', (select sum(respondentes) from curso_respondentes where ciclo = coalesce((select ciclo from imp), '2026.1')),
      'dimensoes', coalesce((select jsonb_agg(jsonb_build_object('categoria', categoria, 'nota', nota)) from dims), '[]'::jsonb)
    ),
    'planos', (select jsonb_build_object(
      'aprovados', count(*) filter (where status in ('aprovado', 'concluido')),
      'concluidos', count(*) filter (where status = 'concluido'),
      'cursos', count(distinct curso_id) filter (where status in ('aprovado', 'concluido')))
      from planos_acao where coalesce(tipo, 'curso') <> 'setor')
  );
$function$;

notify pgrst, 'reload schema';

-- 7) Desfaz os comentários de uma importação que não terminou (nunca toca em 2026.1)
create or replace function public.cpa_descartar_comentarios(p_importacao bigint)
returns integer language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.cpa_pode_importar() then raise exception 'Só a Coordenação da CPA pode importar.'; end if;
  delete from comentarios where importacao_id = p_importacao and ciclo <> '2026.1';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.cpa_descartar_comentarios(bigint) from public, anon;
grant execute on function public.cpa_descartar_comentarios(bigint) to authenticated;
notify pgrst, 'reload schema';
