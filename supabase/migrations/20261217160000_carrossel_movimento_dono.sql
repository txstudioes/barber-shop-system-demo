-- Movimento do carrossel escolhido pelo dono (17/12/2026).
-- Pedido do Lucas: a opcao fica visivel para todos os donos no painel;
-- eles escolhem a posicao (topo/meio/baixo, ja existia) e se o
-- carrossel se mexe sozinho ('automatico', faixa deslizando) ou so
-- no clique do cliente ('clique', setas/pontinhos). Padrao
-- 'automatico': nenhuma vitrine muda sozinha.
alter table public.shops
  add column if not exists carousel_motion text not null default 'automatico'
    check (carousel_motion in ('automatico', 'clique'));

-- View publica igual a de 20261217130000, com carousel_motion.
-- carousel_motion vai no fim: create or replace view so acrescenta
-- coluna nova no fim (erro 42P16 se inserir no meio).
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
         site_payment_owner_enabled, carousel_motion
    from public.shops
   where public.subscription_allows(subscription_status, trial_ends_at, active);

grant select on public.public_shops to anon, authenticated;

notify pgrst, 'reload schema';
