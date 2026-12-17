-- Pagamento opcional do dono (17/12/2026).
-- Pedido do Lucas: a loja recebe pagamento so se o dono quiser, com
-- alavanca Sim/Nao. Pix direto ja tinha a alavanca do dono
-- (pix_enabled, 20261217060000). Faltava o pagamento pelo site:
-- payment_enabled e a liberacao da Kora (conta propria/subconta
-- pronta, dono nao altera, trava em 20261217053000) e agora
-- site_payment_owner_enabled e a escolha do dono.
-- Vitrine, profissional e servidor de pagamento so mostram/geram
-- cobranca pelo site com os DOIS true. Dono em Nao = sem painel e
-- sem cobranca nova, mesmo liberado; pedido/agendamento segue
-- normal e o pagamento combina pelo WhatsApp ou na loja.
-- Padrao Nao (opt-in): empresa nova nasce sem receber pelo site ate
-- o dono dizer Sim. Quem ja estava liberado (TX Studio) mantem Sim
-- para nada mudar na vitrine dela. Assinatura da Kora nao passa por
-- esta alavanca: ela e sobre o cliente pagar a loja.

alter table public.shops
  add column if not exists site_payment_owner_enabled
    boolean not null default false;

update public.shops
   set site_payment_owner_enabled = true
 where payment_enabled = true;

-- View publica igual a de 20261217070000 (entrega/frete), com
-- payment_enabled efetivo (liberacao da Kora E alavanca do dono) e
-- a alavanca no fim para a vitrine recarregar a configuracao.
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
         (payment_enabled and site_payment_owner_enabled)
           as payment_enabled,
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
           as delivery_area_text,
         site_payment_owner_enabled
    from public.shops
   where public.subscription_allows(subscription_status, trial_ends_at, active);

grant select on public.public_shops to anon, authenticated;

-- Contexto do profissional igual ao de 20261217100000, com
-- payment_enabled efetivo: dono em Nao, profissional nao cobra
-- pelo site (Pix direto segue a alavanca propria dele).
drop function if exists public.professional_context();
create function public.professional_context()
returns table (
  professional_id uuid, professional_name text, barber_id uuid,
  shop_id uuid, shop_name text, shop_slug text, shop_mode text,
  pix_enabled boolean, pix_key_type text, pix_key text,
  pix_receiver_name text, pix_receiver_city text,
  payment_enabled boolean
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  return query
    select sp.id, sp.name, sp.barber_id,
           s.id, s.name, s.slug, s.mode,
           s.pix_enabled,
           case when s.pix_enabled then s.pix_key_type else null end,
           case when s.pix_enabled then s.pix_key else null end,
           case when s.pix_enabled then s.pix_receiver_name else null end,
           case when s.pix_enabled then s.pix_receiver_city else null end,
           (s.payment_enabled and s.site_payment_owner_enabled)
      from public.shop_professionals sp
      join public.shops s on s.id = sp.shop_id
     where sp.user_id = auth.uid() and sp.status = 'active'
       and public.subscription_allows(
             s.subscription_status, s.trial_ends_at, s.active)
     order by s.name asc, sp.created_at asc;
end;
$$;
revoke all on function public.professional_context() from public, anon;
grant execute on function public.professional_context() to authenticated;

notify pgrst, 'reload schema';
