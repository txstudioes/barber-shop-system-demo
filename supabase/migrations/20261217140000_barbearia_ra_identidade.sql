-- Identidade visual unica da Barbearia RA (17/12/2026).
-- Nao usa a identidade do Marcos (dourado #C9A227, Oswald, couro/dourado).
-- RA: azul Recife #123B6D, detalhe coral na arte, Fraunces nos titulos,
-- DM Sans nos textos, fundo/capa/logo proprios com monograma RA.
-- Arte criada para a RA, sem foto de pessoa e sem dado inventado.

-- Arte oficial da casa pode vir do dominio da Kora (prefixo fechado).
create or replace function public.is_allowed_media_url(p_url text)
returns boolean language sql immutable as $$
  select p_url = ''
    or p_url like 'https://cfnozjnnuuastjevghlf.supabase.co/storage/v1/object/public/kora-media/%'
    or p_url like 'https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/%'
    or p_url like 'https://koraagenda.com.br/assets/brand/%';
$$;

update public.shops set
  brand_color = '#123B6D',
  heading_font = 'fraunces',
  body_font = 'dm-sans',
  same_font = false,
  cover_url = 'https://koraagenda.com.br/assets/brand/ra-capa.webp',
  logo_url = 'https://koraagenda.com.br/assets/brand/ra-logo.webp',
  background_url = 'https://koraagenda.com.br/assets/brand/ra-fundo.webp',
  background_enabled = true,
  background_intensity = 45,
  hero_title = 'Seu horario, do seu jeito',
  description = 'Barbearia RA em Recife, com unidades Torre, Cordeiro e Madalena. Valores, horarios e profissionais ainda serao confirmados pelo dono.',
  benefits = '[{"title":"3 unidades em Recife","text":"Torre, Cordeiro e Madalena. Escolha a mais perto de voce."},{"title":"Agenda pelo celular","text":"Servico, profissional, dia e horario sem precisar ligar."},{"title":"Clube RA","text":"Assinatura da barbearia. Beneficios e valor a confirmar com a equipe."}]'::jsonb
where slug = 'barbearia-ra';
