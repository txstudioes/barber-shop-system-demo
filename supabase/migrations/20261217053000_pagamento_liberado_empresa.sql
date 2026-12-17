-- Pagamento pelo site liberado por empresa (17/12/2026).
-- Problema: a vitrine da BHRISA mostrava Pix/boleto/cartao, campo de
-- CPF e "Gerar pagamento" para so depois dizer que o pagamento ainda
-- esta em teste e nao foi liberado para ela. A cliente preenchia o
-- documento a toa.
-- Agora a empresa tem payment_enabled: falso por padrao, e a vitrine
-- so mostra o painel de pagamento quando vem true explicito do banco
-- (falso ou ausente = sem painel, pedido segue pelo WhatsApp).
-- So a TX Studio nasce ligada, porque e a unica empresa cujo
-- pagamento direto o servidor aceita hoje (allowlist + recebedor no
-- payment-core). BHRISA e Marcos ficam desligadas ate terem conta
-- propria/subconta e a Kora liberar aqui E no servidor.
-- Quem liga/desliga e so a Kora (Master/SQL): o dono nao altera a
-- propria liberacao, igual a assinatura (trava abaixo).

alter table public.shops
  add column if not exists payment_enabled boolean not null default false;

update public.shops set payment_enabled = (slug = 'tx-studio');

-- Dono nunca altera a propria assinatura, o active, o dono nem a
-- liberacao de pagamento: so o master (toda mudanca vai ao audit_log
-- pela aplicacao master). auth.uid() nulo = SQL Editor/servico.
create or replace function public.guard_shop_subscription() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master() and (
       new.subscription_status is distinct from old.subscription_status
    or new.subscription_plan is distinct from old.subscription_plan
    or new.trial_ends_at is distinct from old.trial_ends_at
    or new.subscription_due_at is distinct from old.subscription_due_at
    or new.subscription_monthly_cents is distinct from old.subscription_monthly_cents
    or new.active is distinct from old.active
    or new.owner_id is distinct from old.owner_id
    or new.payment_enabled is distinct from old.payment_enabled
  ) then
    raise exception 'assinatura e gerida pela Kora';
  end if;
  return new;
end;
$$;

-- View publica igual a de 16/12/2026 (seguranca banco/promo/pedido),
-- com payment_enabled no fim para a vitrine saber se mostra o painel.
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
         payment_enabled
    from public.shops
   where public.subscription_allows(subscription_status, trial_ends_at, active);
grant select on public.public_shops to anon, authenticated;
