-- Clube liberado para empresa real (17/12/2026).
-- Planos e imagens editaveis no painel do dono, assinantes manuais.
-- SEM cobranca automatica e SEM Pix vinculado ao clube: o interesse
-- vai para o WhatsApp da loja quando o dono cadastrar o numero.
-- Nenhum numero/preco inventado: RA segue Consultar valor e WhatsApp
-- como esta (vazio ate o Rodrigo passar).

alter table public.club_plans
  add column if not exists image_url text not null default '';

-- Mesma trava de midia das outras imagens (host conhecido, sem base64).
alter table public.club_plans
  drop constraint if exists club_plans_image_url_allowed;
alter table public.club_plans
  add constraint club_plans_image_url_allowed
  check (public.is_allowed_media_url(image_url));

-- RA pronta para uso: imagens atuais dos clubes gravadas no plano
-- (o dono troca pelo painel) e clube visivel na vitrine. Salvar a
-- vitrine nao desliga mais o clube (correcao no painel).
update public.club_plans c set image_url = case c.name
    when 'RA Club' then 'https://koraagenda.com.br/assets/brand/ra-banner-clube.webp'
    when 'RA Club Kid' then 'https://koraagenda.com.br/assets/brand/ra-banner-kid.webp'
    else c.image_url end
  from public.shops s
 where s.id = c.shop_id and s.slug = 'barbearia-ra'
   and c.name in ('RA Club', 'RA Club Kid')
   and coalesce(c.image_url, '') = '';

update public.shops
   set visibility = coalesce(visibility, '{}'::jsonb)
     || '{"club": true}'::jsonb
 where slug = 'barbearia-ra';

notify pgrst, 'reload schema';
