-- Resultado da CPA Docentes: números dos docentes e todos os comentários deles.
-- Só leitura, sem data, sem perfil e sem nada que ligue o comentário a quem escreveu; a ordem não segue a hora do envio.
create or replace function public.colab_docentes_dados()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare resultado jsonb;
begin
  with camp as (select * from cpa_colab_campanhas order by aberta desc, criado_em desc limit 1),
  resp as (select r.* from cpa_colab_respostas r join camp c on c.id = r.campanha_id where r.publico = 'docente'),
  perg as (
    select b->>'id' bloco, b->>'titulo' titulo, g->>'escala' escala, p->>'id' pid, p->>'texto' texto, nullif(p->>'dim', '')::int dim
    from camp c, jsonb_array_elements(coalesce(c.instrumento->'blocos', '[]')) b,
      jsonb_array_elements(b->'grupos') g, jsonb_array_elements(g->'perguntas') p
  ),
  notas as (
    select pg.bloco, pg.titulo, pg.pid, pg.texto, pg.dim, (kv.value)::text::numeric v
    from resp r cross join lateral jsonb_each(r.notas) kv join perg pg on pg.pid = kv.key
    where pg.escala = 'satisfacao' and (kv.value)::text::numeric between 1 and 5
  ),
  rotulos as (
    select 'c_' || (b->>'id') k, 'Comentário sobre ' || (b->>'titulo') t, ord o
    from camp c, jsonb_array_elements(coalesce(c.instrumento->'blocos', '[]')) with ordinality as x(b, ord)
    union all
    select a->>'id', a->>'texto', 100 + ord from camp c, jsonb_array_elements(coalesce(c.instrumento->'final'->'abertas', '[]')) with ordinality as y(a, ord)
  ),
  coment as (
    select coalesce(ro.t, e.key) pergunta, coalesce(ro.o, 999) o, trim(e.value) texto, md5(r.id::text || e.key) ordem
    from resp r cross join lateral jsonb_each_text(r.abertas) e left join rotulos ro on ro.k = e.key
    where length(trim(e.value)) > 0
  ),
  nps as (select (r.notas->>coalesce((select instrumento->'final'->'nps'->>'id' from camp), 'g_recomenda'))::numeric v from resp r)
  select jsonb_build_object(
    'titulo', (select titulo from camp),
    'respostas', (select count(*) from resp),
    'nps', case when (select count(*) from resp) >= 5 then (select round(100.0 * (count(*) filter (where v >= 9) - count(*) filter (where v <= 6)) / nullif(count(v), 0)) from nps) end,
    'media_recomenda', (select round(avg(v), 1) from nps),
    'eixos', coalesce((select jsonb_agg(jsonb_build_object('titulo', titulo, 'media', m) order by m desc) from (select titulo, round(avg(v), 2) m from notas group by titulo) x), '[]'),
    'perguntas', coalesce((select jsonb_agg(jsonb_build_object('texto', texto, 'titulo', titulo, 'n', n, 'media', m) order by m desc) from (select pid, min(texto) texto, min(titulo) titulo, count(*) n, round(avg(v), 2) m from notas group by pid having count(*) >= 5) x), '[]'),
    'dimensoes', coalesce((select jsonb_agg(jsonb_build_object('dim', dim, 'media', m, 'n', n) order by dim) from (select dim, round(avg(v), 2) m, count(*) n from notas where dim is not null group by dim having count(*) >= 5) x), '[]'),
    'comentarios', coalesce((select jsonb_agg(jsonb_build_object('pergunta', pergunta, 'texto', texto) order by o, ordem) from coment), '[]'),
    'atualizado_em', now()
  ) into resultado;
  return resultado;
end $$;
revoke all on function public.colab_docentes_dados() from public, anon, authenticated;

-- Para a coordenação dentro do Portal (com login)
create or replace function public.colab_docentes_coordenacao()
returns jsonb language plpgsql stable security definer set search_path = public as $f$
begin
  if coalesce(public.cpa_papel(), '') not in ('admin', 'diretor_cpa', 'pro_reitoria', 'comissao_cpa', 'coordenador', 'diretor_nucleo') then
    raise exception 'Acesso restrito à coordenação.';
  end if;
  return public.colab_docentes_dados();
end $f$;
revoke all on function public.colab_docentes_coordenacao() from public, anon;
grant execute on function public.colab_docentes_coordenacao() to authenticated;

-- Página aberta (sem login), a pedido da CPA: os mesmos números e comentários, sem nada que identifique quem respondeu
create or replace function public.colab_docentes_publico()
returns jsonb language sql stable security definer set search_path = public as $f$
  select public.colab_docentes_dados();
$f$;
revoke all on function public.colab_docentes_publico() from public;
grant execute on function public.colab_docentes_publico() to anon, authenticated;
notify pgrst, 'reload schema';

