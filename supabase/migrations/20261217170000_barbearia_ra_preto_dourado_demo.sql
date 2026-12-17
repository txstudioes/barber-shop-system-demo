-- Barbearia RA: identidade real da demo antiga (17/12/2026).
-- Lucas comparou a demo txstudioes.github.io/barbearia-ra-vitrine-demo
-- com a Kora e pediu as imagens melhores da demo, a paleta preto e
-- dourado dele e fundo exclusivo RA. Precos, horario, endereco e
-- avaliacao da demo NAO sao confirmados aqui: clubes e servicos
-- seguem Consultar valor ate Rodrigo confirmar.
-- Fonte Barlow (texto da demo RA) entra no catalogo fechado.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid='public.shops'::regclass and contype='c'
      and pg_get_constraintdef(oid) like '%heading_font in%'
  loop execute format('alter table public.shops drop constraint %I',c.conname); end loop;
  for c in select conname from pg_constraint
    where conrelid='public.shops'::regclass and contype='c'
      and pg_get_constraintdef(oid) like '%body_font in%'
  loop execute format('alter table public.shops drop constraint %I',c.conname); end loop;
end $$;
alter table public.shops add constraint shops_heading_font_check
  check (heading_font in ('kora','playfair-display','cormorant-garamond','lora','fraunces','montserrat','poppins','inter','dm-sans','oswald','barlow','quicksand','nunito'));
alter table public.shops add constraint shops_body_font_check
  check (body_font in ('kora','playfair-display','cormorant-garamond','lora','fraunces','montserrat','poppins','inter','dm-sans','oswald','barlow','quicksand','nunito'));

update public.shops set
  brand_color = '#C9A227',
  heading_font = 'oswald',
  body_font = 'barlow',
  same_font = false,
  cover_url = 'https://koraagenda.com.br/assets/brand/ra-capa.webp',
  logo_url = 'https://koraagenda.com.br/assets/brand/ra-logo.webp',
  background_url = 'https://koraagenda.com.br/assets/brand/ra-fundo-exclusivo.webp',
  background_enabled = true,
  background_intensity = 35,
  carousel_enabled = true,
  carousel_position = 'topo',
  carousel_motion = 'automatico',
  banners = '[{"image":"https://koraagenda.com.br/assets/brand/ra-banner-capa.webp","title":"Barbearia RA · Recife"},{"image":"https://koraagenda.com.br/assets/brand/ra-banner-clube.webp","title":"RA Club · clube de assinatura"},{"image":"https://koraagenda.com.br/assets/brand/ra-banner-kid.webp","title":"RA Club Kid · clube infantil"}]'::jsonb,
  hero_title = 'Seu horário, do seu jeito',
  description = 'Barbearia RA em Recife, com unidades Torre, Cordeiro e Madalena. Valores, horários e profissionais ainda serão confirmados pelo dono.',
  benefits = '[{"title":"3 unidades em Recife","text":"Torre, Cordeiro e Madalena. Escolha a mais perto de você."},{"title":"Agenda pelo celular","text":"Serviço, profissional, dia e horário sem precisar ligar."},{"title":"RA Club e RA Club Kid","text":"Clube de assinatura e clube infantil. Benefícios e valores a confirmar com a equipe."}]'::jsonb
where slug = 'barbearia-ra';
