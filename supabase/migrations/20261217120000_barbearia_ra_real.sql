-- Barbearia RA real na Kora (17/12/2026), a partir da vitrine demo.
-- Sem preco/horario/contato inventado: servicos Consultar valor, horarios
-- nulos ate Rodrigo confirmar, WhatsApp vazio, Pix/pagamento desligados.
-- Dono temporario: Master seokora, ate Rodrigo informar e-mail proprio.
do $$
declare
  v_owner uuid;
  v_shop uuid;
begin
  select id into v_owner from auth.users where lower(email)='seokora@koraagenda.com.br' limit 1;
  if v_owner is null then raise exception 'Master seokora nao encontrado'; end if;

  insert into public.shops (
    name, slug, mode, timezone, whatsapp, segment, city, description,
    hero_title, benefits, instagram, brand_color, heading_font, body_font,
    same_font, units, custom_text_title, custom_text, visibility,
    subscription_status, subscription_plan, trial_ends_at,
    subscription_monthly_cents, active, owner_id, payment_enabled, pix_enabled
  ) values (
    'Barbearia RA', 'barbearia-ra', 'agenda', 'America/Recife', '',
    'Barbearia', 'Recife/PE',
    'Barbearia RA em Recife, com unidades Torre, Cordeiro e Madalena. Valores, horarios e profissionais ainda serao confirmados pelo dono.',
    'Corte, barba e cuidado no seu tempo',
    '[{"title":"3 unidades","text":"Torre, Cordeiro e Madalena, em Recife."},{"title":"Agenda online","text":"Escolha servico, profissional, dia e horario pelo celular."},{"title":"Clube RA","text":"Plano de assinatura da barbearia. Valor a confirmar com a equipe."}]'::jsonb,
    'barbeariara', '#C9A227', 'oswald', 'inter', false,
    '[{"name":"Torre","address":""},{"name":"Cordeiro","address":""},{"name":"Madalena","address":""}]'::jsonb,
    'Informacao importante',
    'Pagina em implantacao na Kora. Servicos, valores, horarios e profissionais exibidos como demonstracao/hipoteticos ate a confirmacao do Rodrigo.',
    '{"cover":true,"logo":true,"identity":true,"promo":false,"benefits":true,"carousel":false,"catalog":false,"services":true,"booking":true,"professionals":true,"club":true,"units":true,"contact":true,"customText":true}'::jsonb,
    'teste', 'Mensal', current_date + 30, 12490, true, v_owner, false, false
  )
  on conflict (slug) do update set
    name=excluded.name, mode=excluded.mode, timezone=excluded.timezone,
    segment=excluded.segment, city=excluded.city,
    description=excluded.description, hero_title=excluded.hero_title,
    benefits=excluded.benefits, instagram=excluded.instagram,
    brand_color=excluded.brand_color, heading_font=excluded.heading_font,
    body_font=excluded.body_font, same_font=excluded.same_font,
    units=excluded.units, custom_text_title=excluded.custom_text_title,
    custom_text=excluded.custom_text, visibility=excluded.visibility,
    active=true, payment_enabled=false, pix_enabled=false
  returning id into v_shop;

  insert into public.barbers (shop_id,name,active)
  select v_shop,x,true from unnest(array['Profissional 1 (demonstracao)','Profissional 2 (demonstracao)']) x
  where not exists (select 1 from public.barbers b where b.shop_id=v_shop and b.name=x);

  insert into public.services (shop_id,name,duration_min,price_label,price_cents,price_from,description,active)
  select v_shop,x.name,x.duration,'Consultar valor',null,false,x.description,true
  from (values
    ('Corte (demonstracao)',40,'Servico hipotetico de demonstracao. Valor e duracao a confirmar.'),
    ('Barba (demonstracao)',30,'Servico hipotetico de demonstracao. Valor e duracao a confirmar.'),
    ('Corte + Barba (demonstracao)',70,'Servico hipotetico de demonstracao. Valor e duracao a confirmar.')
  ) as x(name,duration,description)
  where not exists (select 1 from public.services s where s.shop_id=v_shop and s.name=x.name);

  insert into public.club_plans (shop_id,name,description,price_label,price_cents,price_from,active)
  select v_shop,'Clube RA (demonstracao)','Plano hipotetico de demonstracao. Beneficios e valor a confirmar com Rodrigo.','Consultar valor',null,false,true
  where not exists (select 1 from public.club_plans c where c.shop_id=v_shop and c.name='Clube RA (demonstracao)');

  insert into public.hours (shop_id,weekday,open,close)
  select v_shop,d,null,null from generate_series(0,6) d
  on conflict (shop_id,weekday) do nothing;
end $$;
