-- Vinculo cliente-empresa (16/12/2026, pedido do Lucas): quem cria
-- conta, entra ou usa Google NA vitrine de uma empresa ja aparece no
-- painel dela, sem precisar comprar/agendar. Conta que nunca entrou
-- naquela vitrine continua invisivel para a empresa.
create table if not exists public.shop_customer_links (
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_user_id uuid not null references auth.users(id) on delete cascade,
  source text not null default 'vitrine'
    check (source in ('cadastro', 'login', 'google', 'vitrine')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (shop_id, customer_user_id)
);
create index if not exists shop_customer_links_customer_idx
  on public.shop_customer_links (customer_user_id, last_seen_at desc);
alter table public.shop_customer_links enable row level security;
revoke all on public.shop_customer_links from public, anon, authenticated;

-- So o proprio cliente logado se vincula, e so a empresa ativa/publica.
-- Ninguem vincula outra pessoa nem enumera clientes por aqui.
create or replace function public.link_customer_to_shop(
  p_shop uuid, p_source text default 'vitrine')
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_source text := case when p_source in ('cadastro','login','google','vitrine')
    then p_source else 'vitrine' end;
begin
  if auth.uid() is null or not public.is_customer() then
    raise exception 'sem permissao';
  end if;
  if not exists (select 1 from public.shops s
                  where s.id = p_shop and coalesce(s.active, true)) then
    raise exception 'empresa nao encontrada';
  end if;
  insert into public.shop_customer_links
    (shop_id, customer_user_id, source)
  values (p_shop, auth.uid(), v_source)
  on conflict (shop_id, customer_user_id) do update
    set last_seen_at = now();
  return true;
end;
$$;
revoke all on function public.link_customer_to_shop(uuid, text)
  from public, anon;
grant execute on function public.link_customer_to_shop(uuid, text)
  to authenticated;

-- Lista do painel: vinculados + quem interagiu (pedido/agendamento/
-- cadastro manual ligado). Mesma trava dono/master + MFA satisfeito.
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
declare
  v_limit int := least(200, greatest(1, coalesce(p_limit, 60)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_search text := lower(trim(coalesce(p_search, '')));
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not (public.is_master() or p_shop = public.my_shop_id()) then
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
    select uid, max(at) as ultima, count(*)::int as total
      from interacoes group by uid
  ),
  lista as (
    select r.uid,
      coalesce(nullif(trim(cp.name), ''), nullif(trim(cl.name), ''), 'Cliente') as nome,
      coalesce(u.email, '') as email,
      coalesce(nullif(trim(cp.phone), ''), nullif(trim(cl.phone), ''), '') as telefone,
      public.mask_cpf(cp.cpf) as cpf_mascarado,
      r.ultima, r.total, l.created_at as vinculado_em, l.source as origem
    from resumo r
    join auth.users u on u.id = r.uid
    left join public.customer_profiles cp on cp.user_id = r.uid
    left join public.clients cl
      on cl.shop_id = p_shop and cl.customer_user_id = r.uid
    left join public.shop_customer_links l
      on l.shop_id = p_shop and l.customer_user_id = r.uid
  )
  select uid, nome, email, telefone, cpf_mascarado, ultima, total,
         vinculado_em, origem
    from lista
   where v_search = ''
      or position(v_search in lower(nome)) > 0
      or position(v_search in lower(email)) > 0
      or position(v_search in lower(telefone)) > 0
   order by ultima desc nulls last, nome asc, uid asc
   limit v_limit offset v_offset;
end;
$$;
revoke all on function public.shop_account_customers(uuid, int, int, text)
  from public, anon;
grant execute on function public.shop_account_customers(uuid, int, int, text)
  to authenticated;
