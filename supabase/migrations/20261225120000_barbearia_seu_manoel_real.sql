-- Barbearia do Seu Manoel real na Kora (25/12/2026), MVP de captura,
-- primeira das 3 barbearias que fecham a meta das 10 (decisao do Lucas).
-- Fonte: lista nova 23/12/2026 (90 pontos) e leitura do Instagram
-- @barbeariadoseumanoel em 25/12/2026: 2.444 seguidores, 930 posts,
-- bio "Entre as melhores barbearias de Vila Velha / Aumentamos sua
-- autoestima / Ataide, Vila Velha - ES / EM BREVE Centro, V.V".
-- Foto de perfil e a logo oficial (circulo preto, letra branca,
-- "Ataide - Vila Velha ES"), nao foto de pessoa: virou a logo da
-- vitrine e guia a identidade preto e branco.
-- WhatsApp unico confirmado: link wa.me da bio e telefone da ficha
-- publica apontam o mesmo numero (27) 99741-7197.
-- Endereco da ficha publica: R. Emidio Ferreira Sacramento, 672,
-- Ataide, Vila Velha/ES. Horario da ficha: seg a sab 8h as 18h;
-- hours nulos no banco e texto pede confirmacao, ate a barbearia
-- confirmar. Unidade do Centro ainda "em breve" na bio, sem endereco.
-- Servicos de demonstracao em Consultar valor: nenhum preco publico
-- confirmado. Pix e pagamento pelo site desligados, chave nenhuma.
-- Nenhum contato foi feito com a empresa.
-- Dono temporario: Master seokora, ate a barbearia informar e-mail.
-- Idempotente sem sobrescrever: slug existente para com erro.
do $$
declare
  v_owner uuid;
  v_shop uuid;
begin
  select id into v_owner from auth.users
   where lower(email) = 'seokora@koraagenda.com.br' limit 1;
  if v_owner is null then
    raise exception 'Master seokora nao encontrado';
  end if;

  if exists (select 1 from public.shops where slug = 'barbearia-do-seu-manoel') then
    raise exception 'Slug barbearia-do-seu-manoel ja existe: conferir antes de reaplicar';
  end if;

  insert into public.shops (
    name, slug, mode, timezone, whatsapp, segment, city, description,
    hero_title, benefits, instagram, brand_color, heading_font, body_font,
    same_font, cover_url, logo_url, background_url, background_enabled,
    background_intensity, carousel_enabled, carousel_position,
    carousel_motion, banners, units, custom_text_title, custom_text,
    visibility, subscription_status, subscription_plan, trial_ends_at,
    subscription_monthly_cents, active, owner_id,
    payment_enabled, site_payment_owner_enabled, pix_enabled,
    pix_key_type, pix_key, pix_receiver_name, pix_receiver_city,
    pickup_enabled, delivery_enabled
  ) values (
    'Barbearia do Seu Manoel', 'barbearia-do-seu-manoel', 'agenda',
    'America/Sao_Paulo', '5527997417197',
    'Barbearia', 'Ataíde, Vila Velha/ES',
    'Entre as melhores barbearias de Vila Velha. Aumentamos sua autoestima, como eles divulgam na bio. Unidade em Ataíde e, em breve, também no Centro de Vila Velha.',
    'Aumentamos sua autoestima',
    '[{"title":"Ataíde, Vila Velha/ES","text":"R. Emídio Ferreira Sacramento, 672, Ataíde. Endereço da ficha pública, a confirmar com a barbearia."},{"title":"Em breve no Centro","text":"Nova unidade no Centro de Vila Velha anunciada na bio do Instagram. Endereço e abertura a confirmar."},{"title":"Corte com a gente agora","text":"Chama no WhatsApp e garanta seu horário. Seg a sáb, 8h às 18h na ficha pública, a confirmar."}]'::jsonb,
    'barbeariadoseumanoel', '#C0C0C0', 'oswald', 'inter', false,
    'https://koraagenda.com.br/assets/brand/seu-manoel-capa.webp',
    'https://koraagenda.com.br/assets/brand/seu-manoel-logo.webp',
    'https://koraagenda.com.br/assets/brand/seu-manoel-fundo.webp',
    true, 25,
    true, 'topo', 'automatico',
    '[{"image":"https://koraagenda.com.br/assets/brand/seu-manoel-banner.webp","title":"Barbearia do Seu Manoel, Ataíde"}]'::jsonb,
    '[{"name":"Ataíde","address":"R. Emídio Ferreira Sacramento, 672, Ataíde, Vila Velha/ES"}]'::jsonb,
    'Informação importante',
    'Página em implantação na Kora, feita para apresentação à barbearia. Serviços, valores, horários e a nova unidade ainda serão confirmados pela Barbearia do Seu Manoel. Logo do acervo público da própria barbearia, usada nesta apresentação.',
    '{"cover":true,"logo":true,"identity":true,"promo":false,"benefits":true,"carousel":true,"catalog":false,"services":true,"booking":true,"professionals":false,"club":false,"units":true,"contact":true,"customText":true,"unavailable":true,"mascot":false}'::jsonb,
    'teste', 'Mensal', current_date + 30, 12490, true, v_owner,
    false, false, false,
    null, null, null, null,
    false, false
  )
  returning id into v_shop;

  insert into public.barbers (shop_id, name, active)
  select v_shop, x, true from unnest(array['Profissional 1 (demonstracao)', 'Profissional 2 (demonstracao)']) x
  where not exists (select 1 from public.barbers b where b.shop_id = v_shop and b.name = x);

  insert into public.services (shop_id, name, duration_min, price_label, price_cents, price_from, description, active)
  select v_shop, x.name, x.duration, 'Consultar valor', null, false, x.description, true
  from (values
    ('Corte (demonstracao)', 40, 'Servico de demonstracao. Valor e duracao a confirmar com a barbearia.'),
    ('Barba (demonstracao)', 30, 'Servico de demonstracao. Valor e duracao a confirmar com a barbearia.'),
    ('Corte + Barba (demonstracao)', 70, 'Servico de demonstracao. Valor e duracao a confirmar com a barbearia.')
  ) as x(name, duration, description)
  where not exists (select 1 from public.services s where s.shop_id = v_shop and s.name = x.name);

  insert into public.hours (shop_id, weekday, open, close)
  select v_shop, d, null, null from generate_series(0, 6) d
  on conflict (shop_id, weekday) do nothing;
end $$;
