-- Clientes com conta: recria a lista e recarrega o schema (17/12/2026).
-- Dashboard contava 1, aba mostrava erro generico e 0 de 0.
-- Causa: colunas da CTE (email/nome/telefone) colidiam com parametros
-- de saida da funcao PL/pgSQL (name/email/phone), gerando referencia
-- ambigua em tempo de execucao. Agora tudo qualificado/renomeado.
-- Regra mantida: dono da empresa ou Master ve nome/e-mail/telefone e
-- CPF somente mascarado. Quem nao ativou duas etapas entra normal
-- (mfa_satisfied); quem ativou confirma codigo. Revelar CPF completo
-- continua exigindo aal2 em reveal_customer_cpf, sem mudanca.
drop function if exists public.shop_account_customers(uuid, int, int, text);
create function public.shop_account_customers(
  p_shop uuid,
  p_limit int default 60,
  p_offset int default 0,
  p_search text default ''
)
returns table (
  customer_user_id uuid, name text, email text, phone text,
  cpf_masked text, last_interaction_at timestamptz, interactions int,
  linked_at timestamptz, link_source text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_limit int := least(200, greatest(1, coalesce(p_limit, 60)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_search text := lower(trim(coalesce(p_search, '')));
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then
    raise exception 'sem permissao';
  end if;
  return query
  with interacoes as (
    select a.customer_user_id as uid,
           coalesce(a.created_at, (a.date + a.time)::timestamptz) as at
      from public.appointments a
     where a.shop_id = p_shop and a.customer_user_id is not null
    union all
    select o.customer_user_id, o.created_at
      from public.orders o
     where o.shop_id = p_shop and o.customer_user_id is not null
    union all
    select c.customer_user_id, null::timestamptz
      from public.clients c
     where c.shop_id = p_shop and c.customer_user_id is not null
    union all
    select l.customer_user_id, l.last_seen_at
      from public.shop_customer_links l
     where l.shop_id = p_shop
  ),
  resumo as (
    select i.uid as r_uid, max(i.at) as r_ultima, count(*)::int as r_total
      from interacoes i group by i.uid
  ),
  lista as (
    select r.r_uid as l_uid,
      coalesce(nullif(trim(cp.name), ''), nullif(trim(cl.name), ''), 'Cliente') as l_nome,
      coalesce(u.email, '') as l_email,
      coalesce(nullif(trim(cp.phone), ''), nullif(trim(cl.phone), ''), '') as l_telefone,
      public.mask_cpf(cp.cpf) as l_cpf_mascarado,
      r.r_ultima as l_ultima, r.r_total as l_total,
      l.created_at as l_vinculado_em, l.source as l_origem
    from resumo r
    join auth.users u on u.id = r.r_uid
    left join public.customer_profiles cp on cp.user_id = r.r_uid
    left join public.clients cl
      on cl.shop_id = p_shop and cl.customer_user_id = r.r_uid
    left join public.shop_customer_links l
      on l.shop_id = p_shop and l.customer_user_id = r.r_uid
  )
  select lista.l_uid, lista.l_nome, lista.l_email, lista.l_telefone,
         lista.l_cpf_mascarado, lista.l_ultima, lista.l_total,
         lista.l_vinculado_em, lista.l_origem
    from lista
   where v_search = ''
      or position(v_search in lower(lista.l_nome)) > 0
      or position(v_search in lower(lista.l_email)) > 0
      or position(v_search in lower(lista.l_telefone)) > 0
   order by lista.l_ultima desc nulls last, lista.l_nome asc, lista.l_uid asc
   limit v_limit offset v_offset;
end;
$$;
revoke all on function public.shop_account_customers(uuid, int, int, text)
  from public, anon;
grant execute on function public.shop_account_customers(uuid, int, int, text)
  to authenticated;

-- Mesma trava com nulo em outras RPCs do painel: comparacao com
-- my_shop_id() nulo nao bloqueava quem nao e dono nem Master.
do $$
declare
  v_def text;
  v_sig text;
begin
  foreach v_sig in array array[
    'public.shop_dashboard_counts(uuid)',
    'public.reveal_customer_cpf(uuid, uuid)'
  ] loop
    select pg_get_functiondef(v_sig::regprocedure) into v_def;
    if v_def is not null and position('p_shop = public.my_shop_id()' in v_def) > 0 then
      v_def := replace(v_def,
        'not (public.is_master() or p_shop = public.my_shop_id())',
        'not public.is_master() and p_shop is distinct from public.my_shop_id()');
      execute v_def;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
