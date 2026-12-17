-- Pix direto da empresa (17/12/2026).
-- A empresa cadastra a PROPRIA chave Pix (cpf, cnpj, email, telefone
-- ou aleatoria) e o cliente paga direto para ela, fora do pagamento
-- pelo site (payment_enabled/Asaas, que segue liberado so pela Kora).
-- Desligado por padrao: pix_enabled falso = chave nenhuma sai na
-- view publica, mesmo com os campos preenchidos como rascunho.
-- Quem edita e o dono (policy owner_update, so a propria empresa) ou
-- o Master (master_all): policies sao por linha, entao as colunas
-- novas ja estao cobertas, sem policy nova. O guard
-- guard_shop_subscription (20261217053000) trava assinatura, active,
-- owner_id e payment_enabled, e NAO menciona pix_*: dono altera o
-- proprio Pix livremente, payment_enabled continua travado.

alter table public.shops
  add column if not exists pix_enabled boolean not null default false,
  add column if not exists pix_key_type text,
  add column if not exists pix_key text,
  add column if not exists pix_receiver_name text,
  add column if not exists pix_receiver_city text;

-- Formatos basicos e tamanhos. Campo vazio e null (a tela grava null,
-- nunca ''); rascunho parcial com Pix desligado e permitido, mas o
-- que estiver preenchido tem que estar no formato do tipo.
alter table public.shops drop constraint if exists shops_pix_key_type_valid;
alter table public.shops add constraint shops_pix_key_type_valid
  check (pix_key_type is null
         or pix_key_type in ('cpf', 'cnpj', 'email', 'telefone', 'aleatoria'));

alter table public.shops drop constraint if exists shops_pix_key_format;
alter table public.shops add constraint shops_pix_key_format
  check (pix_key is null or (
    char_length(pix_key) between 1 and 77
    and pix_key !~ '\s'
    and case pix_key_type
      when 'cpf' then pix_key ~ '^[0-9]{11}$'
      when 'cnpj' then pix_key ~ '^[0-9]{14}$'
      when 'email' then pix_key ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
      when 'telefone' then pix_key ~ '^\+55[0-9]{10,11}$'
      when 'aleatoria' then pix_key ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      else true
    end
  ));

alter table public.shops drop constraint if exists shops_pix_receiver_name_size;
alter table public.shops add constraint shops_pix_receiver_name_size
  check (pix_receiver_name is null
         or char_length(btrim(pix_receiver_name)) between 1 and 80);

alter table public.shops drop constraint if exists shops_pix_receiver_city_size;
alter table public.shops add constraint shops_pix_receiver_city_size
  check (pix_receiver_city is null
         or char_length(btrim(pix_receiver_city)) between 1 and 60);

-- Ligado exige tudo: tipo, chave, recebedor e cidade. Sem isso a
-- vitrine geraria Pix incompleto para o cliente.
alter table public.shops drop constraint if exists shops_pix_enabled_complete;
alter table public.shops add constraint shops_pix_enabled_complete
  check (not pix_enabled or (
    pix_key_type is not null
    and pix_key is not null
    and pix_receiver_name is not null
    and pix_receiver_city is not null
  ));

-- View publica igual a de 20261217053000 (pagamento liberado), com
-- pix_* no fim: desligado expoe pix_enabled false e o resto null,
-- ligado expoe a chave para a vitrine montar o Pix do cliente.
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
         case when pix_enabled then pix_receiver_city end as pix_receiver_city
    from public.shops
   where public.subscription_allows(subscription_status, trial_ends_at, active);
grant select on public.public_shops to anon, authenticated;
