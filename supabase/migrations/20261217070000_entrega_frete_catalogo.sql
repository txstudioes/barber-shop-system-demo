-- Entrega/frete do catalogo (17/12/2026).
-- A loja configura retirada local e/ou entrega com frete fixo, frete
-- gratis acima de um valor, prazo e area atendida em texto. Padrao
-- TUDO desligado: nenhuma loja ganha frete inventado (BHRISA segue
-- desligado/consultar ate a Layla configurar no painel).
-- Checkout: cliente escolhe retirada ou entrega; entrega exige nome,
-- WhatsApp, CEP, rua, numero, bairro, cidade e UF (complemento e
-- ponto de referencia opcionais). O banco recalcula o frete da
-- configuracao da loja e grava snapshot de endereco/frete no pedido.
-- Endereco e dado pessoal: orders ja tem RLS de dono da empresa e do
-- proprio cliente (owner_read/customer_own/master_all); anonimo e
-- cliente de outra empresa nao leem. A trava abaixo impede o dono de
-- reescrever endereco/valores do pedido (so status de entrega muda).

alter table public.shops
  add column if not exists pickup_enabled boolean not null default false,
  add column if not exists pickup_info_text text,
  add column if not exists delivery_enabled boolean not null default false,
  add column if not exists delivery_fee_cents int,
  add column if not exists free_shipping_above_cents int,
  add column if not exists delivery_estimate_text text,
  add column if not exists delivery_area_text text;

alter table public.shops drop constraint if exists shops_delivery_fee_valid;
alter table public.shops add constraint shops_delivery_fee_valid
  check (delivery_fee_cents is null
         or delivery_fee_cents between 0 and 100000000);
alter table public.shops drop constraint if exists shops_free_shipping_valid;
alter table public.shops add constraint shops_free_shipping_valid
  check (free_shipping_above_cents is null
         or free_shipping_above_cents between 1 and 100000000);
alter table public.shops drop constraint if exists shops_delivery_texts_size;
alter table public.shops add constraint shops_delivery_texts_size
  check ((pickup_info_text is null
          or char_length(btrim(pickup_info_text)) between 1 and 200)
     and (delivery_estimate_text is null
          or char_length(btrim(delivery_estimate_text)) between 1 and 120)
     and (delivery_area_text is null
          or char_length(btrim(delivery_area_text)) between 1 and 200));
-- Entrega ligada exige frete definido (0 = gratis sempre).
alter table public.shops drop constraint if exists shops_delivery_enabled_complete;
alter table public.shops add constraint shops_delivery_enabled_complete
  check (not delivery_enabled or delivery_fee_cents is not null);

-- Snapshot da entrega no pedido.
alter table public.orders
  add column if not exists fulfillment_type text not null default ''
    check (fulfillment_type in ('', 'retirada', 'entrega')),
  add column if not exists delivery_fee_cents int not null default 0
    check (delivery_fee_cents between 0 and 100000000),
  add column if not exists delivery_address jsonb
    check (delivery_address is null
           or jsonb_typeof(delivery_address) = 'object'),
  add column if not exists delivery_estimate_text text not null default ''
    check (char_length(delivery_estimate_text) <= 120);
alter table public.orders drop constraint if exists orders_delivery_snapshot;
alter table public.orders add constraint orders_delivery_snapshot
  check ((fulfillment_type = 'entrega' and delivery_address is not null)
      or (fulfillment_type <> 'entrega' and delivery_address is null
          and delivery_fee_cents = 0));
-- Total passa a ser produtos - desconto + frete. A constraint antiga
-- (sem nome no schema original) e localizada pela definicao.
do $$
declare v_name text;
begin
  select conname into v_name from pg_constraint
   where conrelid = 'public.orders'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%total_cents = (subtotal_cents - discount_cents)%';
  if v_name is not null then
    execute format('alter table public.orders drop constraint %I', v_name);
  end if;
end $$;
alter table public.orders drop constraint if exists orders_total_with_delivery;
alter table public.orders add constraint orders_total_with_delivery
  check (total_cents = subtotal_cents - discount_cents + delivery_fee_cents);

