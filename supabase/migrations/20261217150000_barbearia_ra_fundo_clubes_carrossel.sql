-- Barbearia RA: fundo calmo parado, dois clubes e carrossel (17/12/2026).
-- Fundo antigo tinha listras diagonais fortes e dava sensacao de mexer
-- na rolagem. Novo fundo e so degrade escuro, intensidade baixa.
-- Clubes conforme Instagram @barbeariara (RA Club: corte ilimitado,
-- desconto em outros servicos, preferencia no agendamento e sorteios
-- mensais) e clube Kid informado pelo Lucas. Sem preco inventado:
-- os dois ficam Consultar valor ate Rodrigo confirmar.
-- Banners em preto/dourado, referencia visual do Instagram dele,
-- arte propria sem foto de pessoa e sem dado nao confirmado.
do $$
declare v_shop uuid;
begin
  select id into v_shop from public.shops where slug='barbearia-ra';
  if v_shop is null then raise exception 'Barbearia RA nao encontrada'; end if;

  update public.shops set
    background_url='https://koraagenda.com.br/assets/brand/ra-fundo-calmo.webp',
    background_enabled=true,
    background_intensity=25,
    carousel_enabled=true,
    carousel_position='topo',
    banners='[{"image":"https://koraagenda.com.br/assets/brand/ra-banner-capa.webp","title":"Barbearia RA · Recife"},{"image":"https://koraagenda.com.br/assets/brand/ra-banner-clube.webp","title":"RA Club · clube de assinatura"},{"image":"https://koraagenda.com.br/assets/brand/ra-banner-kid.webp","title":"RA Club Kid · clube infantil"}]'::jsonb,
    visibility = visibility || '{"carousel":true,"club":true}'::jsonb,
    benefits='[{"title":"3 unidades em Recife","text":"Torre, Cordeiro e Madalena. Escolha a mais perto de voce."},{"title":"Agenda pelo celular","text":"Servico, profissional, dia e horario sem precisar ligar."},{"title":"RA Club e RA Club Kid","text":"Clube de assinatura e clube infantil. Beneficios e valores a confirmar com a equipe."}]'::jsonb
  where id=v_shop;

  update public.club_plans set
    name='RA Club',
    description='Clube de assinatura da Barbearia RA: corte ilimitado no mes, desconto em outros servicos, preferencia no agendamento e sorteios mensais, como divulgado no Instagram da loja. Valor a confirmar com a equipe.',
    price_label='Consultar valor', price_cents=null, price_from=false, active=true
  where shop_id=v_shop and name in ('Clube RA (demonstracao)','Clube RA','RA Club');

  insert into public.club_plans (shop_id,name,description,price_label,price_cents,price_from,active)
  select v_shop,'RA Club','Clube de assinatura da Barbearia RA: corte ilimitado no mes, desconto em outros servicos, preferencia no agendamento e sorteios mensais, como divulgado no Instagram da loja. Valor a confirmar com a equipe.','Consultar valor',null,false,true
  where not exists (select 1 from public.club_plans c where c.shop_id=v_shop and c.name='RA Club');

  insert into public.club_plans (shop_id,name,description,price_label,price_cents,price_from,active)
  select v_shop,'RA Club Kid','Clube infantil da Barbearia RA. Beneficios, idade e valor a confirmar com a equipe.','Consultar valor',null,false,true
  where not exists (select 1 from public.club_plans c where c.shop_id=v_shop and c.name='RA Club Kid');
end $$;
