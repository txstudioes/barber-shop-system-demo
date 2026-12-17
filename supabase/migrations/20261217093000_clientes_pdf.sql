-- PDF de clientes da empresa (17/12/2026, pedido do Lucas):
-- aba Clientes fica so com o botao de baixar PDF. A exportacao
-- devolve nome, e-mail, telefone, endereco do pedido de entrega
-- mais recente (quando existir, sem inventar) e CPF somente com
-- os 3 ultimos digitos. CPF completo nunca sai nesta RPC.
-- Trava igual a lista: dono da empresa ou Master, sessao com MFA
-- satisfeito (quem nao ativou duas etapas entra normal).
-- Inclui cliente cadastrado manualmente sem conta, para o PDF ter
-- todos os clientes da empresa; campos que nao existem vao vazios.
drop function if exists public.shop_account_customers_export(uuid, int, int);
create function public.shop_account_customers_export(
  p_shop uuid,
  p_limit int default 200,
  p_offset int default 0
)
returns table (
  customer_user_id uuid, name text, email text, phone text,
  address jsonb, cpf_last3 text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_limit int := least(200, greatest(1, coalesce(p_limit, 200)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then
    raise exception 'sem permissao';
  end if;
  return query
  with interacoes as (
    select a.customer_user_id as uid
      from public.appointments a
     where a.shop_id = p_shop and a.customer_user_id is not null
    union
    select o.customer_user_id
      from public.orders o
     where o.shop_id = p_shop and o.customer_user_id is not null
    union
    select c.customer_user_id
      from public.clients c
     where c.shop_id = p_shop and c.customer_user_id is not null
    union
    select l.customer_user_id
      from public.shop_customer_links l
     where l.shop_id = p_shop
  ),
  conta as (
    select i.uid as e_uid,
      coalesce(nullif(trim(cp.name), ''), nullif(trim(cl.name), ''), 'Cliente') as e_nome,
      coalesce(u.email, '') as e_email,
      coalesce(nullif(trim(cp.phone), ''), nullif(trim(cl.phone), ''), '') as e_telefone,
      (
        select o.delivery_address
          from public.orders o
         where o.shop_id = p_shop
           and o.customer_user_id = i.uid
           and o.delivery_address is not null
         order by o.created_at desc
         limit 1
      ) as e_endereco,
      case
        when regexp_replace(coalesce(cp.cpf, ''), '\D', '', 'g') ~ '^[0-9]{11}$'
          then right(regexp_replace(cp.cpf, '\D', '', 'g'), 3)
        else ''
      end as e_cpf_ultimos3
    from interacoes i
    join auth.users u on u.id = i.uid
    left join public.customer_profiles cp on cp.user_id = i.uid
    left join public.clients cl
      on cl.shop_id = p_shop and cl.customer_user_id = i.uid
  ),
  manual as (
    select null::uuid as e_uid,
      coalesce(nullif(trim(c.name), ''), 'Cliente') as e_nome,
      ''::text as e_email,
      coalesce(trim(c.phone), '') as e_telefone,
      null::jsonb as e_endereco,
      ''::text as e_cpf_ultimos3
    from public.clients c
   where c.shop_id = p_shop and c.customer_user_id is null
  ),
  todos as (
    select * from conta
    union all
    select * from manual
  )
  select todos.e_uid, todos.e_nome, todos.e_email, todos.e_telefone,
         todos.e_endereco, todos.e_cpf_ultimos3
    from todos
   order by lower(todos.e_nome) asc, todos.e_email asc,
            todos.e_telefone asc, todos.e_uid asc nulls last
   limit v_limit offset v_offset;
end;
$$;
revoke all on function public.shop_account_customers_export(uuid, int, int)
  from public, anon;
grant execute on function public.shop_account_customers_export(uuid, int, int)
  to authenticated;

notify pgrst, 'reload schema';
