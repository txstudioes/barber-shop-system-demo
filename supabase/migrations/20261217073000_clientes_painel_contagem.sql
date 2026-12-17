-- Clientes no painel (17/12/2026): Layla via zero mesmo com pedido.
-- Causa: contagem do dashboard so contava cadastro manual (clients),
-- ignorando conta vinculada/pedido/agendamento. Tambem faltava
-- backfill e vinculo automatico ao pedir/agendar.
insert into public.shop_customer_links (shop_id, customer_user_id, source, created_at, last_seen_at)
select shop_id, customer_user_id, 'vitrine', min(created_at), max(created_at)
from (
  select shop_id, customer_user_id, created_at from public.orders where customer_user_id is not null
  union all
  select shop_id, customer_user_id, created_at from public.appointments where customer_user_id is not null
  union all
  select shop_id, customer_user_id, now() from public.clients where customer_user_id is not null
) x group by shop_id, customer_user_id
on conflict (shop_id, customer_user_id) do update
  set last_seen_at = greatest(public.shop_customer_links.last_seen_at, excluded.last_seen_at);

create or replace function public.link_customer_on_interaction()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.customer_user_id is not null then
    insert into public.shop_customer_links (shop_id, customer_user_id, source)
    values (new.shop_id, new.customer_user_id, 'vitrine')
    on conflict (shop_id, customer_user_id) do update set last_seen_at = now();
  end if;
  return new;
end;
$$;
drop trigger if exists orders_link_customer on public.orders;
create trigger orders_link_customer after insert on public.orders
  for each row execute function public.link_customer_on_interaction();
drop trigger if exists appointments_link_customer on public.appointments;
create trigger appointments_link_customer after insert on public.appointments
  for each row execute function public.link_customer_on_interaction();

create or replace function public.shop_client_count(p_shop uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select count(*) from (
    select customer_user_id::text as k from public.shop_customer_links where shop_id = p_shop
    union select customer_user_id::text from public.orders where shop_id = p_shop and customer_user_id is not null
    union select customer_user_id::text from public.appointments where shop_id = p_shop and customer_user_id is not null
    union select coalesce(customer_user_id::text, 'manual:' || id::text) from public.clients where shop_id = p_shop
  ) u;
$$;
revoke all on function public.shop_client_count(uuid) from public, anon, authenticated;

create or replace function public.shop_dashboard_counts(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.mfa_satisfied() then raise exception 'sem permissao'; end if;
  if not (public.is_master() or p_shop = public.my_shop_id()) then raise exception 'sem permissao'; end if;
  return jsonb_build_object(
    'professionals', (select count(*) from public.barbers where shop_id = p_shop),
    'services', (select count(*) from public.services where shop_id = p_shop),
    'products', (select count(*) from public.products where shop_id = p_shop),
    'productsAvailable', (select count(*) from public.products where shop_id = p_shop and available),
    'clients', public.shop_client_count(p_shop),
    'appointments', (select count(*) from public.appointments where shop_id = p_shop),
    'orders', (select count(*) from public.orders where shop_id = p_shop),
    'subscriptions', (select count(*) from public.subscriptions where shop_id = p_shop),
    'promoCodes', (select count(*) from public.promo_codes where shop_id = p_shop));
end;
$$;
revoke all on function public.shop_dashboard_counts(uuid) from public, anon;
grant execute on function public.shop_dashboard_counts(uuid) to authenticated;