-- Snapshot do pedido nao se reescreve: dono autenticado so muda
-- status/shipped_at/status_updated_at (fluxo de entrega do painel).
-- Master e servico/SQL (auth.uid() nulo, webhook de pagamento) passam.
create or replace function public.guard_order_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master() and (
       new.shop_id is distinct from old.shop_id
    or new.customer_user_id is distinct from old.customer_user_id
    or new.customer_name is distinct from old.customer_name
    or new.customer_phone is distinct from old.customer_phone
    or new.items is distinct from old.items
    or new.subtotal_cents is distinct from old.subtotal_cents
    or new.discount_cents is distinct from old.discount_cents
    or new.total_cents is distinct from old.total_cents
    or new.promo_code is distinct from old.promo_code
    or new.fulfillment_type is distinct from old.fulfillment_type
    or new.delivery_fee_cents is distinct from old.delivery_fee_cents
    or new.delivery_address is distinct from old.delivery_address
    or new.delivery_estimate_text is distinct from old.delivery_estimate_text
  ) then
    raise exception 'pedido registrado nao pode ser alterado, so o status de entrega';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_guard_snapshot on public.orders;
create trigger orders_guard_snapshot
  before update on public.orders
  for each row execute function public.guard_order_snapshot();

-- View publica igual a de 20261217060000 (Pix direto), com a oferta de
-- entrega no fim: desligado expoe delivery_enabled false e o resto
-- null; ligado expoe frete/prazo/area para a vitrine calcular.
create or replace view public.public_shops as
  select id, name, slug, mode, timezone,
         case when public.shop_visibility(id, 'contact')
              then whatsapp else '' end as whatsapp,
         case when public.shop_visibility(id, 'identity')
              then segment else '' end as segment,
         case when public.shop_visibility(id, 'identity')
              then city else '' end as city,
         case when public.shop_visibility(id, 'identity')
              then description else '' end as description,
         case when public.shop_visibility(id, 'promo')
              then promo_title else '' end as promo_title,
         case when public.shop_visibility(id, 'promo')
              then promo_text else '' end as promo_text,
         case when public.shop_visibility(id, 'identity')
              then hero_title else '' end as hero_title,
         case when public.shop_visibility(id, 'benefits')
              then benefits else '[]'::jsonb end as benefits,
         case when public.shop_visibility(id, 'contact')
              then instagram else '' end as instagram,
         brand_color, heading_font, body_font, same_font,
         case when public.shop_visibility(id, 'cover')
              then cover_url else '' end as cover_url,
         case when public.shop_visibility(id, 'logo')
              then logo_url else '' end as logo_url,
         case when public.shop_visibility(id, 'units')
              then units else '[]'::jsonb end as units,
         case when public.shop_visibility(id, 'customText')
              then custom_text_title else '' end as custom_text_title,
         case when public.shop_visibility(id, 'customText')
              then custom_text else '' end as custom_text,
         case when mode = 'catalogo'
              then visibility || jsonb_build_object(
                'booking', false, 'services', false,
                'professionals', false, 'club', false)
              else visibility end as visibility,
         carousel_enabled, carousel_position,
         -- Carrossel desligado nao expoe banner nenhum ao publico.
         case when carousel_enabled then banners else '[]'::jsonb end as banners,
         case when background_enabled then background_url else '' end as background_url,
         background_enabled, background_intensity,
         payment_enabled,
         pix_enabled,
         case when pix_enabled then pix_key_type end as pix_key_type,
         case when pix_enabled then pix_key end as pix_key,
         case when pix_enabled then pix_receiver_name end as pix_receiver_name,
         case when pix_enabled then pix_receiver_city end as pix_receiver_city,
         pickup_enabled,
         case when pickup_enabled then pickup_info_text end as pickup_info_text,
         delivery_enabled,
         case when delivery_enabled then delivery_fee_cents end
           as delivery_fee_cents,
         case when delivery_enabled then free_shipping_above_cents end
           as free_shipping_above_cents,
         case when delivery_enabled then delivery_estimate_text end
           as delivery_estimate_text,
         case when delivery_enabled then delivery_area_text end
           as delivery_area_text
    from public.shops
   where public.subscription_allows(subscription_status, trial_ends_at, active);
grant select on public.public_shops to anon, authenticated;

-- Pedido de catalogo com retirada/entrega: mesma funcao de
-- 20261216150000, com p_fulfillment_type/p_delivery_address novos.
-- A assinatura antiga sai para nao ficar overload ambiguo.
drop function if exists public.create_catalog_order(uuid, jsonb, text, text, text, text);
create or replace function public.create_catalog_order(
  p_shop uuid, p_items jsonb,
  p_promo_code text default null,
  p_customer_name text default '',
  p_customer_phone text default '',
  p_idempotency_key text default null,
  p_fulfillment_type text default '',
  p_delivery_address jsonb default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_items jsonb;
  v_subtotal int := 0;
  v_discount int := 0;
  v_promo_id uuid;
  v_promo_code text := '';
  v_promo_owner text := '';
  v_order uuid;
  v_customer uuid := case when public.is_customer() then auth.uid() else null end;
  v_name text := left(trim(coalesce(p_customer_name, '')), 80);
  v_phone text := left(trim(coalesce(p_customer_phone, '')), 30);
  v_phone_digits text;
  v_fingerprint text;
  v_existing uuid;
  v_item jsonb;
  v_total_qty int := 0;
  v_fulfillment text := lower(trim(coalesce(p_fulfillment_type, '')));
  v_address jsonb := null;
  v_delivery_fee int := 0;
  v_estimate text := '';
  v_shop record;
begin
  if v_customer is not null then
    select left(name, 80), left(phone, 30) into v_name, v_phone
      from public.customer_profiles where user_id = v_customer;
    v_name := coalesce(v_name, '');
    v_phone := coalesce(v_phone, '');
  end if;
  -- Entrega identifica pelo endereco de quem recebe, mesmo anonimo.
  if v_fulfillment = 'entrega' and p_delivery_address is not null then
    if trim(v_name) = '' then
      v_name := left(trim(coalesce(p_delivery_address->>'name', '')), 80);
    end if;
    if trim(v_phone) = '' then
      v_phone := left(trim(coalesce(p_delivery_address->>'phone', '')), 30);
    end if;
  end if;
  v_phone_digits := regexp_replace(coalesce(v_phone, ''), '\D', '', 'g');
  if v_customer is null
     and (char_length(trim(v_name)) < 2
          or v_phone_digits !~ '^[0-9]{10,13}$') then
    raise exception 'informe seu nome e um WhatsApp valido para finalizar o pedido';
  end if;
  if not public.shop_is_public(p_shop) then
    raise exception 'loja indisponivel no momento';
  end if;
  if not exists (select 1 from public.shops
                  where id = p_shop and mode = 'catalogo') then
    raise exception 'empresa nao e catalogo';
  end if;
  if not public.shop_visibility(p_shop, 'catalog') then
    raise exception 'o catalogo esta desligado nesta empresa';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'carrinho vazio';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'carrinho muito grande: finalize em pedidos menores';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'qty', '1') !~ '^(10|[1-9])$' then
      raise exception 'quantidade invalida: escolha de 1 a 10 por item';
    end if;
    if coalesce(v_item->>'productId', v_item->>'product_id', '')
         !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'carrinho vazio ou so com itens esgotados';
    end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object(
           'productId', product_id, 'name', name, 'size', size,
           'qty', qty, 'priceCents', price_cents,
           'subtotalCents', price_cents * qty) order by name), '[]'::jsonb),
         coalesce(sum(price_cents * qty), 0),
         coalesce(sum(qty), 0)
    into v_items, v_subtotal, v_total_qty
    from (
      select pr.id as product_id, pr.name, pr.price_cents,
             case when jsonb_array_length(pr.sizes) = 0 then ''
                  when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                    then item->>'size' else pr.sizes->>0 end as size,
             least(10, sum(least(10,
               greatest(1, coalesce((item->>'qty')::int, 1))))) as qty
        from jsonb_array_elements(p_items) as item
        join public.products pr
          on pr.id = coalesce(item->>'productId', item->>'product_id')::uuid
         and pr.shop_id = p_shop and pr.available
       group by pr.id, pr.name, pr.price_cents,
         case when jsonb_array_length(pr.sizes) = 0 then ''
              when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                then item->>'size' else pr.sizes->>0 end
    ) lines;
  if v_subtotal <= 0 or jsonb_array_length(v_items) = 0 then
    raise exception 'carrinho vazio ou so com itens esgotados';
  end if;
  if jsonb_array_length(v_items) > 30 or v_total_qty > 100 then
    raise exception 'carrinho muito grande: finalize em pedidos menores';
  end if;
  v_fingerprint := md5(v_items::text || '|' || v_subtotal || '|'
    || upper(coalesce(trim(p_promo_code), '')) || '|'
    || coalesce(v_customer::text, v_phone_digits) || '|' || v_fulfillment
    || '|' || coalesce(regexp_replace(
         coalesce(p_delivery_address->>'cep', ''), '\D', '', 'g'), '')
    || ':' || lower(trim(coalesce(p_delivery_address->>'number', ''))));
  perform pg_advisory_xact_lock(hashtext(p_shop::text || v_fingerprint));
  perform pg_advisory_xact_lock(hashtext(
    p_shop::text || '|' || coalesce(v_customer::text, v_phone_digits)));
  select id into v_existing from public.orders
   where shop_id = p_shop
     and ((p_idempotency_key is not null and idempotency_key = p_idempotency_key)
       or (order_fingerprint = v_fingerprint
           and created_at > now() - case when v_customer is null
             then interval '15 minutes' else interval '5 minutes' end))
   order by created_at desc limit 1;
  if v_existing is not null then return v_existing; end if;
  if v_customer is null then
    if (select count(*) from public.orders
         where shop_id = p_shop and customer_user_id is null
           and created_at > now() - interval '1 hour'
           and regexp_replace(customer_phone, '\D', '', 'g') = v_phone_digits) >= 3
       or (select count(*) from public.orders
         where shop_id = p_shop and customer_user_id is null
           and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'muitos pedidos em pouco tempo, tente de novo mais tarde';
    end if;
  elsif (select count(*) from public.orders
       where shop_id = p_shop and created_at > now() - interval '1 hour'
         and customer_user_id = v_customer) >= 10 then
    raise exception 'muitos pedidos em pouco tempo, tente de novo mais tarde';
  end if;
  if coalesce(trim(p_promo_code), '') <> '' then
    select promo_id, code, owner_name, discount_cents
      into v_promo_id, v_promo_code, v_promo_owner, v_discount
      from public.validate_promo_code(p_shop, p_promo_code, v_subtotal, true);
  end if;

  -- Retirada/entrega (17/12/2026): frete recalculado da configuracao
  -- da loja, nunca do valor da tela. Loja sem entrega configurada nao
  -- aceita entrega; endereco e validado e gravado como snapshot.
  if v_fulfillment not in ('', 'retirada', 'entrega') then
    raise exception 'forma de recebimento invalida';
  end if;
  select pickup_enabled, delivery_enabled, delivery_fee_cents,
         free_shipping_above_cents, delivery_estimate_text
    into v_shop from public.shops where id = p_shop;
  if v_fulfillment = 'entrega' then
    if not coalesce(v_shop.delivery_enabled, false)
       or v_shop.delivery_fee_cents is null then
      raise exception 'esta loja ainda nao configurou entrega, combine pelo WhatsApp';
    end if;
    if p_delivery_address is null
       or jsonb_typeof(p_delivery_address) <> 'object' then
      raise exception 'informe o endereco de entrega';
    end if;
    v_address := jsonb_build_object(
      'name', left(trim(coalesce(p_delivery_address->>'name', '')), 80),
      'phone', regexp_replace(
        coalesce(p_delivery_address->>'phone', ''), '\D', '', 'g'),
      'cep', regexp_replace(
        coalesce(p_delivery_address->>'cep', ''), '\D', '', 'g'),
      'street', left(trim(coalesce(p_delivery_address->>'street', '')), 120),
      'number', left(trim(coalesce(p_delivery_address->>'number', '')), 20),
      'neighborhood', left(trim(
        coalesce(p_delivery_address->>'neighborhood', '')), 80),
      'city', left(trim(coalesce(p_delivery_address->>'city', '')), 80),
      'uf', upper(left(trim(coalesce(p_delivery_address->>'uf', '')), 2)),
      'complement', left(trim(
        coalesce(p_delivery_address->>'complement', '')), 80),
      'reference', left(trim(
        coalesce(p_delivery_address->>'reference', '')), 160));
    if char_length(v_address->>'name') < 2 then
      raise exception 'informe o nome de quem vai receber';
    end if;
    if (v_address->>'phone') !~ '^[0-9]{10,13}$' then
      raise exception 'informe um WhatsApp valido de quem vai receber';
    end if;
    if (v_address->>'cep') !~ '^[0-9]{8}$'
       or (v_address->>'cep') ~ '^([0-9])\1{7}$' then
      raise exception 'informe um CEP valido com 8 digitos';
    end if;
    if char_length(v_address->>'street') < 3 then
      raise exception 'informe a rua da entrega';
    end if;
    if char_length(v_address->>'number') < 1 then
      raise exception 'informe o numero da casa (ou S/N)';
    end if;
    if char_length(v_address->>'neighborhood') < 2 then
      raise exception 'informe o bairro da entrega';
    end if;
    if char_length(v_address->>'city') < 2 then
      raise exception 'informe a cidade da entrega';
    end if;
    if (v_address->>'uf') not in ('AC','AL','AP','AM','BA','CE','DF','ES',
        'GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS',
        'RO','RR','SC','SP','SE','TO') then
      raise exception 'informe a UF da entrega';
    end if;
    v_address := jsonb_set(v_address, '{cep}', to_jsonb(
      substr(v_address->>'cep', 1, 5) || '-' || substr(v_address->>'cep', 6, 3)));
    -- Quem recebe manda no nome/telefone do pedido de entrega.
    v_name := v_address->>'name';
    v_phone := v_address->>'phone';
    v_delivery_fee := case
      when v_shop.free_shipping_above_cents is not null
       and greatest(v_subtotal - v_discount, 0)
           >= v_shop.free_shipping_above_cents then 0
      else v_shop.delivery_fee_cents end;
    v_estimate := coalesce(v_shop.delivery_estimate_text, '');
  elsif v_fulfillment = 'retirada'
        and coalesce(v_shop.delivery_enabled, false)
        and not coalesce(v_shop.pickup_enabled, false) then
    raise exception 'esta loja so entrega, informe o endereco';
  end if;
  insert into public.orders
    (shop_id, customer_user_id, customer_name, customer_phone, items,
     subtotal_cents, discount_cents, total_cents, promo_code,
     idempotency_key, order_fingerprint, fulfillment_type,
     delivery_fee_cents, delivery_address, delivery_estimate_text)
  values (p_shop, v_customer, v_name, v_phone,
          v_items, v_subtotal, v_discount,
          greatest(v_subtotal - v_discount, 0) + v_delivery_fee,
          v_promo_code,
          nullif(trim(coalesce(p_idempotency_key, '')), ''), v_fingerprint,
          v_fulfillment, v_delivery_fee, v_address, v_estimate)
  returning id into v_order;
  if v_promo_id is not null then
    insert into public.promo_uses
      (shop_id, promo_id, code, owner_name, kind, order_id,
       customer_user_id, customer_name, customer_phone, subtotal_cents,
       discount_cents, final_cents)
    values (p_shop, v_promo_id, v_promo_code, v_promo_owner, 'pedido',
            v_order, v_customer, v_name, v_phone,
            v_subtotal, v_discount, greatest(v_subtotal - v_discount, 0));
  end if;
  return v_order;
end;
$$;
revoke all on function public.create_catalog_order(
  uuid, jsonb, text, text, text, text, text, jsonb) from public;
grant execute on function public.create_catalog_order(
  uuid, jsonb, text, text, text, text, text, jsonb)
  to anon, authenticated;
