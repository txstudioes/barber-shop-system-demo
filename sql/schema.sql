-- Kora v1 - esquema de producao (Supabase/Postgres)
-- FINAL PARA EXECUTAR no projeto real "kora" (sa-east-1), revisado em
-- 15/12/2026 com os itens SQL da auditoria do mesmo dia (A1-A4, B1, B4,
-- B5, B7, B8, M3, M6-M12). Executar UMA vez, inteiro, no SQL Editor,
-- em projeto vazio. Passo a passo: IMPLANTACAO-15-12-2026.md.
-- Defesa em profundidade: mesmo que a tela tenha um bug, o banco barra.
-- Regra central: cada linha pertence a uma barbearia (shop_id) e o dono
-- autenticado so acessa linhas da propria barbearia (RLS).
-- Empresa NAO se cadastra sozinha: a conta nasce so pela Kora Master ao
-- fechar a assinatura (status/plano/vencimento em shops). Assinatura
-- bloqueada/cancelada ou teste vencido barra login, vitrine e agendamento
-- no banco, nao so na tela. Assinatura 'permanente' (presente, ex.: BHRISA
-- em 14/12/2026) nunca vence e nunca bloqueia por vencimento.
-- Empresa tem dois modos: 'agenda' (servico com horario) e 'catalogo'
-- (loja: produtos, carrinho no aparelho e pedido pelo WhatsApp da loja).
-- Codigos promocionais (14/12/2026): dono cria codigo com desconto em %
-- ou R$ (influenciador ou relampago), validade e limite opcionais; cada
-- uso em pedido/agendamento fica registrado em promo_uses para o painel
-- mostrar quanto o codigo vendeu. Codigo nao e listado ao publico: so
-- valida/aplica pelas funcoes controladas, desconto dos precos do banco.
-- Publico (anon) so le a vitrine e os horarios: ve tudo sem login.
-- Para FINALIZAR o agendamento, o cliente entra/cria a conta de cliente
-- dele (papel 'customer', separado de empresa e master) e so insere via
-- funcao controlada; nunca le cliente nem agendamento de ninguem.

create extension if not exists pgcrypto;

-- Midia so do armazenamento da Kora (bucket kora-media deste projeto) ou,
-- na transicao, das fotos ja publicadas da BHRISA (auditoria M3). Nada de
-- host arbitrario virando pixel de rastreamento na vitrine.
create or replace function public.is_allowed_media_url(p_url text)
returns boolean language sql immutable as $$
  select p_url = ''
    or p_url like 'https://cfnozjnnuuastjevghlf.supabase.co/storage/v1/object/public/kora-media/%'
    or p_url like 'https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/%';
$$;

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 80),
  -- Fuso da empresa (auditoria B4): validade, teste e grade usam ele.
  timezone text not null default 'America/Sao_Paulo'
    check (timezone in ('America/Sao_Paulo','America/Manaus','America/Belem',
      'America/Fortaleza','America/Recife','America/Bahia','America/Cuiaba',
      'America/Campo_Grande','America/Porto_Velho','America/Rio_Branco',
      'America/Noronha')),
  -- Link proprio da empresa para clientes: cliente.html?loja=<slug>
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    -- Link reservado da propria Kora nunca vira empresa (auditoria
    -- 15/12/2026, M9; mesma lista do nucleo, RESERVED_SLUGS).
    and slug not in ('master', 'admin', 'cliente', 'index', 'api', 'kora', 'painel', 'empresa', 'entrar', 'loja', 'vitrine', 'vendas')),
  mode text not null default 'agenda' check (mode in ('agenda', 'catalogo')),
  -- WhatsApp da loja (opcional, so digitos com DDD/DDI). Vazio = sem envio.
  whatsapp text not null default '' check (whatsapp = '' or whatsapp ~ '^[0-9]{10,13}$'),
  -- Vitrine editavel pelo dono na janela da empresa (aba Vitrine).
  -- Tudo que o cliente ve na pagina da empresa sai daqui, inclusive o SEO
  -- (titulo, descricao, Open Graph e schema LocalBusiness gerados no
  -- servidor por empresa a partir destes campos).
  segment text not null default '',
  city text not null default '',
  description text not null default '',
  promo_title text not null default '',
  promo_text text not null default '',
  hero_title text not null default '',
  benefits jsonb not null default '[]'::jsonb check (jsonb_typeof(benefits) = 'array'),
  instagram text not null default '' check (instagram = '' or instagram ~ '^[a-z0-9._]{1,30}$'),
  -- Cor da vitrine escolhida pela dona/dono (botoes, precos, destaques e
  -- hero da pagina do cliente). Padrao roxo Kora; BHRISA nasce com o
  -- vermelho dela (#9B0C0C). So hex #RRGGBB: nada de CSS livre.
  brand_color text not null default '#6D28D9'
    check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  -- Fontes da vitrine escolhidas pela dona/dono: titulos e textos
  -- separados, ou a mesma em tudo (same_font). Catalogo fechado de
  -- fontes do Google Fonts + 'kora' (atual, do aparelho): nada de
  -- nome de fonte livre. A pagina carrega so as fontes da empresa.
  heading_font text not null default 'kora'
    check (heading_font in ('kora','playfair-display','cormorant-garamond',
      'lora','fraunces','montserrat','poppins','inter','dm-sans','oswald',
      'quicksand','nunito')),
  body_font text not null default 'kora'
    check (body_font in ('kora','playfair-display','cormorant-garamond',
      'lora','fraunces','montserrat','poppins','inter','dm-sans','oswald',
      'quicksand','nunito')),
  same_font boolean not null default true,
  check (not same_font or body_font = heading_font),
  -- Foto de capa e logo: URL publica do armazenamento de arquivos
  -- (nunca base64 no banco nem no HTML). Og:image ideal 1200x630.
  cover_url text not null default '' check (public.is_allowed_media_url(cover_url)),
  logo_url text not null default '' check (public.is_allowed_media_url(logo_url)),
  -- Imagem de fundo opcional da vitrine (todas as empresas), alem do
  -- tema branco/preto do visitante. Desligada por padrao; desligada,
  -- a view publica nem expoe a imagem. Intensidade 0..100 controla
  -- quanto ela aparece atras da camada de leitura do tema.
  background_url text not null default ''
    check (public.is_allowed_media_url(background_url)),
  background_enabled boolean not null default false,
  background_intensity int not null default 35
    check (background_intensity between 0 and 100),
  -- Carrossel de banners do topo: OPCAO da empresa, desligado por
  -- padrao. So aparece na vitrine se a dona/dono ativar E tiver
  -- banners; desligado, vale a capa unica (cover_url). Banners:
  -- [{image (URL https do armazenamento), title curto opcional}], ate 5.
  carousel_enabled boolean not null default false,
  -- Posicao na vitrine, escolha da empresa: topo (hero), meio (entre os
  -- destaques e o catalogo/agendamento) ou baixo (antes do rodape).
  carousel_position text not null default 'topo'
    check (carousel_position in ('topo', 'meio', 'baixo')),
  banners jsonb not null default '[]'::jsonb
    check (jsonb_typeof(banners) = 'array' and jsonb_array_length(banners) <= 5),
  -- Unidades: [{name, address}], editadas pelo dono.
  units jsonb not null default '[]'::jsonb check (jsonb_typeof(units) = 'array'),
  -- Campo de texto livre da empresa (aviso, historia, recado): titulo +
  -- texto puro, exibido com escape na vitrine (sem HTML livre).
  custom_text_title text not null default ''
    check (char_length(custom_text_title) <= 80),
  custom_text text not null default ''
    check (char_length(custom_text) <= 1200),
  -- Interruptores "O que aparece na sua vitrine" (15/12/2026): objeto
  -- {cover, logo, identity, promo, benefits, carousel, catalog,
  -- services, booking, professionals, club, units, contact, customText}
  -- com booleanos. Chave ausente = ligado (padrao de empresa existente,
  -- nada some sozinho); so false explicito desliga. Bloco desligado nao
  -- sai na view publica nem nas policies abaixo, e agendamento/pedido
  -- sao barrados nas funcoes. O conteudo cadastrado fica guardado.
  visibility jsonb not null default '{}'::jsonb
    check (jsonb_typeof(visibility) = 'object'),
  -- Assinatura da empresa na Kora, gerida SO pelo Kora Master (painel
  -- de CEO). ativa/teste dentro do prazo/atrasada: entra (atrasada com
  -- aviso). bloqueada/cancelada/teste vencido: nao loga, vitrine e
  -- agendamento fora do ar. Plano e texto livre (ex. 'Mensal').
  subscription_status text not null default 'ativa'
    check (subscription_status in ('ativa', 'teste', 'atrasada', 'bloqueada', 'cancelada', 'permanente')),
  subscription_plan text not null default '',
  trial_ends_at date,
  subscription_due_at date,
  -- Mensalidade da assinatura em centavos, editavel so pelo master.
  -- Padrao 12490 (R$ 124,90/mes), preco final decidido pelo Lucas
  -- em 17/12/2026; anual R$ 1.124,90 (economia de R$ 373,90 sobre
  -- 12 meses no mensal, cerca de 3 meses de desconto). Permanente (presente)
  -- nunca fatura: mensalidade 0 forcada pela trava abaixo. Esta coluna
  -- nao entra na view publica da vitrine.
  subscription_monthly_cents int not null default 12490
    check (subscription_monthly_cents >= 0),
  check (subscription_status <> 'teste' or trial_ends_at is not null),
  -- Permanente nao tem fim, nem vencimento, nem mensalidade.
  check (subscription_status <> 'permanente'
    or (trial_ends_at is null and subscription_due_at is null
        and subscription_monthly_cents = 0)),
  -- Espelho operacional do bloqueio (master mantem em sincronia).
  active boolean not null default true,
  owner_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.barbers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  active boolean not null default true,
  unique (id, shop_id)
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  duration_min int not null check (duration_min between 5 and 480),
  price_label text not null default 'Consultar valor',
  -- Preco fechado numerico (auditoria M6): nulo = consultar valor ou
  -- "a partir de". Desconto/total usam SO este numero, nunca o rotulo.
  price_cents int check (price_cents is null or price_cents between 1 and 100000000),
  price_from boolean not null default false,
  -- Descricao do servico, igual ao nucleo (auditoria 15/12/2026, A3d).
  description text not null default '',
  -- Midia do servico (se tiver): mesmo limite do produto, ate 5 fotos
  -- e 1 video, URLs publicas do armazenamento (nunca base64).
  photos jsonb not null default '[]'::jsonb
    check (jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) <= 5),
  video_url text not null default '' check (public.is_allowed_media_url(video_url)),
  active boolean not null default true,
  unique (id, shop_id)
);

-- Produtos da empresa: no catalogo sao a loja; na agenda sao os opcionais
-- oferecidos antes de finalizar o agendamento. Preco em centavos, inteiro.
-- Esgotado continua visivel na vitrine, marcado (available = false).
-- Midia: ate 5 fotos (a primeira e a capa) e 1 video por produto.
create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  category text not null default '',
  description text not null default '',
  price_cents int not null check (price_cents >= 0),
  colors jsonb not null default '[]'::jsonb check (jsonb_typeof(colors) = 'array'),
  sizes jsonb not null default '[]'::jsonb check (jsonb_typeof(sizes) = 'array'),
  -- Fotos: URLs publicas do armazenamento (nunca base64).
  photo_url text not null default '' check (public.is_allowed_media_url(photo_url)),
  photos jsonb not null default '[]'::jsonb
    check (jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) <= 5),
  video_url text not null default '' check (public.is_allowed_media_url(video_url)),
  available boolean not null default true,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, shop_id)
);

-- Horarios de funcionamento: a semana da Kora e segunda a sabado
-- (weekday 1..6); domingo (0) nasce fechado na criacao da empresa e
-- fica fora da apresentacao/schema. A linha de domingo continua
-- existindo como possibilidade tecnica, fechada por padrao.
create table public.hours (
  shop_id uuid not null references public.shops(id) on delete cascade,
  weekday int not null check (weekday between 0 and 6),
  open time,
  close time,
  primary key (shop_id, weekday),
  check ((open is null and close is null) or (open is not null and close is not null and open < close))
);

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  barber_id uuid,
  date date not null,
  from_time time not null,
  to_time time not null,
  check (from_time < to_time),
  foreign key (barber_id, shop_id) references public.barbers(id, shop_id) on delete cascade
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  -- Vinculo com a conta de cliente (auth.users, papel 'customer') quando
  -- o agendamento foi feito logado. Nulo = cadastro manual da empresa.
  customer_user_id uuid references auth.users(id) on delete set null,
  name text not null,
  phone text not null,
  notes text not null default '',
  unique (shop_id, phone),
  unique (id, shop_id)
);
-- Uma conta de cliente tem no maximo um cadastro por empresa.
create unique index clients_shop_customer_unique
  on public.clients (shop_id, customer_user_id)
  where customer_user_id is not null;

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  barber_id uuid not null,
  service_id uuid not null,
  client_id uuid not null,
  -- Conta de cliente que finalizou o agendamento (obrigatoria no fluxo
  -- da vitrine; a funcao book_appointment deriva de auth.uid()).
  customer_user_id uuid references auth.users(id) on delete set null,
  date date not null,
  time time not null,
  duration_min int not null check (duration_min between 5 and 480),
  status text not null default 'confirmado'
    check (status in ('confirmado', 'cancelado', 'concluido')),
  -- Codigo promocional usado (snapshot) e valores do momento da reserva.
  -- Servico "Consultar valor": final_total_cents nulo (preco nao
  -- inventado) e o desconto valeu so sobre os produtos com preco.
  promo_code text not null default '',
  customer_cpf_masked text not null default ''
    check (customer_cpf_masked = ''
           or customer_cpf_masked ~ '^\*\*\*\.\*\*\*\.[0-9]{3}-[0-9]{2}$'),
  subtotal_cents int not null default 0 check (subtotal_cents >= 0),
  discount_cents int not null default 0
    check (discount_cents >= 0 and discount_cents <= subtotal_cents),
  final_total_cents int check (final_total_cents is null or final_total_cents >= 0),
  created_at timestamptz not null default now(),
  -- FKs compostas (auditoria A4): profissional/servico/cliente tem que
  -- ser da MESMA empresa do agendamento.
  foreign key (barber_id, shop_id) references public.barbers(id, shop_id),
  foreign key (service_id, shop_id) references public.services(id, shop_id),
  foreign key (client_id, shop_id) references public.clients(id, shop_id)
);

-- Produtos opcionais escolhidos junto do agendamento, com preco congelado
-- do cadastro no momento da reserva (snapshot). So entram pela funcao
-- book_appointment, validados contra produtos da mesma empresa.
create table public.appointment_products (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid,
  name text not null,
  size text not null default '',
  qty int not null check (qty between 1 and 10),
  price_cents int not null check (price_cents >= 0),
  subtotal_cents int not null check (subtotal_cents >= 0),
  unique (appointment_id, product_id, size),
  foreign key (product_id, shop_id) references public.products(id, shop_id) on delete set null
);

-- Clube/Assinatura: nesta etapa estrutura e cadastro, sem cobranca
-- automatica real (cobranca recorrente e fase posterior).
create table public.club_plans (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  description text not null default '',
  price_label text not null default 'Consultar valor',
  price_cents int check (price_cents is null or price_cents between 1 and 100000000),
  price_from boolean not null default false,
  active boolean not null default true,
  unique (id, shop_id)
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  plan_id uuid not null,
  client_id uuid not null,
  status text not null default 'ativa'
    check (status in ('ativa', 'pausada', 'cancelada')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  -- FK composta: plano e cliente tem que ser da MESMA empresa da assinatura.
  foreign key (plan_id, shop_id) references public.club_plans(id, shop_id) on delete cascade,
  foreign key (client_id, shop_id) references public.clients(id, shop_id) on delete cascade
);

-- Codigos promocionais da empresa (aba Codigos do painel): texto unico
-- POR EMPRESA, desconto em % OU em R$ (centavos), dono do codigo opcional
-- (ex.: influenciador), validade opcional (relampago), limite de usos
-- opcional e ativo/inativo. Cliente nao cria nem lista codigo: so aplica
-- pelas funcoes controladas abaixo.
create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9_-]{1,29}$'),
  owner_name text not null default '',
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_percent numeric(5,2) not null default 0
    check (discount_percent >= 0 and discount_percent <= 100),
  discount_amount_cents int not null default 0
    check (discount_amount_cents >= 0),
  expires_at date,
  usage_limit int check (usage_limit is null or usage_limit >= 1),
  -- Codigo restrito (14/12/2026): um uso por cliente e/ou so primeira
  -- compra, vinculado a conta do cliente. Qualquer um ligado exige
  -- cliente logado; validacao em validate_promo_code.
  one_per_customer boolean not null default false,
  first_purchase boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, code),
  check ((discount_type = 'percent' and discount_percent > 0)
      or (discount_type = 'fixed' and discount_amount_cents > 0))
);

-- Pedidos do catalogo finalizados pela vitrine (itens com preco
-- congelado do cadastro). So entram pela funcao create_catalog_order.
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_user_id uuid references auth.users(id) on delete set null,
  customer_name text not null default '',
  customer_phone text not null default '',
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  subtotal_cents int not null check (subtotal_cents >= 0),
  discount_cents int not null default 0
    check (discount_cents >= 0 and discount_cents <= subtotal_cents),
  total_cents int not null check (total_cents >= 0),
  promo_code text not null default '',
  customer_cpf_masked text not null default ''
    check (customer_cpf_masked = ''
           or customer_cpf_masked ~ '^\*\*\*\.\*\*\*\.[0-9]{3}-[0-9]{2}$'),
  -- Idempotencia (auditoria A1): chave da tentativa gerada pela tela e
  -- impressao do pedido identico; repeticao nao cria pedido nem queima
  -- codigo de novo (ver create_catalog_order).
  idempotency_key text check (idempotency_key is null or char_length(idempotency_key) between 8 and 80),
  order_fingerprint text not null default '',
  -- Fluxo de entrega: recebido -> preparando -> enviado -> entregue.
  -- So o dono muda (policy owner_update); cliente le o proprio e ve o
  -- aviso de enviado no perfil. Prazo informado: 10 a 25 dias.
  status text not null default 'recebido'
    check (status in ('recebido', 'preparando', 'enviado', 'entregue')),
  shipped_at timestamptz,
  status_updated_at timestamptz,
  created_at timestamptz not null default now(),
  check (total_cents = subtotal_cents - discount_cents)
);

create or replace function public.snapshot_order_cpf_masked()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.customer_user_id is not null then
    select public.mask_cpf(cp.cpf) into new.customer_cpf_masked
      from public.customer_profiles cp
     where cp.user_id = new.customer_user_id;
    new.customer_cpf_masked := coalesce(new.customer_cpf_masked, '');
  else
    new.customer_cpf_masked := '';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_cpf_masked_snapshot on public.orders;
create trigger orders_cpf_masked_snapshot
  before insert on public.orders
  for each row execute function public.snapshot_order_cpf_masked();


-- Cada uso de codigo, registrado na finalizacao (pedido ou agendamento):
-- e daqui que o painel soma usos, total vendido e desconto concedido por
-- codigo (o ganho do influenciador). Snapshot de codigo/dono: editar ou
-- excluir o codigo depois nao apaga o historico. So as funcoes
-- controladas inserem; dono so le (nao forja estatistica).
create table public.promo_uses (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  promo_id uuid references public.promo_codes(id) on delete set null,
  code text not null,
  owner_name text not null default '',
  kind text not null check (kind in ('pedido', 'agendamento')),
  appointment_id uuid references public.appointments(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  -- Conta do cliente que usou (codigo restrito e historico no perfil).
  customer_user_id uuid references auth.users(id) on delete set null,
  customer_name text not null default '',
  customer_phone text not null default '',
  subtotal_cents int not null check (subtotal_cents >= 0),
  discount_cents int not null
    check (discount_cents >= 0 and discount_cents <= subtotal_cents),
  final_cents int not null check (final_cents >= 0),
  created_at timestamptz not null default now(),
  check (final_cents = subtotal_cents - discount_cents)
);
create index promo_uses_shop_promo_idx on public.promo_uses (shop_id, promo_id, created_at desc);
create index promo_uses_customer_idx on public.promo_uses (shop_id, customer_user_id, created_at desc);
create index orders_customer_idx on public.orders (shop_id, customer_user_id, created_at desc);
create unique index orders_idempotency_unique on public.orders (shop_id, idempotency_key)
  where idempotency_key is not null;
create index orders_fingerprint_idx on public.orders (shop_id, order_fingerprint, created_at desc);

-- Tentativas de codigo promo com falha (16/12/2026): so hash do
-- identificador, sem IP cru nem codigo tentado; sem policy/grant,
-- somente as funcoes security definer acessam.
create table public.promo_attempts (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  identifier_hash text not null check (identifier_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index promo_attempts_shop_identifier_idx
  on public.promo_attempts (shop_id, identifier_hash, created_at desc);
create index promo_attempts_shop_created_idx
  on public.promo_attempts (shop_id, created_at desc);
-- Anti agendamento duplo no nivel do banco: dois agendamentos confirmados
-- do mesmo barbeiro nao podem se sobrepor (exige extensao btree_gist).
create extension if not exists btree_gist;
alter table public.appointments add constraint no_overlap
  exclude using gist (
    barber_id with =,
    tsrange((date + time), (date + time) + make_interval(mins => duration_min)) with &&
  ) where (status = 'confirmado');

-- Nivel Kora Master (acima das empresas): papel por usuario.
-- OBRIGATORIO na versao com banco real: conta master com senha forte e
-- verificacao em duas etapas (2FA/MFA) ativada no Supabase Auth, e todo
-- acesso/acao master sobre dados de empresa registrado em audit_log.
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'customer'
    check (role in ('master', 'owner', 'customer'))
);

-- CPF opcional (16/12/2026): confirmar identidade na retirada.
-- Validacao real de CPF: 11 digitos, sem repeticao, digitos
-- verificadores conferidos. Vazio/nulo e aceito fora daqui (opcional).
create or replace function public.valid_cpf(p_cpf text)
returns boolean
language plpgsql immutable as $$
declare
  d text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  s int;
  i int;
begin
  if d !~ '^[0-9]{11}$' then return false; end if;
  if d ~ '^([0-9])\1{10}$' then return false; end if;
  s := 0;
  for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
  if (case when (s * 10) % 11 = 10 then 0 else (s * 10) % 11 end)
       <> substr(d, 10, 1)::int then return false; end if;
  s := 0;
  for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
  if (case when (s * 10) % 11 = 10 then 0 else (s * 10) % 11 end)
       <> substr(d, 11, 1)::int then return false; end if;
  return true;
end;
$$;

create or replace function public.mask_cpf(p_cpf text)
returns text
language sql immutable as $$
  select case
    when regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g') ~ '^[0-9]{11}$'
    then '***.***.'
      || substr(regexp_replace(p_cpf, '\D', '', 'g'), 7, 3)
      || '-' || substr(regexp_replace(p_cpf, '\D', '', 'g'), 10, 2)
    else '' end;
$$;

-- Dados da conta de cliente (nome/WhatsApp pre-preenchidos no retorno).
-- A senha fica so no Supabase Auth, nunca nesta tabela. CPF opcional,
-- so digitos e valido; painel comum so ve mascarado, completo so pela
-- RPC reveal_customer_cpf (dono/master + AAL2 + auditoria).
create table public.customer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  phone text not null check (phone ~ '^[0-9+() -]{10,20}$'),
  cpf text check (cpf is null or public.valid_cpf(cpf)),
  created_at timestamptz not null default now()
);

-- Signup publico cria SOMENTE cliente: o papel nasce 'customer' aqui,
-- ignorando qualquer papel que venha nos metadados do cadastro.
-- Empresa e master sao promovidos depois, pela Kora Master (Auth Admin).
create or replace function public.handle_new_customer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id) do nothing;
  -- Sanitizado (auditoria M10): nome cortado e telefone fora do formato
  -- cai no fallback, nunca derruba o cadastro inteiro.
  insert into public.customer_profiles (user_id, name, phone, cpf)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''),
      nullif(trim(new.raw_user_meta_data->>'full_name'), ''), 'Cliente'), 80),
    case when coalesce(trim(new.raw_user_meta_data->>'phone'), '') ~ '^[0-9+() -]{10,20}$'
         then trim(new.raw_user_meta_data->>'phone') else '0000000000' end,
    case when public.valid_cpf(new.raw_user_meta_data->>'cpf')
         then regexp_replace(new.raw_user_meta_data->>'cpf', '\D', '', 'g')
         else null end
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_customer();

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  action text not null,
  shop_id uuid references public.shops(id) on delete set null,
  details text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- RLS: isolamento total entre barbearias ----------
alter table public.shops enable row level security;
alter table public.barbers enable row level security;
alter table public.services enable row level security;
alter table public.products enable row level security;
alter table public.hours enable row level security;
alter table public.blocks enable row level security;
alter table public.clients enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_products enable row level security;
alter table public.club_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.profiles enable row level security;
alter table public.customer_profiles enable row level security;
alter table public.audit_log enable row level security;
alter table public.promo_codes enable row level security;
alter table public.promo_uses enable row level security;
alter table public.orders enable row level security;
alter table public.promo_attempts enable row level security;

-- Assinatura permite acesso? (login/painel e vitrine usam a mesma regra)
create or replace function public.subscription_allows(
  p_status text, p_trial_ends_at date, p_active boolean
) returns boolean
language sql stable as $$
  select p_active and (p_status = 'permanente' or (
    p_status in ('ativa', 'atrasada')
    or (p_status = 'teste' and p_trial_ends_at >= current_date)
  ));
$$;

create or replace function public.shop_is_public(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.shops s
     where s.id = p_shop
       and public.subscription_allows(s.subscription_status, s.trial_ends_at, s.active)
  );
$$;

-- Interruptor de visibilidade da vitrine: so false explicito desliga;
-- chave ausente/estranha vale ligado. O carrossel segue carousel_enabled
-- (fonte unica, sincronizada pela trava guard_shop_visibility).
create or replace function public.shop_visibility(p_shop uuid, p_key text)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when s.mode = 'catalogo'
           and p_key in ('booking','services','professionals','club')
        then false
      when p_key = 'carousel' then s.carousel_enabled
      else (s.visibility ->> p_key) is distinct from 'false' end
      from public.shops s where s.id = p_shop
  ), false);
$$;


-- Verificacao em duas etapas imposta no banco (16/12/2026).
-- Regra simples: quem NAO ativou o autenticador entra como sempre
-- (sessao aal1); quem ativou (fator TOTP verificado em
-- auth.mfa_factors) so passa com sessao forte aal2, ou seja, depois
-- de confirmar o codigo de 6 digitos. Sem isso, senha vazada sozinha
-- abria o painel pela API mesmo com a tela pedindo o codigo.
-- security definer porque a role authenticated nao le auth.mfa_factors
-- direto (e nao deve: a funcao devolve so sim/nao da propria conta).
create or replace function public.mfa_satisfied() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (
      select 1 from auth.mfa_factors f
       where f.user_id = auth.uid()
         and f.factor_type = 'totp'
         and f.status = 'verified'
    )
  );
$$;

-- Empresa do dono logado, somente com assinatura que permite acesso
-- e, se o dono ativou duas etapas, somente com o codigo confirmado
-- (mfa_satisfied). Bloqueada/cancelada/teste vencido: my_shop_id()
-- nulo e nenhuma policy owner_all abre, mesmo com sessao antiga.
create or replace function public.my_shop_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.shops
   where owner_id = auth.uid()
     and public.mfa_satisfied()
     and public.subscription_allows(subscription_status, trial_ends_at, active)
   limit 1;
$$;

create or replace function public.is_master() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mfa_satisfied() and exists (
    select 1 from public.profiles
     where user_id = auth.uid() and role = 'master'
  );
$$;

-- Cliente final NAO entra nesta trava nesta etapa: ele nao tem tela
-- de ativar/confirmar codigo, entao exigir aal2 dele trancaria a
-- vitrine. Se um dia o cliente ganhar duas etapas na tela, a mesma
-- mfa_satisfied() entra aqui.
create or replace function public.is_customer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
     where user_id = auth.uid() and role = 'customer'
  );
$$;

-- Perfil: cada usuario ve so o proprio papel; master ve e gerencia todos.
-- Conta de empresa nao descobre quem e master nem enxerga o nivel master.
create policy own_profile on public.profiles
  for select to authenticated using (user_id = auth.uid());
-- Cliente nunca se promove: se um dia atualizar o proprio perfil, o papel
-- continua 'customer'. Promocao a empresa/master so pela Kora Master.
create policy own_profile_customer on public.profiles
  for update to authenticated
  using (user_id = auth.uid() and role = 'customer')
  with check (user_id = auth.uid() and role = 'customer');
create policy own_customer_profile on public.customer_profiles
  for all to authenticated
  using (user_id = auth.uid() and public.is_customer())
  with check (user_id = auth.uid() and public.is_customer());
create policy master_all on public.customer_profiles
  for all to authenticated
  using (public.is_master()) with check (public.is_master());
create policy master_all on public.profiles
  for all to authenticated
  using (public.is_master()) with check (public.is_master());

-- Auditoria: so master le e registra. Empresa e publico nao acessam.
-- Append-only (auditoria M12): master le e registra, nao edita nem apaga
-- o proprio rastro.
create policy master_read on public.audit_log
  for select to authenticated using (public.is_master());
create policy master_insert on public.audit_log
  for insert to authenticated
  with check (public.is_master() and actor_id = auth.uid());

-- Dono: le e edita apenas a propria empresa. SEM insert/delete: empresa
-- nao se cadastra sozinha, quem cria e a Kora Master (policy master_all).
-- A leitura tambem exige mfa_satisfied(): dono que ativou duas etapas
-- nao le nem a propria loja com sessao so de senha (aal1). A tela de
-- codigo aparece antes dessa leitura (mfaGate em js/real.js), e o
-- papel vem de profiles (own_profile), entao ninguem fica sem caminho
-- para confirmar o codigo. Quem nao ativou le normalmente.
create policy owner_read on public.shops
  for select to authenticated
  using (owner_id = auth.uid() and public.mfa_satisfied());
create policy owner_update on public.shops
  for update to authenticated
  using (id = public.my_shop_id())
  with check (id = public.my_shop_id() and owner_id = auth.uid());

-- Dono nunca altera a propria assinatura, o active nem o dono da empresa:
-- so o master muda status/plano/vencimento/mensalidade (toda mudanca vai
-- ao audit_log
-- pela aplicacao master).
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
  ) then
    raise exception 'assinatura e gerida pela Kora';
  end if;
  return new;
end;
$$;
create trigger guard_shop_subscription
  before update on public.shops
  for each row execute function public.guard_shop_subscription();

-- Visibilidade tolerante e coerente com o modo (16/12/2026): chave
-- desconhecida/nao booleana e descartada, parcial mescla sobre o
-- anterior, catalogo nao liga bloco de agenda e carousel_enabled e
-- visibility.carousel terminam iguais, sem quebrar salvar a vitrine.
create or replace function public.guard_shop_visibility() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_keys text[] := array['cover','logo','identity','promo','benefits',
    'carousel','catalog','services','booking','professionals','club',
    'units','contact','customText','unavailable','mascot'];
  v_key text;
  v_clean jsonb := '{}'::jsonb;
  v_carousel boolean;
begin
  if tg_op = 'UPDATE' and (new.visibility is null
       or jsonb_typeof(new.visibility) <> 'object') then
    new.visibility := coalesce(old.visibility, '{}'::jsonb);
  end if;
  if new.visibility is null or jsonb_typeof(new.visibility) <> 'object' then
    new.visibility := '{}'::jsonb;
  end if;
  -- Parcial em update mescla sobre o anterior: interruptor nao enviado
  -- fica como estava, em vez de voltar ao padrao sem o dono pedir.
  if tg_op = 'UPDATE' and old.visibility is not null
     and jsonb_typeof(old.visibility) = 'object' then
    new.visibility := old.visibility || new.visibility;
  end if;
  foreach v_key in array v_keys loop
    v_clean := v_clean || jsonb_build_object(v_key,
      case when jsonb_typeof(new.visibility -> v_key) = 'boolean'
           then (new.visibility ->> v_key)::boolean
           else v_key <> 'carousel' end);
  end loop;
  if tg_op = 'UPDATE'
     and jsonb_typeof(new.visibility -> 'carousel') = 'boolean'
     and (new.visibility ->> 'carousel')::boolean
         is distinct from (old.visibility ->> 'carousel')::boolean then
    v_carousel := (new.visibility ->> 'carousel')::boolean;
  elsif tg_op = 'INSERT'
     and jsonb_typeof(new.visibility -> 'carousel') = 'boolean'
     and coalesce(new.carousel_enabled, false) = false then
    v_carousel := (new.visibility ->> 'carousel')::boolean;
  else
    v_carousel := coalesce(new.carousel_enabled, false);
  end if;
  new.carousel_enabled := v_carousel;
  v_clean := v_clean || jsonb_build_object('carousel', v_carousel);
  new.visibility := v_clean;
  return new;
end;
$$;
create trigger guard_shop_visibility
  before insert or update on public.shops
  for each row execute function public.guard_shop_visibility();

create policy owner_all on public.barbers
  for all to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());
create policy owner_all on public.services
  for all to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());
create policy owner_all on public.products
  for all to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());
create policy owner_all on public.hours
  for all to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());
create policy owner_all on public.blocks
  for all to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());
create policy owner_all on public.clients
  for all to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());
-- Dono NAO insere agendamento nem produto de agendamento (auditoria
-- A4): le a agenda e so muda o status (colunas travadas por trigger).
create policy owner_read on public.appointments
  for select to authenticated using (shop_id = public.my_shop_id());
create policy owner_update on public.appointments
  for update to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());
create policy owner_read on public.appointment_products
  for select to authenticated using (shop_id = public.my_shop_id());
-- Cliente logado: le so o proprio cadastro e os proprios agendamentos.
-- Sem policy de escrita direta: agendar/cancelar so pelas funcoes abaixo.
-- my_shop_id() e nulo para cliente, entao nenhuma policy owner_all abre.
create policy customer_own on public.clients
  for select to authenticated
  using (customer_user_id = auth.uid() and public.is_customer());
create policy customer_own on public.appointments
  for select to authenticated
  using (customer_user_id = auth.uid() and public.is_customer());
create policy customer_own on public.appointment_products
  for select to authenticated
  using (public.is_customer() and exists (
    select 1 from public.appointments a
     where a.id = appointment_id and a.customer_user_id = auth.uid()));
create policy owner_all on public.club_plans
  for all to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());
create policy owner_all on public.subscriptions
  for all to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());
-- Codigos: dono cria/edita/desativa/exclui so os da propria empresa.
-- Sem policy para anon/customer: codigo nao e listado ao publico, so
-- validado/aplicado pelas funcoes controladas (security definer).
create policy owner_all on public.promo_codes
  for all to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());

-- Codigo novo (ou texto alterado) precisa ser forte o bastante para nao
-- ser adivinhado em poucas tentativas: 6+ caracteres, letra e numero, e
-- fora da lista obvia. Codigo antigo fraco continua existindo e pode ser
-- editado/desativado; so nao nasce outro igual.
create or replace function public.guard_promo_code_strength() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.code is distinct from old.code then
    if char_length(new.code) < 6
       or new.code !~ '[A-Z]' or new.code !~ '[0-9]'
       or new.code in ('DEMO10','PROMO10','DESCONTO10','BEMVINDO10',
                       'PRIMEIRA10','TESTE10','CODIGO10','LOJA10') then
      raise exception 'codigo fraco: use pelo menos 6 caracteres com letras e numeros, sem codigo obvio';
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_promo_code_strength
  before insert or update on public.promo_codes
  for each row execute function public.guard_promo_code_strength();
-- Usos e pedidos: dono le os da propria empresa (estatisticas e historico)
-- e atualiza status do pedido; inserir uso/pedido so pelas funcoes, para
-- ninguem forjar venda nem desconto.
create policy owner_read on public.promo_uses
  for select to authenticated using (shop_id = public.my_shop_id());
create policy owner_read on public.orders
  for select to authenticated using (shop_id = public.my_shop_id());
-- Cliente logado le so os proprios pedidos e usos de codigo (perfil:
-- ultimas compras, status/entrega, codigos usados). Sem escrita direta.
create policy customer_own on public.orders
  for select to authenticated
  using (customer_user_id = auth.uid() and public.is_customer());
create policy customer_own on public.promo_uses
  for select to authenticated
  using (customer_user_id = auth.uid() and public.is_customer());
create policy owner_update on public.orders
  for update to authenticated
  using (shop_id = public.my_shop_id()) with check (shop_id = public.my_shop_id());

-- Kora Master: acesso total a todas as empresas (listar, criar empresa
-- e login do dono via Auth Admin, ativar/desativar, redefinir senha do dono
-- via Auth Admin, ver totais). Toda acao deve gravar em audit_log.
create policy master_all on public.shops
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.barbers
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.services
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.products
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.hours
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.blocks
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.clients
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.appointments
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.appointment_products
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.club_plans
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.subscriptions
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.promo_codes
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.promo_uses
  for all to authenticated using (public.is_master()) with check (public.is_master());
create policy master_all on public.orders
  for all to authenticated using (public.is_master()) with check (public.is_master());

-- Publico: le so vitrine (empresa pelo slug, profissionais/servicos/planos
-- ativos, horarios). Sem policy de leitura em clients/appointments/blocks/
-- subscriptions para anon: nome, telefone e assinatura de cliente nunca
-- saem para a internet. A tabela shops nao e lida direto pelo anon (para
-- nao expor owner_id); a vitrine usa a view abaixo, so com colunas publicas.
-- A view ja entrega filtrado pelos interruptores do dono: bloco
-- desligado nao expoe o dado (contato, capa, logo, chamada, promocao,
-- beneficios, unidades, texto livre), so o nome continua para a
-- vitrine ser identificavel. visibility vai junto para a tela montar
-- os blocos sem adivinhar.
create view public.public_shops as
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
         background_enabled, background_intensity
    from public.shops
   where public.subscription_allows(subscription_status, trial_ends_at, active);
grant select on public.public_shops to anon, authenticated;
create policy public_read on public.barbers for select to anon, authenticated
  using (active and public.shop_is_public(shop_id)
         and public.shop_visibility(shop_id, 'professionals'));
-- Servico indisponivel aparece no fim da vitrine (tela ordena), salvo
-- se o dono desligar visibility.unavailable.
create policy public_read on public.services for select to anon, authenticated
  using ((active or public.shop_visibility(shop_id, 'unavailable'))
         and public.shop_is_public(shop_id)
         and public.shop_visibility(shop_id, 'services'));
-- Catalogo publico: produto disponivel e esgotado (marcado na vitrine).
-- Catalogo desligado nao expoe produto nenhum.
create policy public_read on public.products for select to anon, authenticated
  using ((available or public.shop_visibility(shop_id, 'unavailable'))
         and public.shop_is_public(shop_id)
         and public.shop_visibility(shop_id, 'catalog'));
create policy public_read on public.hours for select to anon, authenticated
  using (public.shop_is_public(shop_id)
         and public.shop_visibility(shop_id, 'booking'));
create policy public_read on public.club_plans for select to anon, authenticated
  using (active and public.shop_is_public(shop_id)
         and public.shop_visibility(shop_id, 'club'));

-- Codigo promocional sem enumeracao (16/12/2026): anonimo recebe a
-- mesma recusa generica para inexistente/inativo/vencido/esgotado/
-- restrito, previa tem freio por hash de identificador e cliente
-- logado mantem explicacao especifica.
create or replace function public.promo_attempt_identifier(p_shop uuid)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_headers jsonb := coalesce(
    nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip text := split_part(coalesce(
    v_headers ->> 'cf-connecting-ip',
    v_headers ->> 'x-forwarded-for',
    v_headers ->> 'x-real-ip', ''), ',', 1);
  v_raw text;
begin
  if auth.uid() is not null then
    v_raw := 'conta:' || auth.uid()::text;
  else
    v_raw := 'rede:' || trim(v_ip) || '|'
      || left(coalesce(v_headers ->> 'user-agent', ''), 160);
  end if;
  return encode(sha256(convert_to(p_shop::text || '|' || v_raw, 'UTF8')), 'hex');
end;
$$;
revoke all on function public.promo_attempt_identifier(uuid)
  from public, anon, authenticated;

-- Validacao interna: para anonimo (ou conta que nao e cliente), toda
-- recusa de codigo vira a MESMA mensagem generica, exista ele ou nao,
-- esteja inativo, vencido, esgotado ou restrito. Cliente logado continua
-- recebendo a explicacao especifica (ja usou, primeira compra etc.).
create or replace function public.validate_promo_code(
  p_shop uuid, p_code text, p_base_cents int, p_lock boolean default false
) returns table (promo_id uuid, code text, owner_name text, discount_cents int)
language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(translate(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g'),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN'));
  v_promo public.promo_codes%rowtype;
  v_discount int;
  v_generic constant text :=
    'esse codigo nao esta disponivel nesta empresa, confira se digitou certo';
  v_customer boolean := auth.uid() is not null and public.is_customer();
begin
  if v_code !~ '^[A-Z0-9][A-Z0-9_-]{1,29}$' then
    raise exception '%', v_generic;
  end if;
  if not public.shop_is_public(p_shop) then
    raise exception 'empresa indisponivel no momento';
  end if;
  if p_lock then
    select promo_codes.* into v_promo from public.promo_codes
     where promo_codes.shop_id = p_shop and promo_codes.code = v_code for update;
  else
    select promo_codes.* into v_promo from public.promo_codes
     where promo_codes.shop_id = p_shop and promo_codes.code = v_code;
  end if;
  if v_promo.id is null then
    raise exception '%', v_generic;
  end if;
  if not v_promo.active then
    if v_customer then
      raise exception 'esse codigo esta desativado no momento';
    end if;
    raise exception '%', v_generic;
  end if;
  if v_promo.expires_at is not null and v_promo.expires_at <
       (now() at time zone coalesce((select shops.timezone from public.shops where shops.id = p_shop),
                                    'America/Sao_Paulo'))::date then
    if v_customer then
      raise exception 'esse codigo ja venceu';
    end if;
    raise exception '%', v_generic;
  end if;
  if v_promo.usage_limit is not null
     and (select count(*) from public.promo_uses where promo_uses.promo_id = v_promo.id)
         >= v_promo.usage_limit then
    if v_customer then
      raise exception 'esse codigo ja atingiu o limite de usos';
    end if;
    raise exception '%', v_generic;
  end if;
  if v_promo.one_per_customer or v_promo.first_purchase then
    if not v_customer then
      raise exception '%', v_generic;
    end if;
    if v_promo.one_per_customer and exists (
      select 1 from public.promo_uses
       where promo_uses.shop_id = p_shop and promo_uses.promo_id = v_promo.id
         and promo_uses.customer_user_id = auth.uid()) then
      raise exception 'voce ja usou este codigo';
    end if;
    if v_promo.first_purchase and (
      exists (select 1 from public.orders
               where orders.shop_id = p_shop and orders.customer_user_id = auth.uid())
      or exists (select 1 from public.appointments
                  where appointments.shop_id = p_shop and appointments.customer_user_id = auth.uid()
                    and appointments.status <> 'cancelado')) then
      raise exception 'esse codigo e so para a primeira compra nesta empresa';
    end if;
  end if;
  v_discount := case when v_promo.discount_type = 'percent'
    then round(greatest(p_base_cents, 0) * v_promo.discount_percent / 100)::int
    else v_promo.discount_amount_cents end;
  return query select v_promo.id, v_promo.code, v_promo.owner_name,
    least(greatest(p_base_cents, 0), greatest(v_discount, 0));
end;
$$;
revoke all on function public.validate_promo_code(uuid, text, int, boolean) from public;

-- Previa publica com freio: 20 falhas em 15 minutos por identificador e
-- 200 falhas em 15 minutos na empresa param de responder codigo (so a
-- mensagem de muitas tentativas, que nao revela se o codigo existe).
-- Retorna ok/error em vez de levantar excecao na recusa: excecao faria
-- rollback do registro da tentativa na mesma transacao. Sucesso limpa as
-- falhas daquele identificador. A tela nova trata ok=false; publicar o
-- frontend logo apos aplicar esta migration.
drop function if exists public.preview_promo_code(uuid, text, int);
create function public.preview_promo_code(
  p_shop uuid, p_code text, p_base_cents int
) returns table (code text, discount_cents int, ok boolean, error text)
language plpgsql security definer set search_path = public as $$
declare
  v_identifier text := public.promo_attempt_identifier(p_shop);
  v_row record;
  v_message text;
begin
  if not exists (select 1 from public.shops where id = p_shop) then
    return query select ''::text, 0, false,
      'empresa indisponivel no momento'::text;
    return;
  end if;
  delete from public.promo_attempts
   where shop_id = p_shop and created_at < now() - interval '1 day';
  if (select count(*) from public.promo_attempts
       where shop_id = p_shop and identifier_hash = v_identifier
         and created_at > now() - interval '15 minutes') >= 20
     or (select count(*) from public.promo_attempts
       where shop_id = p_shop
         and created_at > now() - interval '15 minutes') >= 200 then
    return query select ''::text, 0, false,
      'muitas tentativas de codigo em pouco tempo, espere alguns minutos e tente de novo'::text;
    return;
  end if;
  begin
    select v.code, v.discount_cents into v_row
      from public.validate_promo_code(p_shop, p_code, p_base_cents, false) v;
  exception when others then
    v_message := sqlerrm;
    insert into public.promo_attempts (shop_id, identifier_hash)
    values (p_shop, v_identifier);
    return query select ''::text, 0, false, v_message;
    return;
  end;
  delete from public.promo_attempts
   where shop_id = p_shop and identifier_hash = v_identifier;
  return query select v_row.code, v_row.discount_cents, true, ''::text;
end;
$$;
revoke all on function public.preview_promo_code(uuid, text, int) from public;
grant execute on function public.preview_promo_code(uuid, text, int)
  to anon, authenticated;

-- Agendamento somente pela funcao abaixo, e somente com conta de cliente
-- logada: anon ve a vitrine e os horarios, mas nao finaliza nada.
-- Nome/telefone vem do perfil do cliente (auth.uid()), nunca da tela.
create or replace function public.book_appointment(
  p_shop uuid, p_barber uuid, p_service uuid,
  p_date date, p_time time,
  p_products jsonb default '[]'::jsonb,
  p_promo_code text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_duration int;
  v_service_cents int;
  v_products_total int := 0;
  v_base int := 0;
  v_discount int := 0;
  v_promo_id uuid;
  v_promo_code text := '';
  v_promo_owner text := '';
  v_client uuid;
  v_appt uuid;
  v_name text;
  v_phone text;
  v_open time;
  v_close time;
  v_item jsonb;
  v_customer uuid;
  v_wanted int := 0;
  v_found int := 0;
  v_tz text := coalesce((select timezone from public.shops where id = p_shop),
                        'America/Sao_Paulo');
begin
  if auth.uid() is null or not public.is_customer() then
    raise exception 'entre ou crie sua conta de cliente para confirmar';
  end if;
  select name, phone into v_name, v_phone
    from public.customer_profiles where user_id = auth.uid();
  if v_name is null or length(trim(v_name)) < 2 then
    raise exception 'complete seu cadastro de cliente';
  end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 10 then
    raise exception 'telefone invalido';
  end if;
  -- Bloqueada/cancelada/teste vencido: agendamento barrado no banco,
  -- sem expor o motivo para o cliente.
  if not public.shop_is_public(p_shop) then
    raise exception 'agendamentos temporariamente indisponiveis nesta empresa';
  end if;
  -- Interruptores da vitrine: agendamento desligado barra agendamento
  -- novo; servicos/profissionais desligados nao entram no fluxo.
  if not public.shop_visibility(p_shop, 'booking') then
    raise exception 'o agendamento online esta desligado nesta empresa';
  end if;
  if not public.shop_visibility(p_shop, 'services')
     or not public.shop_visibility(p_shop, 'professionals') then
    raise exception 'agendamentos temporariamente indisponiveis nesta empresa';
  end if;

  select duration_min, case when price_from then null else price_cents end
    into v_duration, v_service_cents
    from public.services
   where id = p_service and shop_id = p_shop and active;
  if v_duration is null then raise exception 'servico nao encontrado'; end if;
  -- Preco fechado numerico entra na base; nulo (consultar valor ou
  -- "a partir de") nao inventa preco: base so dos produtos (M6).
  -- Quantidade invalida barra em portugues antes de qualquer cast
  -- (bateria 15/12/2026: qty "abc"/1.5 vazava erro tecnico em ingles).
  -- Ausente/nula vale 1; inteiro de 1 a 10 por item.
  if p_products is not null and jsonb_typeof(p_products) = 'array' then
    for v_item in select value from jsonb_array_elements(p_products) loop
      if coalesce(v_item->>'qty', '1') !~ '^(10|[1-9])$' then
        raise exception 'quantidade invalida: escolha de 1 a 10 por item';
      end if;
    end loop;
  end if;
  -- Total dos produtos opcionais validos, dos precos do cadastro.
  if p_products is not null and jsonb_typeof(p_products) = 'array' then
    select count(*) into v_wanted from jsonb_array_elements(p_products);
    select count(*) into v_found
      from jsonb_array_elements(p_products) as item
      join public.products pr
        on pr.id = coalesce(item->>'productId', item->>'product_id')::uuid
       and pr.shop_id = p_shop and pr.available;
    if v_found <> v_wanted then
      raise exception 'produto esgotado ou nao encontrado: confira o item';
    end if;
    select coalesce(sum(line_total), 0) into v_products_total from (
      select pr.price_cents * least(10, sum(
               least(10, greatest(1, coalesce((item->>'qty')::int, 1))))) as line_total
        from jsonb_array_elements(p_products) as item
        join public.products pr
          on pr.id = coalesce(item->>'productId', item->>'product_id')::uuid
         and pr.shop_id = p_shop and pr.available
         and public.shop_visibility(p_shop, 'catalog')
       group by pr.id, pr.price_cents,
         case when jsonb_array_length(pr.sizes) = 0 then ''
              when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                then item->>'size' else pr.sizes->>0 end
    ) lines;
  end if;
  v_base := coalesce(v_service_cents, 0) + v_products_total;
  -- Codigo promocional: validado e travado antes de gravar qualquer
  -- coisa. Invalido/expirado/esgotado barra o agendamento com a mensagem.
  if coalesce(trim(p_promo_code), '') <> '' then
    select promo_id, code, owner_name, discount_cents
      into v_promo_id, v_promo_code, v_promo_owner, v_discount
      from public.validate_promo_code(p_shop, p_promo_code, v_base, true);
    if v_base <= 0 then v_discount := 0; end if;
  end if;
  if not exists (select 1 from public.barbers
                  where id = p_barber and shop_id = p_shop and active) then
    raise exception 'barbeiro nao encontrado';
  end if;

  -- Horario de verdade, validado no banco (auditoria 15/12/2026: sem
  -- isto, cliente logado agendava de madrugada, no passado, em dia
  -- fechado ou em bloqueio, chamando a funcao direto). Mesma regra da
  -- vitrine: grade de 30 em 30 a partir da abertura, servico inteiro
  -- dentro do funcionamento, horizonte de 92 dias, fuso da empresa
  -- (America/Sao_Paulo ate existir fuso por empresa).
  if p_date is null or p_time is null
     or (p_date + p_time) <= (now() at time zone v_tz)
     or p_date > (now() at time zone v_tz)::date + 92 then
    raise exception 'horario indisponivel';
  end if;
  select open, close into v_open, v_close
    from public.hours
   where shop_id = p_shop
     and weekday = extract(dow from p_date)::int;
  if v_open is null or v_close is null
     or p_time < v_open
     or p_time + make_interval(mins => v_duration) > v_close
     or extract(epoch from (p_time - v_open))::int % 1800 <> 0 then
    raise exception 'horario indisponivel';
  end if;
  if exists (select 1 from public.blocks
              where shop_id = p_shop and date = p_date
                and (barber_id is null or barber_id = p_barber)
                and from_time < p_time + make_interval(mins => v_duration)
                and p_time < to_time) then
    raise exception 'horario indisponivel';
  end if;

  -- Cadastro do cliente naquela empresa, vinculado a conta dele.
  -- Reaproveita cadastro manual antigo sem conta, pelo telefone; cadastro
  -- ligado a outra conta nunca e tomado.
  select id into v_client from public.clients
   where shop_id = p_shop and customer_user_id = auth.uid();
  if v_client is null then
    update public.clients
       set customer_user_id = auth.uid(), name = trim(v_name)
     where shop_id = p_shop and customer_user_id is null
       and regexp_replace(phone, '\D', '', 'g')
           = regexp_replace(v_phone, '\D', '', 'g')
    returning id into v_client;
  end if;
  if v_client is null then
    insert into public.clients (shop_id, customer_user_id, name, phone)
    values (p_shop, auth.uid(), trim(v_name), v_phone)
    returning id into v_client;
  else
    update public.clients set name = trim(v_name), phone = v_phone
     where id = v_client;
  end if;

  -- Teto anti-abuso (auditoria A2): no maximo 10 agendamentos futuros
  -- ativos por conta de cliente nesta empresa.
  if (select count(*) from public.appointments
       where shop_id = p_shop and customer_user_id = auth.uid()
         and status = 'confirmado'
         and (date + time) > (now() at time zone v_tz)) >= 10 then
    raise exception 'voce ja tem muitos agendamentos futuros nesta empresa';
  end if;

  insert into public.appointments
    (shop_id, barber_id, service_id, client_id, customer_user_id,
     date, time, duration_min, promo_code, subtotal_cents, discount_cents,
     final_total_cents)
  values (p_shop, p_barber, p_service, v_client, auth.uid(),
          p_date, p_time, v_duration, v_promo_code, v_base, v_discount,
          case when v_service_cents is null then null
               else greatest(v_base - v_discount, 0) end)
  returning id into v_appt;

  -- Produtos opcionais: so produto disponivel DA MESMA empresa entra,
  -- preco vem do cadastro (nunca da tela), tamanho validado contra os
  -- tamanhos cadastrados, quantidade entre 1 e 10 por linha.
  if p_products is not null and jsonb_typeof(p_products) = 'array' then
    insert into public.appointment_products
      (appointment_id, shop_id, product_id, name, size, qty,
       price_cents, subtotal_cents)
    select v_appt, p_shop, pr.id, pr.name,
           case when jsonb_array_length(pr.sizes) = 0 then ''
                when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                  then item->>'size'
                else pr.sizes->>0 end,
           least(10, greatest(1, coalesce((item->>'qty')::int, 1))),
           pr.price_cents,
           pr.price_cents * least(10, greatest(1, coalesce((item->>'qty')::int, 1)))
      from jsonb_array_elements(p_products) as item
      join public.products pr
        on pr.id = coalesce(item->>'productId', item->>'product_id')::uuid
       and pr.shop_id = p_shop
       and pr.available
       and public.shop_visibility(p_shop, 'catalog')
    on conflict (appointment_id, product_id, size) do update
       set qty = least(10, public.appointment_products.qty + excluded.qty),
           subtotal_cents = public.appointment_products.price_cents
             * least(10, public.appointment_products.qty + excluded.qty);
  end if;

  -- Uso do codigo registrado so quando o desconto valeu sobre algo com
  -- preco (servico "Consultar valor" sem produtos nao consome o codigo).
  if v_promo_id is not null and v_base > 0 then
    insert into public.promo_uses
      (shop_id, promo_id, code, owner_name, kind, appointment_id,
       customer_user_id, customer_name, customer_phone, subtotal_cents,
       discount_cents, final_cents)
    values (p_shop, v_promo_id, v_promo_code, v_promo_owner, 'agendamento',
            v_appt, auth.uid(), trim(v_name), v_phone, v_base, v_discount,
            greatest(v_base - v_discount, 0));
  end if;
  return v_appt;
exception when exclusion_violation then
  raise exception 'horario indisponivel: ja existe agendamento nesse horario';
end;
$$;

revoke all on function public.book_appointment(uuid, uuid, uuid, date, time, jsonb, text) from public;
grant execute on function public.book_appointment(uuid, uuid, uuid, date, time, jsonb, text) to authenticated;

-- Pedido do catalogo somente por esta funcao, com freio anti-spam
-- (16/12/2026): anonimo se identifica, tetos de carrinho/telefone/
-- empresa e duplicado anonimo de 15 minutos; precos do cadastro.
create or replace function public.create_catalog_order(
  p_shop uuid, p_items jsonb,
  p_promo_code text default null,
  p_customer_name text default '',
  p_customer_phone text default '',
  p_idempotency_key text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_items jsonb;
  v_subtotal int := 0;
  v_discount int := 0;
  v_promo_id uuid;
  v_promo_code text := '';
  v_promo_owner text := '';
  v_order uuid;
  v_customer uuid := case when public.is_customer() then auth.uid() else null end;
  v_name text := left(trim(coalesce(p_customer_name, '')), 80);
  v_phone text := left(trim(coalesce(p_customer_phone, '')), 30);
  v_phone_digits text;
  v_fingerprint text;
  v_existing uuid;
  v_item jsonb;
  v_total_qty int := 0;
begin
  if v_customer is not null then
    select left(name, 80), left(phone, 30) into v_name, v_phone
      from public.customer_profiles where user_id = v_customer;
    v_name := coalesce(v_name, '');
    v_phone := coalesce(v_phone, '');
  end if;
  v_phone_digits := regexp_replace(coalesce(v_phone, ''), '\D', '', 'g');
  if v_customer is null
     and (char_length(trim(v_name)) < 2
          or v_phone_digits !~ '^[0-9]{10,13}$') then
    raise exception 'informe seu nome e um WhatsApp valido para finalizar o pedido';
  end if;
  if not public.shop_is_public(p_shop) then
    raise exception 'loja indisponivel no momento';
  end if;
  if not exists (select 1 from public.shops
                  where id = p_shop and mode = 'catalogo') then
    raise exception 'empresa nao e catalogo';
  end if;
  if not public.shop_visibility(p_shop, 'catalog') then
    raise exception 'o catalogo esta desligado nesta empresa';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'carrinho vazio';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'carrinho muito grande: finalize em pedidos menores';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'qty', '1') !~ '^(10|[1-9])$' then
      raise exception 'quantidade invalida: escolha de 1 a 10 por item';
    end if;
    if coalesce(v_item->>'productId', v_item->>'product_id', '')
         !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'carrinho vazio ou so com itens esgotados';
    end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object(
           'productId', product_id, 'name', name, 'size', size,
           'qty', qty, 'priceCents', price_cents,
           'subtotalCents', price_cents * qty) order by name), '[]'::jsonb),
         coalesce(sum(price_cents * qty), 0),
         coalesce(sum(qty), 0)
    into v_items, v_subtotal, v_total_qty
    from (
      select pr.id as product_id, pr.name, pr.price_cents,
             case when jsonb_array_length(pr.sizes) = 0 then ''
                  when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                    then item->>'size' else pr.sizes->>0 end as size,
             least(10, sum(least(10,
               greatest(1, coalesce((item->>'qty')::int, 1))))) as qty
        from jsonb_array_elements(p_items) as item
        join public.products pr
          on pr.id = coalesce(item->>'productId', item->>'product_id')::uuid
         and pr.shop_id = p_shop and pr.available
       group by pr.id, pr.name, pr.price_cents,
         case when jsonb_array_length(pr.sizes) = 0 then ''
              when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                then item->>'size' else pr.sizes->>0 end
    ) lines;
  if v_subtotal <= 0 or jsonb_array_length(v_items) = 0 then
    raise exception 'carrinho vazio ou so com itens esgotados';
  end if;
  if jsonb_array_length(v_items) > 30 or v_total_qty > 100 then
    raise exception 'carrinho muito grande: finalize em pedidos menores';
  end if;
  v_fingerprint := md5(v_items::text || '|' || v_subtotal || '|'
    || upper(coalesce(trim(p_promo_code), '')) || '|'
    || coalesce(v_customer::text, v_phone_digits));
  perform pg_advisory_xact_lock(hashtext(p_shop::text || v_fingerprint));
  perform pg_advisory_xact_lock(hashtext(
    p_shop::text || '|' || coalesce(v_customer::text, v_phone_digits)));
  select id into v_existing from public.orders
   where shop_id = p_shop
     and ((p_idempotency_key is not null and idempotency_key = p_idempotency_key)
       or (order_fingerprint = v_fingerprint
           and created_at > now() - case when v_customer is null
             then interval '15 minutes' else interval '5 minutes' end))
   order by created_at desc limit 1;
  if v_existing is not null then return v_existing; end if;
  if v_customer is null then
    if (select count(*) from public.orders
         where shop_id = p_shop and customer_user_id is null
           and created_at > now() - interval '1 hour'
           and regexp_replace(customer_phone, '\D', '', 'g') = v_phone_digits) >= 3
       or (select count(*) from public.orders
         where shop_id = p_shop and customer_user_id is null
           and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'muitos pedidos em pouco tempo, tente de novo mais tarde';
    end if;
  elsif (select count(*) from public.orders
       where shop_id = p_shop and created_at > now() - interval '1 hour'
         and customer_user_id = v_customer) >= 10 then
    raise exception 'muitos pedidos em pouco tempo, tente de novo mais tarde';
  end if;
  if coalesce(trim(p_promo_code), '') <> '' then
    select promo_id, code, owner_name, discount_cents
      into v_promo_id, v_promo_code, v_promo_owner, v_discount
      from public.validate_promo_code(p_shop, p_promo_code, v_subtotal, true);
  end if;
  insert into public.orders
    (shop_id, customer_user_id, customer_name, customer_phone, items,
     subtotal_cents, discount_cents, total_cents, promo_code,
     idempotency_key, order_fingerprint)
  values (p_shop, v_customer, v_name, v_phone,
          v_items, v_subtotal, v_discount,
          greatest(v_subtotal - v_discount, 0), v_promo_code,
          nullif(trim(coalesce(p_idempotency_key, '')), ''), v_fingerprint)
  returning id into v_order;
  if v_promo_id is not null then
    insert into public.promo_uses
      (shop_id, promo_id, code, owner_name, kind, order_id,
       customer_user_id, customer_name, customer_phone, subtotal_cents,
       discount_cents, final_cents)
    values (p_shop, v_promo_id, v_promo_code, v_promo_owner, 'pedido',
            v_order, v_customer, v_name, v_phone,
            v_subtotal, v_discount, greatest(v_subtotal - v_discount, 0));
  end if;
  return v_order;
end;
$$;
revoke all on function public.create_catalog_order(uuid, jsonb, text, text, text, text) from public;
grant execute on function public.create_catalog_order(uuid, jsonb, text, text, text, text)
  to anon, authenticated;

-- Cliente cancela so o proprio agendamento ("Meus agendamentos").
create or replace function public.cancel_my_appointment(p_appointment uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_customer() then
    raise exception 'nao autorizado';
  end if;
  update public.appointments
     set status = 'cancelado'
   where id = p_appointment
     and customer_user_id = auth.uid()
     and status = 'confirmado';
  if not found then raise exception 'agendamento nao encontrado'; end if;
end;
$$;

revoke all on function public.cancel_my_appointment(uuid) from public;
grant execute on function public.cancel_my_appointment(uuid) to authenticated;

-- Cadastro: o signup publico existe SO para cliente final e o gatilho
-- acima forca papel 'customer' (metadado nenhum promove ninguem).
-- Contas de empresa e master sao criadas/promovidas pela Kora Master ao
-- fechar a assinatura, via Auth Admin (e-mail unico do dono no Auth,
-- slug unico do link em shops); a entrada index.html e so da empresa e
-- nao tem cadastro publico de empresa em lugar nenhum.
-- A chave service_role nunca vai para o site; o site usa so a chave anon.

-- ---------- Travas de coluna e maquina de estados (A4, M7, M8) ----------
-- Dono so muda status do pedido; itens/totais/cliente sao do momento da
-- compra. Transicao so para frente, uma etapa por vez; shipped_at e
-- status_updated_at sao do banco, nao da tela.
create or replace function public.guard_order_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_steps text[] := array['recebido','preparando','enviado','entregue'];
begin
  if auth.uid() is not null and not public.is_master() and (
       new.shop_id is distinct from old.shop_id
    or new.customer_user_id is distinct from old.customer_user_id
    or new.customer_name is distinct from old.customer_name
    or new.customer_phone is distinct from old.customer_phone
    or new.items is distinct from old.items
    or new.subtotal_cents is distinct from old.subtotal_cents
    or new.discount_cents is distinct from old.discount_cents
    or new.total_cents is distinct from old.total_cents
    or new.promo_code is distinct from old.promo_code
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'pedido so muda de status';
  end if;
  if new.status is distinct from old.status then
    if array_position(v_steps, new.status) <> array_position(v_steps, old.status) + 1 then
      raise exception 'status do pedido so avanca uma etapa por vez';
    end if;
    new.status_updated_at := now();
    if new.status = 'enviado' and new.shipped_at is null then
      new.shipped_at := now();
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_order_update
  before update on public.orders
  for each row execute function public.guard_order_update();

-- Dono/cliente so mudam o status do agendamento, e so a partir de
-- confirmado (concluido/cancelado sao finais).
create or replace function public.guard_appointment_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master() and (
       new.shop_id is distinct from old.shop_id
    or new.barber_id is distinct from old.barber_id
    or new.service_id is distinct from old.service_id
    or new.client_id is distinct from old.client_id
    or new.customer_user_id is distinct from old.customer_user_id
    or new.date is distinct from old.date
    or new.time is distinct from old.time
    or new.duration_min is distinct from old.duration_min
    or new.promo_code is distinct from old.promo_code
    or new.subtotal_cents is distinct from old.subtotal_cents
    or new.discount_cents is distinct from old.discount_cents
    or new.final_total_cents is distinct from old.final_total_cents
  ) then
    raise exception 'agendamento so muda de status';
  end if;
  if new.status is distinct from old.status and old.status <> 'confirmado' then
    raise exception 'agendamento encerrado nao muda de status';
  end if;
  return new;
end;
$$;
create trigger guard_appointment_update
  before update on public.appointments
  for each row execute function public.guard_appointment_update();

-- Dono nao vincula cadastro a conta de cliente arbitraria (A4/M4): o
-- vinculo nasce so no fluxo do proprio cliente (book_appointment).
create or replace function public.guard_client_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master()
     and new.customer_user_id is distinct from old.customer_user_id then
    raise exception 'vinculo com conta de cliente nao e editavel pelo painel';
  end if;
  return new;
end;
$$;
create trigger guard_client_link
  before update on public.clients
  for each row execute function public.guard_client_link();
create or replace function public.guard_client_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master()
     and new.customer_user_id is not null then
    raise exception 'cadastro manual nasce sem conta vinculada';
  end if;
  return new;
end;
$$;
create trigger guard_client_insert
  before insert on public.clients
  for each row execute function public.guard_client_insert();

-- Apagar com historico nao deixa orfao (M8): desative em vez de apagar.
-- Profissional/servico ja sao barrados pelas FKs de appointments.
create or replace function public.guard_product_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.appointment_products where product_id = old.id)
     or exists (select 1 from public.orders
                 where shop_id = old.shop_id
                   and items @> jsonb_build_array(
                     jsonb_build_object('productId', old.id::text))) then
    raise exception 'produto com historico nao pode ser apagado: desative';
  end if;
  return old;
end;
$$;
create trigger guard_product_delete
  before delete on public.products
  for each row execute function public.guard_product_delete();

-- Midia em JSON (fotos/banners) tambem so do armazenamento da Kora (M3).
create or replace function public.guard_media_json() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_url text;
begin
  if tg_table_name = 'shops' then
    for v_url in select coalesce(elem->>'image', '')
                   from jsonb_array_elements(new.banners) elem loop
      if not public.is_allowed_media_url(v_url) then
        raise exception 'banner fora do armazenamento da Kora';
      end if;
    end loop;
  else
    for v_url in select elem #>> '{}'
                   from jsonb_array_elements(new.photos) elem loop
      if not public.is_allowed_media_url(v_url) then
        raise exception 'foto fora do armazenamento da Kora';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
create trigger guard_media_json_shops
  before insert or update on public.shops
  for each row execute function public.guard_media_json();
create trigger guard_media_json_products
  before insert or update on public.products
  for each row execute function public.guard_media_json();
create trigger guard_media_json_services
  before insert or update on public.services
  for each row execute function public.guard_media_json();

-- ---------- Disponibilidade publica (auditoria A3a) ----------
-- Anon nao le appointments/blocks (correto); esta RPC devolve SO os
-- horarios livres do dia, mesma regra da vitrine e de book_appointment:
-- grade de 30 min a partir da abertura, servico inteiro no funcionamento,
-- sem passado, horizonte de 92 dias, bloqueios e agendamentos ocupados.
create or replace function public.public_availability(
  p_shop uuid, p_barber uuid, p_service uuid, p_date date
) returns table (slot time)
language plpgsql stable security definer set search_path = public as $$
declare
  v_duration int;
  v_open time;
  v_close time;
  v_tz text;
  v_now timestamp;
begin
  if not public.shop_is_public(p_shop)
     or not public.shop_visibility(p_shop, 'booking')
     or not public.shop_visibility(p_shop, 'services')
     or not public.shop_visibility(p_shop, 'professionals') then
    return;
  end if;
  select duration_min into v_duration from public.services
   where id = p_service and shop_id = p_shop and active;
  if v_duration is null then return; end if;
  if not exists (select 1 from public.barbers
                  where id = p_barber and shop_id = p_shop and active) then
    return;
  end if;
  select timezone into v_tz from public.shops where id = p_shop;
  v_now := now() at time zone coalesce(v_tz, 'America/Sao_Paulo');
  if p_date is null or p_date < v_now::date or p_date > v_now::date + 92 then
    return;
  end if;
  select open, close into v_open, v_close from public.hours
   where shop_id = p_shop and weekday = extract(dow from p_date)::int;
  if v_open is null or v_close is null then return; end if;
  return query
    select g.slot_ts::time as slot
      from generate_series(
             (p_date + v_open)::timestamp,
             (p_date + v_close)::timestamp - make_interval(mins => v_duration),
             interval '30 minutes') as g(slot_ts)
     where g.slot_ts > v_now
       and not exists (
         select 1 from public.appointments a
          where a.shop_id = p_shop and a.barber_id = p_barber
            and a.date = p_date and a.status = 'confirmado'
            and (p_date + a.time) < g.slot_ts + make_interval(mins => v_duration)
            and g.slot_ts < (p_date + a.time) + make_interval(mins => a.duration_min))
       and not exists (
         select 1 from public.blocks b
          where b.shop_id = p_shop and b.date = p_date
            and (b.barber_id is null or b.barber_id = p_barber)
            and (p_date + b.from_time) < g.slot_ts + make_interval(mins => v_duration)
            and g.slot_ts < (p_date + b.to_time))
     order by g.slot_ts;
end;
$$;
revoke all on function public.public_availability(uuid, uuid, uuid, date) from public;
grant execute on function public.public_availability(uuid, uuid, uuid, date)
  to anon, authenticated;

-- ---------- Indices (auditoria B8) ----------
create index shops_owner_idx on public.shops (owner_id);
create index barbers_shop_idx on public.barbers (shop_id, active);
create index services_shop_idx on public.services (shop_id, active);
create index products_shop_idx on public.products (shop_id, available);
create index blocks_shop_date_idx on public.blocks (shop_id, date);
create index clients_shop_idx on public.clients (shop_id);
create index appointments_shop_date_idx on public.appointments (shop_id, date, status);
create index appointments_barber_date_idx on public.appointments (barber_id, date, status);
create index appointments_customer_idx on public.appointments (customer_user_id, date);
create index appointment_products_appt_idx on public.appointment_products (appointment_id);
create index club_plans_shop_idx on public.club_plans (shop_id, active);
create index subscriptions_shop_idx on public.subscriptions (shop_id, status);
create index promo_codes_shop_idx on public.promo_codes (shop_id, active);
create index orders_shop_idx on public.orders (shop_id, created_at desc);
create index audit_log_shop_idx on public.audit_log (shop_id, created_at desc);

-- ---------- Midia no Storage (auditoria A3b) ----------
-- Bucket publico de leitura (vitrine), escrita so do dono da empresa no
-- caminho <shop_id>/... e do master. Limite de 12 MB por arquivo e so
-- imagem/video comuns. A tela sobe a foto ja reduzida no aparelho.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kora-media', 'kora-media', true, 12582912,
        array['image/jpeg','image/png','image/webp','image/avif',
              'video/mp4','video/webm','video/quicktime'])
on conflict (id) do update
  set public = true, file_size_limit = 12582912,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.media_shop_id(p_name text) returns uuid
language sql immutable as $$
  select case when split_part(p_name, '/', 1)
    ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then split_part(p_name, '/', 1)::uuid end;
$$;

-- Sem SELECT publico: URL conhecida abre (bucket publico), mas a API
-- nao lista bucket/pastas para anonimo ou cliente. Dono le a propria
-- pasta; master le tudo.
create policy kora_media_owner_read on storage.objects
  for select to authenticated
  using (bucket_id = 'kora-media'
    and (public.is_master()
         or public.media_shop_id(name) = public.my_shop_id()));
create policy kora_media_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'kora-media'
    and (public.is_master()
         or public.media_shop_id(name) = public.my_shop_id()));
create policy kora_media_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'kora-media'
    and (public.is_master()
         or public.media_shop_id(name) = public.my_shop_id()))
  with check (bucket_id = 'kora-media'
    and (public.is_master()
         or public.media_shop_id(name) = public.my_shop_id()));
create policy kora_media_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'kora-media'
    and (public.is_master()
         or public.media_shop_id(name) = public.my_shop_id()));

-- ---------- Seed do Master e criacao de empresa (auditoria A3c) ----------
-- NENHUMA senha neste arquivo. Fluxo: Lucas cria a conta Master no
-- Authentication do Supabase (senha forte dele + 2FA), depois roda no
-- SQL Editor:  select public.kora_promote_user('email-do-master', 'master');
-- A funcao so executa no SQL Editor / service_role: anon e authenticated
-- nao tem execute, entao ninguem se promove pela API.
create or replace function public.kora_promote_user(p_email text, p_role text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if p_role not in ('master', 'owner', 'customer') then
    raise exception 'papel invalido';
  end if;
  select id into v_user from auth.users
   where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'usuario nao encontrado no Auth: crie a conta primeiro';
  end if;
  insert into public.profiles (user_id, role) values (v_user, p_role)
  on conflict (user_id) do update set role = excluded.role;
  return v_user;
end;
$$;
revoke all on function public.kora_promote_user(text, text)
  from public, anon, authenticated;
grant execute on function public.kora_promote_user(text, text) to service_role;

-- Criacao de empresa pelo Master/SQL Editor: dono precisa existir no
-- Auth antes (e-mail real, senha definida pelo dono). Nasce com a semana
-- segunda a sabado fechada (dono configura) e domingo fechado.
create or replace function public.kora_create_shop(
  p_name text, p_slug text, p_mode text, p_owner_email text,
  p_status text default 'ativa', p_plan text default 'Mensal',
  p_monthly_cents int default 12490,
  p_whatsapp text default '', p_segment text default '',
  p_city text default '', p_brand_color text default '#6D28D9',
  p_instagram text default '', p_description text default ''
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_shop uuid;
begin
  if auth.uid() is not null and not public.is_master() then
    raise exception 'so a Kora Master cria empresa';
  end if;
  select id into v_owner from auth.users
   where lower(email) = lower(trim(p_owner_email));
  if v_owner is null then
    raise exception 'dono nao encontrado no Auth: crie a conta dele primeiro';
  end if;
  insert into public.shops
    (name, slug, mode, owner_id, subscription_status, subscription_plan,
     subscription_monthly_cents, whatsapp, segment, city, brand_color,
     instagram, description)
  values (p_name, p_slug, p_mode, v_owner, p_status, p_plan,
          case when p_status = 'permanente' then 0 else p_monthly_cents end,
          p_whatsapp, p_segment, p_city, p_brand_color,
          p_instagram, p_description)
  returning id into v_shop;
  insert into public.profiles (user_id, role) values (v_owner, 'owner')
  on conflict (user_id) do update set role = 'owner'
    where public.profiles.role = 'customer';
  insert into public.hours (shop_id, weekday, open, close)
  select v_shop, d, null, null from generate_series(0, 6) d;
  return v_shop;
end;
$$;
revoke all on function public.kora_create_shop(text,text,text,text,text,text,int,text,text,text,text,text,text)
  from public, anon;
grant execute on function public.kora_create_shop(text,text,text,text,text,text,int,text,text,text,text,text,text)
  to authenticated, service_role;

-- Clientes com conta no painel da empresa (16/12/2026, pedido do Lucas):
-- nome, e-mail e telefone de quem ja agendou ou pediu NAQUELA empresa.
-- O e-mail mora em auth.users e so sai por esta funcao, para o dono da
-- loja (com duas etapas satisfeitas, via my_shop_id/mfa_satisfied) ou
-- para o master. Cliente de outra empresa nunca aparece: a lista nasce
-- de appointments/orders/clients filtrados por p_shop.
-- Conta criada mas sem agendamento/pedido ainda NAO entra: a empresa
-- so ve quem ja interagiu com ela.
create or replace function public.shop_account_customers(p_shop uuid)
returns table (
  customer_user_id uuid,
  name text,
  email text,
  phone text,
  cpf_masked text,
  last_interaction_at timestamptz,
  interactions int
)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then
    raise exception 'sem permissao';
  end if;
  return query
  with interacoes as (
    select a.customer_user_id as uid,
           coalesce(a.created_at, (a.date + a.time)::timestamptz) as at
      from public.appointments a
     where a.shop_id = p_shop and a.customer_user_id is not null
    union all
    select o.customer_user_id, o.created_at
      from public.orders o
     where o.shop_id = p_shop and o.customer_user_id is not null
    union all
    select c.customer_user_id, null::timestamptz
      from public.clients c
     where c.shop_id = p_shop and c.customer_user_id is not null
  ),
  resumo as (
    select uid, max(at) as ultima, count(*)::int as total
      from interacoes group by uid
  )
  select
    r.uid,
    coalesce(nullif(trim(cp.name), ''), nullif(trim(cl.name), ''), 'Cliente'),
    coalesce(u.email, ''),
    coalesce(nullif(trim(cp.phone), ''), nullif(trim(cl.phone), ''), ''),
    public.mask_cpf(cp.cpf),
    r.ultima,
    r.total
  from resumo r
  join auth.users u on u.id = r.uid
  left join public.customer_profiles cp on cp.user_id = r.uid
  left join public.clients cl
    on cl.shop_id = p_shop and cl.customer_user_id = r.uid
  order by r.ultima desc nulls last, 2;
end;
$$;
revoke all on function public.shop_account_customers(uuid) from public, anon;
grant execute on function public.shop_account_customers(uuid) to authenticated;

-- Revelar CPF completo: dono da loja ou master, sessao forte AAL2
-- (duas etapas confirmadas; sem autenticador ativado nao revela),
-- cliente precisa ter interagido com ESTA loja, limite de 10 por
-- hora por conta e auditoria sem gravar o CPF no log.
create or replace function public.reveal_customer_cpf(p_shop uuid, p_customer uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_cpf text;
begin
  if auth.uid() is null
     or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     or not public.mfa_satisfied() then
    raise exception 'ative e confirme as duas etapas para ver o CPF completo';
  end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then
    raise exception 'sem permissao';
  end if;
  if not exists (
    select 1 from public.appointments a
     where a.shop_id = p_shop and a.customer_user_id = p_customer
    union all
    select 1 from public.orders o
     where o.shop_id = p_shop and o.customer_user_id = p_customer
    union all
    select 1 from public.clients c
     where c.shop_id = p_shop and c.customer_user_id = p_customer
  ) then
    raise exception 'cliente nao encontrado nesta empresa';
  end if;
  select cp.cpf into v_cpf
    from public.customer_profiles cp where cp.user_id = p_customer;
  if v_cpf is null then
    raise exception 'cliente nao informou CPF';
  end if;
  if (select count(*) from public.audit_log a
       where a.action = 'reveal_customer_cpf'
         and a.actor_id = auth.uid()
         and a.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'limite de consultas de CPF atingido, tente mais tarde';
  end if;
  insert into public.audit_log (actor_id, action, shop_id, details)
  values (auth.uid(), 'reveal_customer_cpf', p_shop,
          'cliente ' || p_customer::text
          || ' · finalidade: confirmar identidade na retirada');
  return substr(v_cpf, 1, 3) || '.' || substr(v_cpf, 4, 3) || '.'
      || substr(v_cpf, 7, 3) || '-' || substr(v_cpf, 10, 2);
end;
$$;
revoke all on function public.reveal_customer_cpf(uuid, uuid) from public, anon;
grant execute on function public.reveal_customer_cpf(uuid, uuid) to authenticated;


-- Preco fonte unica: ver migration 20261216153000.
-- Preco como fonte unica (16/12/2026): price_cents manda, price_label
-- e derivado por trigger. null/zero = Consultar valor. price_from =
-- "a partir de" (piso exibido, nao fecha total/promo). Produto ja era
-- so price_cents; aqui ganha teto igual ao nucleo. Backfill preserva
-- Marcos (consultar), TX (a partir de 349) e precos fechados existentes.
alter table public.services add column if not exists price_from boolean not null default false;
alter table public.club_plans add column if not exists price_cents int;
alter table public.club_plans add column if not exists price_from boolean not null default false;

create or replace function public.price_label_from_cents(p_cents int, p_from boolean)
returns text language sql immutable as $$
  select case when p_cents is null or p_cents <= 0 then 'Consultar valor'
    else (case when coalesce(p_from,false) then 'A partir de ' else '' end) ||
      'R$ ' || replace(to_char(p_cents / 100, 'FM999,999,999'), ',', '.') ||
      ',' || lpad((p_cents % 100)::text, 2, '0') end;
$$;
create or replace function public.parse_price_label_cents(p_label text)
returns int language plpgsql immutable as $$
declare m text[];
begin
  m := regexp_match(trim(coalesce(p_label,'')), '^(?:a\s+partir\s+de\s+)?R\$\s*([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+)(?:,([0-9]{2}))?', 'i');
  if m is null then return null; end if;
  return replace(m[1],'.','')::int * 100 + coalesce(m[2],'00')::int;
exception when others then return null;
end;
$$;

-- Backfill servicos: rotulo "a partir" marca price_from; preco fechado
-- so no rotulo entra no numerico; consultar continua null.
update public.services set
  price_from = price_label ~* '^a\s+partir\s+de\s+R\$',
  price_cents = coalesce(nullif(price_cents,0), public.parse_price_label_cents(price_label));
update public.club_plans set
  price_from = price_label ~* '^a\s+partir\s+de\s+R\$',
  price_cents = coalesce(nullif(price_cents,0), public.parse_price_label_cents(price_label));
update public.services set price_cents = null, price_from = false
 where price_cents is not null and (price_cents <= 0 or price_cents > 100000000);
update public.club_plans set price_cents = null, price_from = false
 where price_cents is not null and (price_cents <= 0 or price_cents > 100000000);

create or replace function public.sync_price_label()
returns trigger language plpgsql as $$
begin
  if new.price_cents is not null and new.price_cents <= 0 then
    new.price_cents := null;
  end if;
  if new.price_cents is null then new.price_from := false; end if;
  new.price_label := public.price_label_from_cents(new.price_cents, new.price_from);
  return new;
end;
$$;
drop trigger if exists services_price_label_sync on public.services;
create trigger services_price_label_sync before insert or update on public.services
  for each row execute function public.sync_price_label();
drop trigger if exists club_plans_price_label_sync on public.club_plans;
create trigger club_plans_price_label_sync before insert or update on public.club_plans
  for each row execute function public.sync_price_label();
-- Forca derivacao nas linhas existentes (dispara trigger).
update public.services set price_cents = price_cents;
update public.club_plans set price_cents = price_cents;

alter table public.services drop constraint if exists services_price_cents_range;
alter table public.services add constraint services_price_cents_range
  check (price_cents is null or price_cents between 1 and 100000000);
alter table public.services drop constraint if exists services_price_from_needs_cents;
alter table public.services add constraint services_price_from_needs_cents
  check (not price_from or price_cents is not null);
alter table public.services drop constraint if exists services_price_label_derived;
alter table public.services add constraint services_price_label_derived
  check (price_label = public.price_label_from_cents(price_cents, price_from));
alter table public.club_plans drop constraint if exists club_plans_price_cents_range;
alter table public.club_plans add constraint club_plans_price_cents_range
  check (price_cents is null or price_cents between 1 and 100000000);
alter table public.club_plans drop constraint if exists club_plans_price_from_needs_cents;
alter table public.club_plans add constraint club_plans_price_from_needs_cents
  check (not price_from or price_cents is not null);
alter table public.club_plans drop constraint if exists club_plans_price_label_derived;
alter table public.club_plans add constraint club_plans_price_label_derived
  check (price_label = public.price_label_from_cents(price_cents, price_from));
alter table public.products drop constraint if exists products_price_cents_range;
alter table public.products add constraint products_price_cents_range
  check (price_cents between 0 and 100000000);


-- Sincronizacao e paginacao: ver migration 20261216160000.
-- Sincronizacao e paginacao (16/12/2026).
-- 1) updated_at controlado pelo banco em tudo que o painel edita:
--    update/delete da tela carregam a versao lida; outra tela que
--    salvou antes gera conflito, nunca sobrescrita silenciosa.
-- 2) Indices para paginas estaveis e busca no servidor.
-- 3) Clientes com conta paginados/buscaveis e contagens agregadas,
--    sempre dono da loja ou master com duas etapas satisfeitas.
-- Idempotente: pode rodar de novo sem duplicar coluna/trigger/indice.

create extension if not exists pg_trgm;

alter table public.shops add column if not exists updated_at timestamptz;
alter table public.barbers add column if not exists updated_at timestamptz;
alter table public.services add column if not exists updated_at timestamptz;
alter table public.products add column if not exists updated_at timestamptz;
alter table public.hours add column if not exists updated_at timestamptz;
alter table public.blocks add column if not exists updated_at timestamptz;
alter table public.clients add column if not exists updated_at timestamptz;
alter table public.appointments add column if not exists updated_at timestamptz;
alter table public.club_plans add column if not exists updated_at timestamptz;
alter table public.subscriptions add column if not exists updated_at timestamptz;
alter table public.orders add column if not exists updated_at timestamptz;

update public.shops set updated_at = coalesce(updated_at, created_at, now())
 where updated_at is null;
update public.barbers set updated_at = coalesce(updated_at, now())
 where updated_at is null;
update public.services set updated_at = coalesce(updated_at, now())
 where updated_at is null;
update public.products set updated_at = coalesce(updated_at, created_at, now())
 where updated_at is null;
update public.hours set updated_at = coalesce(updated_at, now())
 where updated_at is null;
update public.blocks set updated_at = coalesce(updated_at, now())
 where updated_at is null;
update public.clients set updated_at = coalesce(updated_at, now())
 where updated_at is null;
update public.appointments set updated_at = coalesce(updated_at, created_at, now())
 where updated_at is null;
update public.club_plans set updated_at = coalesce(updated_at, now())
 where updated_at is null;
update public.subscriptions set updated_at = coalesce(updated_at, created_at, now())
 where updated_at is null;
update public.orders set updated_at = coalesce(updated_at, created_at, now())
 where updated_at is null;
update public.promo_codes set updated_at = coalesce(updated_at, created_at, now())
 where updated_at is null;

alter table public.shops alter column updated_at set default now();
alter table public.barbers alter column updated_at set default now();
alter table public.services alter column updated_at set default now();
alter table public.products alter column updated_at set default now();
alter table public.hours alter column updated_at set default now();
alter table public.blocks alter column updated_at set default now();
alter table public.clients alter column updated_at set default now();
alter table public.appointments alter column updated_at set default now();
alter table public.club_plans alter column updated_at set default now();
alter table public.subscriptions alter column updated_at set default now();
alter table public.orders alter column updated_at set default now();

alter table public.shops alter column updated_at set not null;
alter table public.barbers alter column updated_at set not null;
alter table public.services alter column updated_at set not null;
alter table public.products alter column updated_at set not null;
alter table public.hours alter column updated_at set not null;
alter table public.blocks alter column updated_at set not null;
alter table public.clients alter column updated_at set not null;
alter table public.appointments alter column updated_at set not null;
alter table public.club_plans alter column updated_at set not null;
alter table public.subscriptions alter column updated_at set not null;
alter table public.orders alter column updated_at set not null;
alter table public.promo_codes alter column updated_at set not null;

-- A versao e do banco, nao da tela: insert nasce agora e update avanca
-- de forma monotonica, mesmo com relogio igual ao da versao anterior.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.updated_at := clock_timestamp();
  else
    new.updated_at := greatest(
      clock_timestamp(), old.updated_at + interval '1 millisecond');
  end if;
  return new;
end;
$$;

drop trigger if exists shops_touch_updated_at on public.shops;
create trigger shops_touch_updated_at
  before insert or update on public.shops
  for each row execute function public.touch_updated_at();
drop trigger if exists barbers_touch_updated_at on public.barbers;
create trigger barbers_touch_updated_at
  before insert or update on public.barbers
  for each row execute function public.touch_updated_at();
drop trigger if exists services_touch_updated_at on public.services;
create trigger services_touch_updated_at
  before insert or update on public.services
  for each row execute function public.touch_updated_at();
drop trigger if exists products_touch_updated_at on public.products;
create trigger products_touch_updated_at
  before insert or update on public.products
  for each row execute function public.touch_updated_at();
drop trigger if exists hours_touch_updated_at on public.hours;
create trigger hours_touch_updated_at
  before insert or update on public.hours
  for each row execute function public.touch_updated_at();
drop trigger if exists blocks_touch_updated_at on public.blocks;
create trigger blocks_touch_updated_at
  before insert or update on public.blocks
  for each row execute function public.touch_updated_at();
drop trigger if exists clients_touch_updated_at on public.clients;
create trigger clients_touch_updated_at
  before insert or update on public.clients
  for each row execute function public.touch_updated_at();
drop trigger if exists appointments_touch_updated_at on public.appointments;
create trigger appointments_touch_updated_at
  before insert or update on public.appointments
  for each row execute function public.touch_updated_at();
drop trigger if exists club_plans_touch_updated_at on public.club_plans;
create trigger club_plans_touch_updated_at
  before insert or update on public.club_plans
  for each row execute function public.touch_updated_at();
drop trigger if exists subscriptions_touch_updated_at on public.subscriptions;
create trigger subscriptions_touch_updated_at
  before insert or update on public.subscriptions
  for each row execute function public.touch_updated_at();
drop trigger if exists orders_touch_updated_at on public.orders;
create trigger orders_touch_updated_at
  before insert or update on public.orders
  for each row execute function public.touch_updated_at();
drop trigger if exists promo_codes_touch_updated_at on public.promo_codes;
create trigger promo_codes_touch_updated_at
  before insert or update on public.promo_codes
  for each row execute function public.touch_updated_at();

-- Paginas estaveis: empresa + ordenacao da tela + id no desempate.
create index if not exists shops_created_page_idx
  on public.shops (created_at asc, id asc);
create index if not exists barbers_shop_name_page_idx
  on public.barbers (shop_id, name asc, id asc);
create index if not exists services_shop_name_page_idx
  on public.services (shop_id, name asc, id asc);
create index if not exists products_shop_page_idx
  on public.products (shop_id, featured desc, available desc,
    created_at desc, id desc);
create index if not exists blocks_shop_page_idx
  on public.blocks (shop_id, date desc, from_time desc, id desc);
create index if not exists clients_shop_name_page_idx
  on public.clients (shop_id, name asc, id asc);
create index if not exists clients_shop_phone_page_idx
  on public.clients (shop_id, phone, id);
create index if not exists appointments_shop_page_idx
  on public.appointments (shop_id, date desc, time desc, id desc);
create index if not exists appointments_customer_page_idx
  on public.appointments (shop_id, customer_user_id, date desc, time desc, id desc);
create index if not exists club_plans_shop_name_page_idx
  on public.club_plans (shop_id, name asc, id asc);
create index if not exists subscriptions_shop_page_idx
  on public.subscriptions (shop_id, created_at desc, id desc);
create index if not exists promo_codes_shop_page_idx
  on public.promo_codes (shop_id, created_at desc, id desc);
create index if not exists promo_uses_shop_page_idx
  on public.promo_uses (shop_id, created_at desc, id desc);
create index if not exists orders_shop_page_idx
  on public.orders (shop_id, created_at desc, id desc);
create index if not exists orders_customer_page_idx
  on public.orders (shop_id, customer_user_id, created_at desc, id desc);
create index if not exists audit_log_page_idx
  on public.audit_log (created_at desc, id desc);
create index if not exists audit_log_shop_page_idx
  on public.audit_log (shop_id, created_at desc, id desc);

-- Busca textual no servidor sem varrer a empresa inteira.
create index if not exists products_name_trgm_idx
  on public.products using gin (name gin_trgm_ops);
create index if not exists products_category_trgm_idx
  on public.products using gin (category gin_trgm_ops);
create index if not exists clients_name_trgm_idx
  on public.clients using gin (name gin_trgm_ops);
create index if not exists orders_customer_name_trgm_idx
  on public.orders using gin (customer_name gin_trgm_ops);
create index if not exists audit_log_action_trgm_idx
  on public.audit_log using gin (action gin_trgm_ops);

-- Clientes com conta: mesma trava de antes (dono/master + MFA), agora
-- com limite/deslocamento fechados e busca literal por nome/e-mail/
-- telefone. CPF continua somente mascarado nesta lista.
drop function if exists public.shop_account_customers(uuid);
drop function if exists public.shop_account_customers(uuid, int, int, text);
create function public.shop_account_customers(
  p_shop uuid,
  p_limit int default 60,
  p_offset int default 0,
  p_search text default ''
)
returns table (
  customer_user_id uuid,
  name text,
  email text,
  phone text,
  cpf_masked text,
  last_interaction_at timestamptz,
  interactions int
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_limit int := least(200, greatest(1, coalesce(p_limit, 60)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_search text := lower(trim(coalesce(p_search, '')));
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then
    raise exception 'sem permissao';
  end if;
  return query
  with interacoes as (
    select a.customer_user_id as uid,
           coalesce(a.created_at, (a.date + a.time)::timestamptz) as at
      from public.appointments a
     where a.shop_id = p_shop and a.customer_user_id is not null
    union all
    select o.customer_user_id, o.created_at
      from public.orders o
     where o.shop_id = p_shop and o.customer_user_id is not null
    union all
    select c.customer_user_id, null::timestamptz
      from public.clients c
     where c.shop_id = p_shop and c.customer_user_id is not null
  ),
  resumo as (
    select uid, max(at) as ultima, count(*)::int as total
      from interacoes group by uid
  ),
  lista as (
    select
      r.uid,
      coalesce(nullif(trim(cp.name), ''), nullif(trim(cl.name), ''), 'Cliente') as nome,
      coalesce(u.email, '') as email,
      coalesce(nullif(trim(cp.phone), ''), nullif(trim(cl.phone), ''), '') as telefone,
      public.mask_cpf(cp.cpf) as cpf_mascarado,
      r.ultima,
      r.total
    from resumo r
    join auth.users u on u.id = r.uid
    left join public.customer_profiles cp on cp.user_id = r.uid
    left join public.clients cl
      on cl.shop_id = p_shop and cl.customer_user_id = r.uid
  )
  select uid, nome, email, telefone, cpf_mascarado, ultima, total
    from lista
   where v_search = ''
      or position(v_search in lower(nome)) > 0
      or position(v_search in lower(email)) > 0
      or position(v_search in lower(telefone)) > 0
   order by ultima desc nulls last, nome asc, uid asc
   limit v_limit offset v_offset;
end;
$$;
revoke all on function public.shop_account_customers(uuid, int, int, text)
  from public, anon;
grant execute on function public.shop_account_customers(uuid, int, int, text)
  to authenticated;

-- Contagens exatas de uma empresa para o painel nao mentir total com
-- a primeira pagina carregada. So dono da loja ou master, com MFA.
create or replace function public.shop_dashboard_counts(p_shop uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then
    raise exception 'sem permissao';
  end if;
  return jsonb_build_object(
    'professionals', (select count(*) from public.barbers where shop_id = p_shop),
    'services', (select count(*) from public.services where shop_id = p_shop),
    'products', (select count(*) from public.products where shop_id = p_shop),
    'productsAvailable', (select count(*) from public.products
      where shop_id = p_shop and available),
    'clients', (select count(*) from public.clients where shop_id = p_shop),
    'appointments', (select count(*) from public.appointments where shop_id = p_shop),
    'orders', (select count(*) from public.orders where shop_id = p_shop),
    'subscriptions', (select count(*) from public.subscriptions where shop_id = p_shop),
    'promoCodes', (select count(*) from public.promo_codes where shop_id = p_shop)
  );
end;
$$;
revoke all on function public.shop_dashboard_counts(uuid) from public, anon;
grant execute on function public.shop_dashboard_counts(uuid) to authenticated;

-- Contagens exatas do Master/CEO em uma chamada agregada.
create or replace function public.master_dashboard_counts()
returns table (totals jsonb, by_shop jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then
    raise exception 'sem permissao';
  end if;
  return query
  with por_loja as (
    select s.id,
      jsonb_build_object(
        'professionals', (select count(*) from public.barbers b where b.shop_id = s.id),
        'services', (select count(*) from public.services x where x.shop_id = s.id),
        'products', (select count(*) from public.products p where p.shop_id = s.id),
        'clients', (select count(*) from public.clients c where c.shop_id = s.id),
        'appointments', (select count(*) from public.appointments a where a.shop_id = s.id),
        'orders', (select count(*) from public.orders o where o.shop_id = s.id),
        'subscriptions', (select count(*) from public.subscriptions u where u.shop_id = s.id)
      ) as counts
    from public.shops s
  )
  select
    jsonb_build_object(
      'professionals', (select count(*) from public.barbers),
      'services', (select count(*) from public.services),
      'products', (select count(*) from public.products),
      'clients', (select count(*) from public.clients),
      'appointments', (select count(*) from public.appointments),
      'orders', (select count(*) from public.orders),
      'subscriptions', (select count(*) from public.subscriptions),
      'customerAccounts', (select count(*) from public.profiles
        where role = 'customer')
    ),
    coalesce((select jsonb_object_agg(id::text, counts) from por_loja),
      '{}'::jsonb);
end;
$$;
revoke all on function public.master_dashboard_counts() from public, anon;
grant execute on function public.master_dashboard_counts() to authenticated;



-- ---------- Grants da API (RLS continua sendo a trava) ----------
-- Sem grant o PostgREST nem enxerga a tabela; com grant, quem barra e a
-- policy. Anon so le vitrine; escrita anon so pelas funcoes controladas.
grant select on public.barbers, public.services, public.products,
  public.hours, public.club_plans to anon;
grant select, insert, update, delete on public.shops, public.barbers,
  public.services, public.products, public.hours, public.blocks,
  public.clients, public.club_plans, public.subscriptions,
  public.promo_codes to authenticated;
grant select, update on public.appointments, public.orders to authenticated;
grant select on public.appointment_products, public.promo_uses to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
-- CPF fora do alcance direto: so colunas comuns para authenticated.
grant select (user_id, name, phone, created_at) on public.customer_profiles to authenticated;
grant insert (user_id, name, phone) on public.customer_profiles to authenticated;
grant update (name, phone) on public.customer_profiles to authenticated;
grant delete on public.customer_profiles to authenticated;
grant select, insert on public.audit_log to authenticated;
revoke all on public.promo_attempts from public, anon, authenticated;
-- Vinculo cliente-empresa (16/12/2026, pedido do Lucas): quem cria
-- conta, entra ou usa Google NA vitrine de uma empresa ja aparece no
-- painel dela, sem precisar comprar/agendar. Conta que nunca entrou
-- naquela vitrine continua invisivel para a empresa.
create table if not exists public.shop_customer_links (
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_user_id uuid not null references auth.users(id) on delete cascade,
  source text not null default 'vitrine'
    check (source in ('cadastro', 'login', 'google', 'vitrine')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (shop_id, customer_user_id)
);
create index if not exists shop_customer_links_customer_idx
  on public.shop_customer_links (customer_user_id, last_seen_at desc);
alter table public.shop_customer_links enable row level security;
revoke all on public.shop_customer_links from public, anon, authenticated;

-- So o proprio cliente logado se vincula, e so a empresa ativa/publica.
-- Ninguem vincula outra pessoa nem enumera clientes por aqui.
create or replace function public.link_customer_to_shop(
  p_shop uuid, p_source text default 'vitrine')
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_source text := case when p_source in ('cadastro','login','google','vitrine')
    then p_source else 'vitrine' end;
begin
  if auth.uid() is null or not public.is_customer() then
    raise exception 'sem permissao';
  end if;
  if not exists (select 1 from public.shops s
                  where s.id = p_shop and coalesce(s.active, true)) then
    raise exception 'empresa nao encontrada';
  end if;
  insert into public.shop_customer_links
    (shop_id, customer_user_id, source)
  values (p_shop, auth.uid(), v_source)
  on conflict (shop_id, customer_user_id) do update
    set last_seen_at = now();
  return true;
end;
$$;
revoke all on function public.link_customer_to_shop(uuid, text)
  from public, anon;
grant execute on function public.link_customer_to_shop(uuid, text)
  to authenticated;

-- Lista do painel: vinculados + quem interagiu (pedido/agendamento/
-- cadastro manual ligado). Mesma trava dono/master + MFA satisfeito.
drop function if exists public.shop_account_customers(uuid, int, int, text);
create function public.shop_account_customers(
  p_shop uuid,
  p_limit int default 60,
  p_offset int default 0,
  p_search text default ''
)
returns table (
  customer_user_id uuid, name text, email text, phone text,
  cpf_masked text, last_interaction_at timestamptz, interactions int,
  linked_at timestamptz, link_source text
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_limit int := least(200, greatest(1, coalesce(p_limit, 60)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_search text := lower(trim(coalesce(p_search, '')));
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then
    raise exception 'sem permissao';
  end if;
  return query
  with interacoes as (
    select a.customer_user_id as uid,
           coalesce(a.created_at, (a.date + a.time)::timestamptz) as at
      from public.appointments a
     where a.shop_id = p_shop and a.customer_user_id is not null
    union all
    select o.customer_user_id, o.created_at
      from public.orders o
     where o.shop_id = p_shop and o.customer_user_id is not null
    union all
    select c.customer_user_id, null::timestamptz
      from public.clients c
     where c.shop_id = p_shop and c.customer_user_id is not null
    union all
    select l.customer_user_id, l.last_seen_at
      from public.shop_customer_links l
     where l.shop_id = p_shop
  ),
  resumo as (
    select uid, max(at) as ultima, count(*)::int as total
      from interacoes group by uid
  ),
  lista as (
    select r.uid,
      coalesce(nullif(trim(cp.name), ''), nullif(trim(cl.name), ''), 'Cliente') as nome,
      coalesce(u.email, '') as email,
      coalesce(nullif(trim(cp.phone), ''), nullif(trim(cl.phone), ''), '') as telefone,
      public.mask_cpf(cp.cpf) as cpf_mascarado,
      r.ultima, r.total, l.created_at as vinculado_em, l.source as origem
    from resumo r
    join auth.users u on u.id = r.uid
    left join public.customer_profiles cp on cp.user_id = r.uid
    left join public.clients cl
      on cl.shop_id = p_shop and cl.customer_user_id = r.uid
    left join public.shop_customer_links l
      on l.shop_id = p_shop and l.customer_user_id = r.uid
  )
  select uid, nome, email, telefone, cpf_mascarado, ultima, total,
         vinculado_em, origem
    from lista
   where v_search = ''
      or position(v_search in lower(nome)) > 0
      or position(v_search in lower(email)) > 0
      or position(v_search in lower(telefone)) > 0
   order by ultima desc nulls last, nome asc, uid asc
   limit v_limit offset v_offset;
end;
$$;
revoke all on function public.shop_account_customers(uuid, int, int, text)
  from public, anon;
grant execute on function public.shop_account_customers(uuid, int, int, text)
  to authenticated;
-- Clientes no painel (17/12/2026): Layla via zero mesmo com pedido.
-- Causa: contagem do dashboard so contava cadastro manual (clients),
-- ignorando conta vinculada/pedido/agendamento. Tambem faltava
-- backfill e vinculo automatico ao pedir/agendar.
insert into public.shop_customer_links (shop_id, customer_user_id, source, created_at, last_seen_at)
select shop_id, customer_user_id, 'vitrine', min(created_at), max(created_at)
from (
  select shop_id, customer_user_id, created_at from public.orders where customer_user_id is not null
  union all
  select shop_id, customer_user_id, created_at from public.appointments where customer_user_id is not null
  union all
  select shop_id, customer_user_id, now() from public.clients where customer_user_id is not null
) x group by shop_id, customer_user_id
on conflict (shop_id, customer_user_id) do update
  set last_seen_at = greatest(public.shop_customer_links.last_seen_at, excluded.last_seen_at);

create or replace function public.link_customer_on_interaction()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.customer_user_id is not null then
    insert into public.shop_customer_links (shop_id, customer_user_id, source)
    values (new.shop_id, new.customer_user_id, 'vitrine')
    on conflict (shop_id, customer_user_id) do update set last_seen_at = now();
  end if;
  return new;
end;
$$;
drop trigger if exists orders_link_customer on public.orders;
create trigger orders_link_customer after insert on public.orders
  for each row execute function public.link_customer_on_interaction();
drop trigger if exists appointments_link_customer on public.appointments;
create trigger appointments_link_customer after insert on public.appointments
  for each row execute function public.link_customer_on_interaction();

create or replace function public.shop_client_count(p_shop uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select count(*) from (
    select customer_user_id::text as k from public.shop_customer_links where shop_id = p_shop
    union select customer_user_id::text from public.orders where shop_id = p_shop and customer_user_id is not null
    union select customer_user_id::text from public.appointments where shop_id = p_shop and customer_user_id is not null
    union select coalesce(customer_user_id::text, 'manual:' || id::text) from public.clients where shop_id = p_shop
  ) u;
$$;
revoke all on function public.shop_client_count(uuid) from public, anon, authenticated;

create or replace function public.shop_dashboard_counts(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.mfa_satisfied() then raise exception 'sem permissao'; end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then raise exception 'sem permissao'; end if;
  return jsonb_build_object(
    'professionals', (select count(*) from public.barbers where shop_id = p_shop),
    'services', (select count(*) from public.services where shop_id = p_shop),
    'products', (select count(*) from public.products where shop_id = p_shop),
    'productsAvailable', (select count(*) from public.products where shop_id = p_shop and available),
    'clients', public.shop_client_count(p_shop),
    'appointments', (select count(*) from public.appointments where shop_id = p_shop),
    'orders', (select count(*) from public.orders where shop_id = p_shop),
    'subscriptions', (select count(*) from public.subscriptions where shop_id = p_shop),
    'promoCodes', (select count(*) from public.promo_codes where shop_id = p_shop));
end;
$$;
revoke all on function public.shop_dashboard_counts(uuid) from public, anon;
grant execute on function public.shop_dashboard_counts(uuid) to authenticated;

-- Clientes com conta: corrige erro da lista no painel (17/12/2026).
-- Dashboard contava 1, aba mostrava erro generico e 0 de 0.
-- Causa: colunas da CTE (email/nome/telefone) colidiam com parametros
-- de saida da funcao PL/pgSQL (name/email/phone), gerando referencia
-- ambigua em tempo de execucao. Agora tudo qualificado/renomeado.
-- Regra mantida: dono da empresa ou Master ve nome/e-mail/telefone e
-- CPF somente mascarado. Quem nao ativou duas etapas entra normal
-- (mfa_satisfied); quem ativou confirma codigo. Revelar CPF completo
-- continua exigindo aal2 em reveal_customer_cpf, sem mudanca.
drop function if exists public.shop_account_customers(uuid, int, int, text);
create function public.shop_account_customers(
  p_shop uuid,
  p_limit int default 60,
  p_offset int default 0,
  p_search text default ''
)
returns table (
  customer_user_id uuid, name text, email text, phone text,
  cpf_masked text, last_interaction_at timestamptz, interactions int,
  linked_at timestamptz, link_source text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_limit int := least(200, greatest(1, coalesce(p_limit, 60)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_search text := lower(trim(coalesce(p_search, '')));
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then
    raise exception 'sem permissao';
  end if;
  return query
  with interacoes as (
    select a.customer_user_id as uid,
           coalesce(a.created_at, (a.date + a.time)::timestamptz) as at
      from public.appointments a
     where a.shop_id = p_shop and a.customer_user_id is not null
    union all
    select o.customer_user_id, o.created_at
      from public.orders o
     where o.shop_id = p_shop and o.customer_user_id is not null
    union all
    select c.customer_user_id, null::timestamptz
      from public.clients c
     where c.shop_id = p_shop and c.customer_user_id is not null
    union all
    select l.customer_user_id, l.last_seen_at
      from public.shop_customer_links l
     where l.shop_id = p_shop
  ),
  resumo as (
    select i.uid as r_uid, max(i.at) as r_ultima, count(*)::int as r_total
      from interacoes i group by i.uid
  ),
  lista as (
    select r.r_uid as l_uid,
      coalesce(nullif(trim(cp.name), ''), nullif(trim(cl.name), ''), 'Cliente') as l_nome,
      coalesce(u.email, '') as l_email,
      coalesce(nullif(trim(cp.phone), ''), nullif(trim(cl.phone), ''), '') as l_telefone,
      public.mask_cpf(cp.cpf) as l_cpf_mascarado,
      r.r_ultima as l_ultima, r.r_total as l_total,
      l.created_at as l_vinculado_em, l.source as l_origem
    from resumo r
    join auth.users u on u.id = r.r_uid
    left join public.customer_profiles cp on cp.user_id = r.r_uid
    left join public.clients cl
      on cl.shop_id = p_shop and cl.customer_user_id = r.r_uid
    left join public.shop_customer_links l
      on l.shop_id = p_shop and l.customer_user_id = r.r_uid
  )
  select lista.l_uid, lista.l_nome, lista.l_email, lista.l_telefone,
         lista.l_cpf_mascarado, lista.l_ultima, lista.l_total,
         lista.l_vinculado_em, lista.l_origem
    from lista
   where v_search = ''
      or position(v_search in lower(lista.l_nome)) > 0
      or position(v_search in lower(lista.l_email)) > 0
      or position(v_search in lower(lista.l_telefone)) > 0
   order by lista.l_ultima desc nulls last, lista.l_nome asc, lista.l_uid asc
   limit v_limit offset v_offset;
end;
$$;
revoke all on function public.shop_account_customers(uuid, int, int, text)
  from public, anon;
grant execute on function public.shop_account_customers(uuid, int, int, text)
  to authenticated;

-- =====================================================================
-- CONSOLIDACAO 17/12/2026: pagamento Asaas, MFA nas policies de
-- pagamento, pagamento liberado por empresa, Pix direto e
-- entrega/frete. Antes estas partes viviam so nas migrations
-- separadas (sql/20261215_pagamento_asaas.sql, trecho final de
-- sql/20261216_mfa_duas_etapas.sql e supabase/migrations/
-- 20261217053000, 20261217060000 e 20261217070000), entao uma
-- instalacao nova so com este schema nascia sem payment_enabled,
-- sem Pix, sem frete e sem as tabelas de pagamento que as Edge
-- Functions e a vitrine esperam. O texto abaixo e o das migrations,
-- na ordem em que foram aplicadas no banco real. Como o resto
-- deste arquivo, e para projeto NOVO/vazio: nao rodar por cima do
-- banco real (la as migrations ja foram aplicadas; o update de
-- payment_enabled abaixo, por exemplo, religaria so a tx-studio).
-- =====================================================================

-- ---- Pagamento pelo site via Asaas (15/12/2026) ----
-- Kora: pagamento pelo site via Asaas (15/12/2026).
-- Migration separada para aplicar no banco real depois de aprovacao.
-- Nao guarda CPF/CNPJ, cartao nem chave secreta. Chave do Asaas e token
-- do webhook vivem somente nos secrets das Edge Functions.
-- Teste inicial: TX Studio, sandbox. BHRISA nao recebe na conta PF do
-- Lucas; abre depois com subconta (CNPJ) ou conta propria da empresa.

alter table public.orders
  add column if not exists payment_status text not null default 'pendente'
  check (payment_status in ('pendente','pago','vencido','estornado','cancelado','nao_aplicavel'));
alter table public.appointments
  add column if not exists payment_status text not null default 'pendente'
  check (payment_status in ('pendente','pago','vencido','estornado','cancelado','nao_aplicavel'));

create table if not exists public.payment_customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  payer_user_id uuid not null references auth.users(id) on delete cascade,
  payer_kind text not null check (payer_kind in ('shop','customer')),
  environment text not null check (environment in ('sandbox','production')),
  asaas_customer_id text not null,
  external_reference text not null default '',
  created_at timestamptz not null default now(),
  unique (shop_id, payer_user_id, payer_kind, environment),
  unique (environment, asaas_customer_id)
);

create table if not exists public.payment_subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  environment text not null check (environment in ('sandbox','production')),
  asaas_subscription_id text not null,
  asaas_customer_id text not null,
  billing_type text not null check (billing_type in ('PIX','BOLETO','UNDEFINED')),
  amount_cents int not null check (amount_cents > 0),
  status text not null default 'ativa' check (status in ('ativa','pausada','cancelada')),
  next_due_date date,
  external_reference text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (environment, asaas_subscription_id)
);
create unique index if not exists payment_subscriptions_one_active
  on public.payment_subscriptions (shop_id, environment)
  where status = 'ativa';

create table if not exists public.payment_charges (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  kind text not null check (kind in ('kora_subscription','order','appointment')),
  order_id uuid references public.orders(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  payer_user_id uuid not null references auth.users(id) on delete cascade,
  amount_cents int not null check (amount_cents > 0),
  billing_type text not null check (billing_type in ('PIX','BOLETO','CREDIT_CARD','UNDEFINED')),
  status text not null default 'pendente'
    check (status in ('pendente','analise','autorizado','pago','vencido','recusado','cancelado','estorno_solicitado','estornado_parcial','contestacao','estornado')),
  provider_status text not null default '',
  environment text not null check (environment in ('sandbox','production')),
  idempotency_key text not null,
  external_reference text not null,
  asaas_payment_id text,
  asaas_subscription_id text,
  invoice_url text not null default '',
  bank_slip_url text not null default '',
  boleto_line text not null default '',
  pix_payload text not null default '',
  pix_qr_image text not null default '',
  due_date date,
  paid_at timestamptz,
  test_only boolean not null default false,
  recurring boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (environment, idempotency_key),
  check ((kind = 'order' and order_id is not null and appointment_id is null)
      or (kind = 'appointment' and appointment_id is not null and order_id is null)
      or (kind = 'kora_subscription' and order_id is null and appointment_id is null))
);
create unique index if not exists payment_charges_asaas_payment_unique
  on public.payment_charges (environment, asaas_payment_id)
  where asaas_payment_id is not null;
create index if not exists payment_charges_shop_idx
  on public.payment_charges (shop_id, created_at desc);
create index if not exists payment_charges_payer_idx
  on public.payment_charges (payer_user_id, created_at desc);
create index if not exists payment_charges_order_idx
  on public.payment_charges (order_id) where order_id is not null;
create index if not exists payment_charges_appointment_idx
  on public.payment_charges (appointment_id) where appointment_id is not null;

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider_event_id text not null unique,
  event_type text not null,
  asaas_payment_id text not null,
  charge_id uuid references public.payment_charges(id) on delete set null,
  status text not null,
  provider_status text not null default '',
  amount_cents int,
  environment text not null check (environment in ('sandbox','production')),
  result text not null default 'processado',
  created_at timestamptz not null default now()
);
create index if not exists payment_events_payment_idx
  on public.payment_events (asaas_payment_id, created_at desc);

alter table public.payment_customers enable row level security;
alter table public.payment_subscriptions enable row level security;
alter table public.payment_charges enable row level security;
alter table public.payment_events enable row level security;

-- Leitura: dono ve cobrancas da empresa, cliente ve as dele, Master ve
-- tudo. Escrita comum nao existe: so Edge Function com service role.
drop policy if exists payment_customers_read on public.payment_customers;
create policy payment_customers_read on public.payment_customers
  for select to authenticated
  using (public.is_master() or shop_id = public.my_shop_id() or payer_user_id = auth.uid());
drop policy if exists payment_subscriptions_read on public.payment_subscriptions;
create policy payment_subscriptions_read on public.payment_subscriptions
  for select to authenticated
  using (public.is_master() or shop_id = public.my_shop_id());
drop policy if exists payment_charges_read on public.payment_charges;
create policy payment_charges_read on public.payment_charges
  for select to authenticated
  using (public.is_master() or shop_id = public.my_shop_id() or payer_user_id = auth.uid());
drop policy if exists payment_events_read on public.payment_events;
create policy payment_events_read on public.payment_events
  for select to authenticated using (public.is_master());

grant select on public.payment_customers, public.payment_subscriptions,
  public.payment_charges, public.payment_events to authenticated;
-- Edge Functions usam service_role apos validar usuario: grant explicito
-- evita 403 PostgREST mesmo com RLS bypass.
grant select, insert, update on public.shops, public.profiles,
  public.orders, public.appointments, public.clients,
  public.payment_customers, public.payment_subscriptions,
  public.payment_charges, public.payment_events to service_role;

-- Dono/cliente nao forjam pagamento pago mexendo direto na tabela.
create or replace function public.guard_payment_status_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master()
     and new.payment_status is distinct from old.payment_status then
    raise exception 'status de pagamento so muda pela confirmacao do Asaas';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_order_payment_status on public.orders;
create trigger guard_order_payment_status
  before update on public.orders
  for each row execute function public.guard_payment_status_update();
drop trigger if exists guard_appointment_payment_status on public.appointments;
create trigger guard_appointment_payment_status
  before update on public.appointments
  for each row execute function public.guard_payment_status_update();

-- Aplica evento do Asaas uma unica vez. Retorna duplicado/ignorado/
-- processado. Valor divergente nao marca pago: fica registrado para
-- conferencia manual, sem liberar pedido/assinatura por engano.
create or replace function public.kora_apply_asaas_event(
  p_provider_event_id text,
  p_event_type text,
  p_asaas_payment_id text,
  p_external_reference text,
  p_status text,
  p_provider_status text,
  p_amount_cents int,
  p_paid_at timestamptz,
  p_environment text,
  p_due_date date default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_charge public.payment_charges%rowtype;
  v_inserted int;
  v_rank_current int;
  v_rank_next int;
begin
  select * into v_charge
    from public.payment_charges
   where environment = p_environment
     and (asaas_payment_id = p_asaas_payment_id
          or external_reference = p_external_reference)
   order by (asaas_payment_id = p_asaas_payment_id) desc
   limit 1
   for update;

  -- Assinatura recorrente: cada ciclo do Asaas e uma cobranca nova.
  -- A referencia externa aponta para a primeira; pagamento diferente
  -- do registrado nasce como cobranca do ciclo antes de aplicar.
  if v_charge.id is not null
     and v_charge.kind = 'kora_subscription'
     and v_charge.asaas_subscription_id is not null
     and v_charge.asaas_payment_id is distinct from p_asaas_payment_id then
    insert into public.payment_charges (
      shop_id, kind, payer_user_id, amount_cents, billing_type, status,
      environment, idempotency_key, external_reference,
      asaas_payment_id, asaas_subscription_id, due_date, test_only,
      recurring
    ) values (
      v_charge.shop_id, v_charge.kind, v_charge.payer_user_id,
      coalesce(p_amount_cents, v_charge.amount_cents), v_charge.billing_type,
      'pendente', p_environment,
      'subscription-cycle:' || p_asaas_payment_id,
      'subscription-cycle:' || p_asaas_payment_id,
      p_asaas_payment_id, v_charge.asaas_subscription_id,
      coalesce(p_due_date, v_charge.due_date), v_charge.test_only, true
    )
    on conflict (environment, idempotency_key) do nothing;
    select * into v_charge
      from public.payment_charges
     where environment = p_environment
       and idempotency_key = 'subscription-cycle:' || p_asaas_payment_id
     for update;
    update public.payment_charges
       set external_reference = 'kora:' || v_charge.id::text
     where id = v_charge.id
       and external_reference like 'subscription-cycle:%';
  end if;

  insert into public.payment_events (
    provider_event_id, event_type, asaas_payment_id, charge_id,
    status, provider_status, amount_cents, environment, result
  ) values (
    p_provider_event_id, p_event_type, p_asaas_payment_id, v_charge.id,
    p_status, coalesce(p_provider_status, ''), p_amount_cents,
    p_environment,
    case when v_charge.id is null then 'sem_cobranca'
         when p_amount_cents is not null and p_amount_cents <> v_charge.amount_cents
           then 'valor_divergente'
         else 'processado' end
  )
  on conflict (provider_event_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then return 'duplicado'; end if;
  if v_charge.id is null then return 'sem_cobranca'; end if;
  if p_amount_cents is not null and p_amount_cents <> v_charge.amount_cents then
    return 'valor_divergente';
  end if;

  v_rank_current := case v_charge.status
    when 'pendente' then 1 when 'analise' then 2 when 'autorizado' then 3
    when 'vencido' then 4 when 'recusado' then 5 when 'cancelado' then 6
    when 'pago' then 7 when 'estorno_solicitado' then 8
    when 'estornado_parcial' then 9 when 'contestacao' then 10
    when 'estornado' then 11 else 0 end;
  v_rank_next := case p_status
    when 'pendente' then 1 when 'analise' then 2 when 'autorizado' then 3
    when 'vencido' then 4 when 'recusado' then 5 when 'cancelado' then 6
    when 'pago' then 7 when 'estorno_solicitado' then 8
    when 'estornado_parcial' then 9 when 'contestacao' then 10
    when 'estornado' then 11 else 0 end;
  if v_rank_next < v_rank_current then return 'fora_de_ordem'; end if;

  update public.payment_charges
     set status = p_status,
         provider_status = coalesce(p_provider_status, provider_status),
         asaas_payment_id = coalesce(asaas_payment_id, p_asaas_payment_id),
         paid_at = case when p_status = 'pago'
                        then coalesce(paid_at, p_paid_at, now()) else paid_at end,
         updated_at = now()
   where id = v_charge.id;

  if v_charge.kind = 'order' and v_charge.order_id is not null then
    update public.orders
       set payment_status = case
             when p_status = 'pago' then 'pago'
             when p_status = 'vencido' then 'vencido'
             when p_status in ('estornado','estornado_parcial','contestacao') then 'estornado'
             when p_status = 'cancelado' then 'cancelado'
             else payment_status end
     where id = v_charge.order_id;
  elsif v_charge.kind = 'appointment' and v_charge.appointment_id is not null then
    update public.appointments
       set payment_status = case
             when p_status = 'pago' then 'pago'
             when p_status = 'vencido' then 'vencido'
             when p_status in ('estornado','estornado_parcial','contestacao') then 'estornado'
             when p_status = 'cancelado' then 'cancelado'
             else payment_status end
     where id = v_charge.appointment_id;
  elsif v_charge.kind = 'kora_subscription' and not v_charge.test_only then
    if p_status = 'pago' then
      update public.shops
         set subscription_status = 'ativa',
             active = true,
             subscription_due_at = (coalesce(p_due_date, v_charge.due_date, current_date) + interval '1 month')::date
       where id = v_charge.shop_id
         and subscription_status <> 'permanente';
    elsif p_status = 'vencido' then
      update public.shops
         set subscription_status = 'atrasada'
       where id = v_charge.shop_id
         and subscription_status in ('ativa','teste','atrasada');
    elsif p_status in ('estornado','contestacao') then
      update public.shops
         set subscription_status = 'atrasada'
       where id = v_charge.shop_id
         and subscription_status = 'ativa';
    end if;
  end if;
  return 'processado';
end;
$$;
revoke all on function public.kora_apply_asaas_event(text,text,text,text,text,text,int,timestamptz,text,date) from public;
grant execute on function public.kora_apply_asaas_event(text,text,text,text,text,text,int,timestamptz,text,date) to service_role;

-- ---- MFA nas policies de pagamento (16/12/2026) ----
-- Pagamento (migracao 20261215_pagamento_asaas): a leitura do proprio
-- pagador (payer_user_id = auth.uid()) nao pode virar atalho para
-- dono/Master com duas etapas e sessao so de senha. Cliente pagador
-- continua lendo a propria cobranca (is_customer), como hoje.
do $$
begin
  if exists (select 1 from pg_policies
              where schemaname = 'public'
                and tablename = 'payment_customers'
                and policyname = 'payment_customers_read') then
    alter policy payment_customers_read on public.payment_customers
      using ((public.is_master()
              or shop_id = public.my_shop_id()
              or payer_user_id = auth.uid())
             and (public.mfa_satisfied() or public.is_customer()));
  end if;
  if exists (select 1 from pg_policies
              where schemaname = 'public'
                and tablename = 'payment_charges'
                and policyname = 'payment_charges_read') then
    alter policy payment_charges_read on public.payment_charges
      using ((public.is_master()
              or shop_id = public.my_shop_id()
              or payer_user_id = auth.uid())
             and (public.mfa_satisfied() or public.is_customer()));
  end if;
end $$;

-- ---- Pagamento liberado por empresa (17/12/2026) ----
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

-- ---- Pix direto da empresa (17/12/2026) ----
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

-- ---- Entrega/frete do catalogo (17/12/2026) ----
-- Entrega/frete do catalogo (17/12/2026).
-- A loja configura retirada local e/ou entrega com frete fixo, frete
-- gratis acima de um valor, prazo e area atendida em texto. Padrao
-- TUDO desligado: nenhuma loja ganha frete inventado (BHRISA segue
-- desligado/consultar ate a Layla configurar no painel).
-- Checkout: cliente escolhe retirada ou entrega; entrega exige nome,
-- WhatsApp, CEP, rua, numero, bairro, cidade e UF (complemento e
-- ponto de referencia opcionais). O banco recalcula o frete da
-- configuracao da loja e grava snapshot de endereco/frete no pedido.
-- Endereco e dado pessoal: orders ja tem RLS de dono da empresa e do
-- proprio cliente (owner_read/customer_own/master_all); anonimo e
-- cliente de outra empresa nao leem. A trava abaixo impede o dono de
-- reescrever endereco/valores do pedido (so status de entrega muda).

alter table public.shops
  add column if not exists pickup_enabled boolean not null default false,
  add column if not exists pickup_info_text text,
  add column if not exists delivery_enabled boolean not null default false,
  add column if not exists delivery_fee_cents int,
  add column if not exists free_shipping_above_cents int,
  add column if not exists delivery_estimate_text text,
  add column if not exists delivery_area_text text;

alter table public.shops drop constraint if exists shops_delivery_fee_valid;
alter table public.shops add constraint shops_delivery_fee_valid
  check (delivery_fee_cents is null
         or delivery_fee_cents between 0 and 100000000);
alter table public.shops drop constraint if exists shops_free_shipping_valid;
alter table public.shops add constraint shops_free_shipping_valid
  check (free_shipping_above_cents is null
         or free_shipping_above_cents between 1 and 100000000);
alter table public.shops drop constraint if exists shops_delivery_texts_size;
alter table public.shops add constraint shops_delivery_texts_size
  check ((pickup_info_text is null
          or char_length(btrim(pickup_info_text)) between 1 and 200)
     and (delivery_estimate_text is null
          or char_length(btrim(delivery_estimate_text)) between 1 and 120)
     and (delivery_area_text is null
          or char_length(btrim(delivery_area_text)) between 1 and 200));
-- Entrega ligada exige frete definido (0 = gratis sempre).
alter table public.shops drop constraint if exists shops_delivery_enabled_complete;
alter table public.shops add constraint shops_delivery_enabled_complete
  check (not delivery_enabled or delivery_fee_cents is not null);

-- Snapshot da entrega no pedido.
alter table public.orders
  add column if not exists fulfillment_type text not null default ''
    check (fulfillment_type in ('', 'retirada', 'entrega')),
  add column if not exists delivery_fee_cents int not null default 0
    check (delivery_fee_cents between 0 and 100000000),
  add column if not exists delivery_address jsonb
    check (delivery_address is null
           or jsonb_typeof(delivery_address) = 'object'),
  add column if not exists delivery_estimate_text text not null default ''
    check (char_length(delivery_estimate_text) <= 120);
alter table public.orders drop constraint if exists orders_delivery_snapshot;
alter table public.orders add constraint orders_delivery_snapshot
  check ((fulfillment_type = 'entrega' and delivery_address is not null)
      or (fulfillment_type <> 'entrega' and delivery_address is null
          and delivery_fee_cents = 0));
-- Total passa a ser produtos - desconto + frete. A constraint antiga
-- (sem nome no schema original) e localizada pela definicao.
do $$
declare v_name text;
begin
  select conname into v_name from pg_constraint
   where conrelid = 'public.orders'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%total_cents = (subtotal_cents - discount_cents)%';
  if v_name is not null then
    execute format('alter table public.orders drop constraint %I', v_name);
  end if;
end $$;
alter table public.orders drop constraint if exists orders_total_with_delivery;
alter table public.orders add constraint orders_total_with_delivery
  check (total_cents = subtotal_cents - discount_cents + delivery_fee_cents);

-- Snapshot do pedido nao se reescreve: dono autenticado so muda
-- status/shipped_at/status_updated_at (fluxo de entrega do painel).
-- Master e servico/SQL (auth.uid() nulo, webhook de pagamento) passam.
create or replace function public.guard_order_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master() and (
       new.shop_id is distinct from old.shop_id
    or new.customer_user_id is distinct from old.customer_user_id
    or new.customer_name is distinct from old.customer_name
    or new.customer_phone is distinct from old.customer_phone
    or new.items is distinct from old.items
    or new.subtotal_cents is distinct from old.subtotal_cents
    or new.discount_cents is distinct from old.discount_cents
    or new.total_cents is distinct from old.total_cents
    or new.promo_code is distinct from old.promo_code
    or new.fulfillment_type is distinct from old.fulfillment_type
    or new.delivery_fee_cents is distinct from old.delivery_fee_cents
    or new.delivery_address is distinct from old.delivery_address
    or new.delivery_estimate_text is distinct from old.delivery_estimate_text
  ) then
    raise exception 'pedido registrado nao pode ser alterado, so o status de entrega';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_guard_snapshot on public.orders;
create trigger orders_guard_snapshot
  before update on public.orders
  for each row execute function public.guard_order_snapshot();

-- View publica igual a de 20261217060000 (Pix direto), com a oferta de
-- entrega no fim: desligado expoe delivery_enabled false e o resto
-- null; ligado expoe frete/prazo/area para a vitrine calcular.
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
           as delivery_area_text
    from public.shops
   where public.subscription_allows(subscription_status, trial_ends_at, active);
grant select on public.public_shops to anon, authenticated;

-- Pedido de catalogo com retirada/entrega: mesma funcao de
-- 20261216150000, com p_fulfillment_type/p_delivery_address novos.
-- A assinatura antiga sai para nao ficar overload ambiguo.
drop function if exists public.create_catalog_order(uuid, jsonb, text, text, text, text);
create or replace function public.create_catalog_order(
  p_shop uuid, p_items jsonb,
  p_promo_code text default null,
  p_customer_name text default '',
  p_customer_phone text default '',
  p_idempotency_key text default null,
  p_fulfillment_type text default '',
  p_delivery_address jsonb default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_items jsonb;
  v_subtotal int := 0;
  v_discount int := 0;
  v_promo_id uuid;
  v_promo_code text := '';
  v_promo_owner text := '';
  v_order uuid;
  v_customer uuid := case when public.is_customer() then auth.uid() else null end;
  v_name text := left(trim(coalesce(p_customer_name, '')), 80);
  v_phone text := left(trim(coalesce(p_customer_phone, '')), 30);
  v_phone_digits text;
  v_fingerprint text;
  v_existing uuid;
  v_item jsonb;
  v_total_qty int := 0;
  v_fulfillment text := lower(trim(coalesce(p_fulfillment_type, '')));
  v_address jsonb := null;
  v_delivery_fee int := 0;
  v_estimate text := '';
  v_shop record;
begin
  if v_customer is not null then
    select left(name, 80), left(phone, 30) into v_name, v_phone
      from public.customer_profiles where user_id = v_customer;
    v_name := coalesce(v_name, '');
    v_phone := coalesce(v_phone, '');
  end if;
  -- Entrega identifica pelo endereco de quem recebe, mesmo anonimo.
  if v_fulfillment = 'entrega' and p_delivery_address is not null then
    if trim(v_name) = '' then
      v_name := left(trim(coalesce(p_delivery_address->>'name', '')), 80);
    end if;
    if trim(v_phone) = '' then
      v_phone := left(trim(coalesce(p_delivery_address->>'phone', '')), 30);
    end if;
  end if;
  v_phone_digits := regexp_replace(coalesce(v_phone, ''), '\D', '', 'g');
  if v_customer is null
     and (char_length(trim(v_name)) < 2
          or v_phone_digits !~ '^[0-9]{10,13}$') then
    raise exception 'informe seu nome e um WhatsApp valido para finalizar o pedido';
  end if;
  if not public.shop_is_public(p_shop) then
    raise exception 'loja indisponivel no momento';
  end if;
  if not exists (select 1 from public.shops
                  where id = p_shop and mode = 'catalogo') then
    raise exception 'empresa nao e catalogo';
  end if;
  if not public.shop_visibility(p_shop, 'catalog') then
    raise exception 'o catalogo esta desligado nesta empresa';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'carrinho vazio';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'carrinho muito grande: finalize em pedidos menores';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'qty', '1') !~ '^(10|[1-9])$' then
      raise exception 'quantidade invalida: escolha de 1 a 10 por item';
    end if;
    if coalesce(v_item->>'productId', v_item->>'product_id', '')
         !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'carrinho vazio ou so com itens esgotados';
    end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object(
           'productId', product_id, 'name', name, 'size', size,
           'qty', qty, 'priceCents', price_cents,
           'subtotalCents', price_cents * qty) order by name), '[]'::jsonb),
         coalesce(sum(price_cents * qty), 0),
         coalesce(sum(qty), 0)
    into v_items, v_subtotal, v_total_qty
    from (
      select pr.id as product_id, pr.name, pr.price_cents,
             case when jsonb_array_length(pr.sizes) = 0 then ''
                  when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                    then item->>'size' else pr.sizes->>0 end as size,
             least(10, sum(least(10,
               greatest(1, coalesce((item->>'qty')::int, 1))))) as qty
        from jsonb_array_elements(p_items) as item
        join public.products pr
          on pr.id = coalesce(item->>'productId', item->>'product_id')::uuid
         and pr.shop_id = p_shop and pr.available
       group by pr.id, pr.name, pr.price_cents,
         case when jsonb_array_length(pr.sizes) = 0 then ''
              when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                then item->>'size' else pr.sizes->>0 end
    ) lines;
  if v_subtotal <= 0 or jsonb_array_length(v_items) = 0 then
    raise exception 'carrinho vazio ou so com itens esgotados';
  end if;
  if jsonb_array_length(v_items) > 30 or v_total_qty > 100 then
    raise exception 'carrinho muito grande: finalize em pedidos menores';
  end if;
  v_fingerprint := md5(v_items::text || '|' || v_subtotal || '|'
    || upper(coalesce(trim(p_promo_code), '')) || '|'
    || coalesce(v_customer::text, v_phone_digits) || '|' || v_fulfillment
    || '|' || coalesce(regexp_replace(
         coalesce(p_delivery_address->>'cep', ''), '\D', '', 'g'), '')
    || ':' || lower(trim(coalesce(p_delivery_address->>'number', ''))));
  perform pg_advisory_xact_lock(hashtext(p_shop::text || v_fingerprint));
  perform pg_advisory_xact_lock(hashtext(
    p_shop::text || '|' || coalesce(v_customer::text, v_phone_digits)));
  select id into v_existing from public.orders
   where shop_id = p_shop
     and ((p_idempotency_key is not null and idempotency_key = p_idempotency_key)
       or (order_fingerprint = v_fingerprint
           and created_at > now() - case when v_customer is null
             then interval '15 minutes' else interval '5 minutes' end))
   order by created_at desc limit 1;
  if v_existing is not null then return v_existing; end if;
  if v_customer is null then
    if (select count(*) from public.orders
         where shop_id = p_shop and customer_user_id is null
           and created_at > now() - interval '1 hour'
           and regexp_replace(customer_phone, '\D', '', 'g') = v_phone_digits) >= 3
       or (select count(*) from public.orders
         where shop_id = p_shop and customer_user_id is null
           and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'muitos pedidos em pouco tempo, tente de novo mais tarde';
    end if;
  elsif (select count(*) from public.orders
       where shop_id = p_shop and created_at > now() - interval '1 hour'
         and customer_user_id = v_customer) >= 10 then
    raise exception 'muitos pedidos em pouco tempo, tente de novo mais tarde';
  end if;
  if coalesce(trim(p_promo_code), '') <> '' then
    select promo_id, code, owner_name, discount_cents
      into v_promo_id, v_promo_code, v_promo_owner, v_discount
      from public.validate_promo_code(p_shop, p_promo_code, v_subtotal, true);
  end if;

  -- Retirada/entrega (17/12/2026): frete recalculado da configuracao
  -- da loja, nunca do valor da tela. Loja sem entrega configurada nao
  -- aceita entrega; endereco e validado e gravado como snapshot.
  if v_fulfillment not in ('', 'retirada', 'entrega') then
    raise exception 'forma de recebimento invalida';
  end if;
  select pickup_enabled, delivery_enabled, delivery_fee_cents,
         free_shipping_above_cents, delivery_estimate_text
    into v_shop from public.shops where id = p_shop;
  if v_fulfillment = 'entrega' then
    if not coalesce(v_shop.delivery_enabled, false)
       or v_shop.delivery_fee_cents is null then
      raise exception 'esta loja ainda nao configurou entrega, combine pelo WhatsApp';
    end if;
    if p_delivery_address is null
       or jsonb_typeof(p_delivery_address) <> 'object' then
      raise exception 'informe o endereco de entrega';
    end if;
    v_address := jsonb_build_object(
      'name', left(trim(coalesce(p_delivery_address->>'name', '')), 80),
      'phone', regexp_replace(
        coalesce(p_delivery_address->>'phone', ''), '\D', '', 'g'),
      'cep', regexp_replace(
        coalesce(p_delivery_address->>'cep', ''), '\D', '', 'g'),
      'street', left(trim(coalesce(p_delivery_address->>'street', '')), 120),
      'number', left(trim(coalesce(p_delivery_address->>'number', '')), 20),
      'neighborhood', left(trim(
        coalesce(p_delivery_address->>'neighborhood', '')), 80),
      'city', left(trim(coalesce(p_delivery_address->>'city', '')), 80),
      'uf', upper(left(trim(coalesce(p_delivery_address->>'uf', '')), 2)),
      'complement', left(trim(
        coalesce(p_delivery_address->>'complement', '')), 80),
      'reference', left(trim(
        coalesce(p_delivery_address->>'reference', '')), 160));
    if char_length(v_address->>'name') < 2 then
      raise exception 'informe o nome de quem vai receber';
    end if;
    if (v_address->>'phone') !~ '^[0-9]{10,13}$' then
      raise exception 'informe um WhatsApp valido de quem vai receber';
    end if;
    if (v_address->>'cep') !~ '^[0-9]{8}$'
       or (v_address->>'cep') ~ '^([0-9])\1{7}$' then
      raise exception 'informe um CEP valido com 8 digitos';
    end if;
    if char_length(v_address->>'street') < 3 then
      raise exception 'informe a rua da entrega';
    end if;
    if char_length(v_address->>'number') < 1 then
      raise exception 'informe o numero da casa (ou S/N)';
    end if;
    if char_length(v_address->>'neighborhood') < 2 then
      raise exception 'informe o bairro da entrega';
    end if;
    if char_length(v_address->>'city') < 2 then
      raise exception 'informe a cidade da entrega';
    end if;
    if (v_address->>'uf') not in ('AC','AL','AP','AM','BA','CE','DF','ES',
        'GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS',
        'RO','RR','SC','SP','SE','TO') then
      raise exception 'informe a UF da entrega';
    end if;
    v_address := jsonb_set(v_address, '{cep}', to_jsonb(
      substr(v_address->>'cep', 1, 5) || '-' || substr(v_address->>'cep', 6, 3)));
    -- Quem recebe manda no nome/telefone do pedido de entrega.
    v_name := v_address->>'name';
    v_phone := v_address->>'phone';
    v_delivery_fee := case
      when v_shop.free_shipping_above_cents is not null
       and greatest(v_subtotal - v_discount, 0)
           >= v_shop.free_shipping_above_cents then 0
      else v_shop.delivery_fee_cents end;
    v_estimate := coalesce(v_shop.delivery_estimate_text, '');
  elsif v_fulfillment = 'retirada'
        and coalesce(v_shop.delivery_enabled, false)
        and not coalesce(v_shop.pickup_enabled, false) then
    raise exception 'esta loja so entrega, informe o endereco';
  end if;
  insert into public.orders
    (shop_id, customer_user_id, customer_name, customer_phone, items,
     subtotal_cents, discount_cents, total_cents, promo_code,
     idempotency_key, order_fingerprint, fulfillment_type,
     delivery_fee_cents, delivery_address, delivery_estimate_text)
  values (p_shop, v_customer, v_name, v_phone,
          v_items, v_subtotal, v_discount,
          greatest(v_subtotal - v_discount, 0) + v_delivery_fee,
          v_promo_code,
          nullif(trim(coalesce(p_idempotency_key, '')), ''), v_fingerprint,
          v_fulfillment, v_delivery_fee, v_address, v_estimate)
  returning id into v_order;
  if v_promo_id is not null then
    insert into public.promo_uses
      (shop_id, promo_id, code, owner_name, kind, order_id,
       customer_user_id, customer_name, customer_phone, subtotal_cents,
       discount_cents, final_cents)
    values (p_shop, v_promo_id, v_promo_code, v_promo_owner, 'pedido',
            v_order, v_customer, v_name, v_phone,
            v_subtotal, v_discount, greatest(v_subtotal - v_discount, 0));
  end if;
  return v_order;
end;
$$;
revoke all on function public.create_catalog_order(
  uuid, jsonb, text, text, text, text, text, jsonb) from public;
grant execute on function public.create_catalog_order(
  uuid, jsonb, text, text, text, text, text, jsonb)
  to anon, authenticated;


-- PDF de clientes (migration 20261217093000)
-- PDF de clientes da empresa (17/12/2026, pedido do Lucas):
-- aba Clientes fica so com o botao de baixar PDF. A exportacao
-- devolve nome, e-mail, telefone, endereco do pedido de entrega
-- mais recente (quando existir, sem inventar) e CPF somente com
-- os 3 ultimos digitos. CPF completo nunca sai nesta RPC.
-- Trava igual a lista: dono da empresa ou Master, sessao com MFA
-- satisfeito (quem nao ativou duas etapas entra normal).
-- Inclui cliente cadastrado manualmente sem conta, para o PDF ter
-- todos os clientes da empresa; campos que nao existem vao vazios.
drop function if exists public.shop_account_customers_export(uuid, int, int);
create function public.shop_account_customers_export(
  p_shop uuid,
  p_limit int default 200,
  p_offset int default 0
)
returns table (
  customer_user_id uuid, name text, email text, phone text,
  address jsonb, cpf_last3 text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_limit int := least(200, greatest(1, coalesce(p_limit, 200)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not public.is_master() and p_shop is distinct from public.my_shop_id() then
    raise exception 'sem permissao';
  end if;
  return query
  with interacoes as (
    select a.customer_user_id as uid
      from public.appointments a
     where a.shop_id = p_shop and a.customer_user_id is not null
    union
    select o.customer_user_id
      from public.orders o
     where o.shop_id = p_shop and o.customer_user_id is not null
    union
    select c.customer_user_id
      from public.clients c
     where c.shop_id = p_shop and c.customer_user_id is not null
    union
    select l.customer_user_id
      from public.shop_customer_links l
     where l.shop_id = p_shop
  ),
  conta as (
    select i.uid as e_uid, i.uid::text as e_tie,
      coalesce(nullif(trim(cp.name), ''), nullif(trim(cl.name), ''), 'Cliente') as e_nome,
      coalesce(u.email, '') as e_email,
      coalesce(nullif(trim(cp.phone), ''), nullif(trim(cl.phone), ''), '') as e_telefone,
      (
        select o.delivery_address
          from public.orders o
         where o.shop_id = p_shop
           and o.customer_user_id = i.uid
           and o.delivery_address is not null
         order by o.created_at desc
         limit 1
      ) as e_endereco,
      case
        when regexp_replace(coalesce(cp.cpf, ''), '\D', '', 'g') ~ '^[0-9]{11}$'
          then right(regexp_replace(cp.cpf, '\D', '', 'g'), 3)
        else ''
      end as e_cpf_ultimos3
    from interacoes i
    join auth.users u on u.id = i.uid
    left join public.customer_profiles cp on cp.user_id = i.uid
    left join public.clients cl
      on cl.shop_id = p_shop and cl.customer_user_id = i.uid
  ),
  manual as (
    select null::uuid as e_uid, c.id::text as e_tie,
      coalesce(nullif(trim(c.name), ''), 'Cliente') as e_nome,
      ''::text as e_email,
      coalesce(trim(c.phone), '') as e_telefone,
      null::jsonb as e_endereco,
      ''::text as e_cpf_ultimos3
    from public.clients c
   where c.shop_id = p_shop and c.customer_user_id is null
     and not exists (
       select 1 from conta k
        where (c.email <> '' and lower(k.e_email) = lower(c.email))
           or (c.phone <> '' and regexp_replace(k.e_telefone, '\D', '', 'g')
               = regexp_replace(c.phone, '\D', '', 'g')
               and regexp_replace(c.phone, '\D', '', 'g') <> ''))
  ),
  todos as (
    select * from conta
    union all
    select * from manual
  )
  select todos.e_uid, todos.e_nome, todos.e_email, todos.e_telefone,
         todos.e_endereco, todos.e_cpf_ultimos3
    from todos
   order by lower(todos.e_nome) asc, todos.e_email asc,
            todos.e_telefone asc, todos.e_tie asc
   limit v_limit offset v_offset;
end;
$$;
revoke all on function public.shop_account_customers_export(uuid, int, int)
  from public, anon;
grant execute on function public.shop_account_customers_export(uuid, int, int)
  to authenticated;

notify pgrst, 'reload schema';


-- Profissional (migration 20261217100000)
-- Pagina do profissional (17/12/2026, pedido do Lucas):
-- login proprio e separado do dono. O dono cria o convite vinculado
-- a empresa; o profissional cria a propria conta com o mesmo e-mail,
-- aceita o convite e entra em /profissional.
-- Permissoes: cadastrar cliente, cobrar pedido/agendamento, mudar
-- quantidade (estoque) de produto, agendar/desmarcar, baixar PDF de
-- clientes (CPF so 3 ultimos), confirmar retirada, ver escala e agenda.
-- Sem acesso a configuracao da loja, assinatura ou financeiro do dono:
-- nenhuma policy nova abre shops/promo/clube/assinatura para ele, e as
-- escritas sensiveis passam por RPC que confere o vinculo ativo.

-- Papel novo no perfil.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('master', 'owner', 'customer', 'professional'));

-- Cliente cadastrado pelo profissional/dono: e-mail opcional, endereco
-- e CPF somente com os 3 ultimos digitos guardados. O CPF completo e
-- validado na RPC e nunca gravado nesta tabela.
alter table public.clients
  add column if not exists email text not null default '',
  add column if not exists address jsonb,
  add column if not exists cpf_last3 text not null default '';
alter table public.clients drop constraint if exists clients_email_format;
alter table public.clients add constraint clients_email_format
  check (email = '' or email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');
alter table public.clients drop constraint if exists clients_address_object;
alter table public.clients add constraint clients_address_object
  check (address is null or jsonb_typeof(address) = 'object');
alter table public.clients drop constraint if exists clients_cpf_last3_format;
alter table public.clients add constraint clients_cpf_last3_format
  check (cpf_last3 = '' or cpf_last3 ~ '^[0-9]{3}$');
-- Telefone deixa de ser obrigatorio no cadastro manual (nome basta);
-- duplicado continua barrado quando o telefone existe.
alter table public.clients alter column phone set default '';
alter table public.clients drop constraint if exists clients_shop_phone_key;
alter table public.clients drop constraint if exists clients_shop_id_phone_key;
create unique index if not exists clients_shop_phone_unique
  on public.clients (shop_id, phone) where phone <> '';
create unique index if not exists clients_shop_email_unique
  on public.clients (shop_id, lower(email)) where email <> '';

-- Links profissional/privacidade reservados tambem no banco.
do $$
declare v_name text;
begin
  select conname into v_name from pg_constraint
   where conrelid = 'public.shops'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%slug%master%'
   limit 1;
  if v_name is not null then
    execute format('alter table public.shops drop constraint %I', v_name);
  end if;
  alter table public.shops add constraint shops_slug_reserved_check
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      and slug not in ('master','admin','cliente','index','api','kora',
        'painel','empresa','entrar','loja','vitrine','vendas',
        'profissional','privacidade'));
exception when duplicate_object then null;
end $$;

-- Quantidade em estoque do produto. Nulo = quantidade nao controlada
-- (como era antes); zero = esgotado.
alter table public.products
  add column if not exists stock_qty int;
alter table public.products drop constraint if exists products_stock_qty_range;
alter table public.products add constraint products_stock_qty_range
  check (stock_qty is null or stock_qty between 0 and 1000000);

-- Vinculo profissional <-> empresa. Convite guarda so o hash do token;
-- o token limpo aparece uma unica vez para o dono mandar ao profissional.
create table if not exists public.shop_professionals (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  barber_id uuid,
  name text not null check (char_length(trim(name)) between 2 and 80),
  email text not null
    check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  status text not null default 'invited'
    check (status in ('invited', 'active', 'disabled')),
  invite_token_hash text not null default '',
  invite_expires_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, shop_id),
  foreign key (barber_id, shop_id)
    references public.barbers(id, shop_id) on delete set null (barber_id)
);
create unique index if not exists shop_professionals_shop_email_unique
  on public.shop_professionals (shop_id, lower(email));
create unique index if not exists shop_professionals_shop_user_unique
  on public.shop_professionals (shop_id, user_id)
  where user_id is not null;
create index if not exists shop_professionals_user_idx
  on public.shop_professionals (user_id, status);

-- Escala de trabalho do profissional (o dono monta, ele so ve).
create table if not exists public.professional_shifts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  professional_id uuid not null,
  weekday int not null check (weekday between 0 and 6),
  open time,
  close time,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (professional_id, weekday),
  check ((open is null and close is null)
      or (open is not null and close is not null and open < close)),
  foreign key (professional_id, shop_id)
    references public.shop_professionals(id, shop_id) on delete cascade
);

alter table public.shop_professionals enable row level security;
alter table public.professional_shifts enable row level security;

-- Profissional ativo nesta empresa? Mesma regra de MFA do dono:
-- quem ativou duas etapas so passa com sessao forte.
create or replace function public.is_shop_professional(p_shop uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select public.mfa_satisfied() and exists (
    select 1
      from public.shop_professionals sp
      join public.shops s on s.id = sp.shop_id
     where sp.shop_id = p_shop
       and sp.user_id = auth.uid()
       and sp.status = 'active'
       and public.subscription_allows(
             s.subscription_status, s.trial_ends_at, s.active)
  );
$$;
revoke all on function public.is_shop_professional(uuid) from public, anon;
grant execute on function public.is_shop_professional(uuid) to authenticated;

-- Dono/Master gerencia convites e escala; profissional le o proprio
-- vinculo e a propria escala. Ninguem escreve direto como profissional.
drop policy if exists owner_all on public.shop_professionals;
create policy owner_all on public.shop_professionals
  for all to authenticated
  using (shop_id = public.my_shop_id())
  with check (shop_id = public.my_shop_id());
drop policy if exists master_all on public.shop_professionals;
create policy master_all on public.shop_professionals
  for all to authenticated
  using (public.is_master()) with check (public.is_master());
drop policy if exists professional_own on public.shop_professionals;
create policy professional_own on public.shop_professionals
  for select to authenticated
  using (user_id = auth.uid() and public.mfa_satisfied());
drop policy if exists owner_all on public.professional_shifts;
create policy owner_all on public.professional_shifts
  for all to authenticated
  using (shop_id = public.my_shop_id())
  with check (shop_id = public.my_shop_id());
drop policy if exists master_all on public.professional_shifts;
create policy master_all on public.professional_shifts
  for all to authenticated
  using (public.is_master()) with check (public.is_master());
drop policy if exists professional_own on public.professional_shifts;
create policy professional_own on public.professional_shifts
  for select to authenticated
  using (public.is_shop_professional(shop_id) and exists (
    select 1 from public.shop_professionals sp
     where sp.id = professional_id and sp.user_id = auth.uid()));

-- Leitura operacional da propria empresa. Escrita continua por RPC.
drop policy if exists professional_read on public.barbers;
create policy professional_read on public.barbers
  for select to authenticated
  using (public.is_shop_professional(shop_id));
drop policy if exists professional_read on public.services;
create policy professional_read on public.services
  for select to authenticated
  using (public.is_shop_professional(shop_id));
drop policy if exists professional_read on public.products;
create policy professional_read on public.products
  for select to authenticated
  using (public.is_shop_professional(shop_id));
drop policy if exists professional_read on public.hours;
create policy professional_read on public.hours
  for select to authenticated
  using (public.is_shop_professional(shop_id));
drop policy if exists professional_read on public.blocks;
create policy professional_read on public.blocks
  for select to authenticated
  using (public.is_shop_professional(shop_id));
drop policy if exists professional_read on public.clients;
create policy professional_read on public.clients
  for select to authenticated
  using (public.is_shop_professional(shop_id));
drop policy if exists professional_read on public.appointments;
create policy professional_read on public.appointments
  for select to authenticated
  using (public.is_shop_professional(shop_id));
drop policy if exists professional_read on public.appointment_products;
create policy professional_read on public.appointment_products
  for select to authenticated
  using (public.is_shop_professional(shop_id));
drop policy if exists professional_read on public.orders;
create policy professional_read on public.orders
  for select to authenticated
  using (public.is_shop_professional(shop_id));
-- Cobranca de pedido/agendamento ele ve; assinatura da Kora, nao.
drop policy if exists professional_read on public.payment_charges;
create policy professional_read on public.payment_charges
  for select to authenticated
  using (kind in ('order', 'appointment')
         and public.is_shop_professional(shop_id));

grant select, insert, update, delete
  on public.shop_professionals, public.professional_shifts
  to authenticated;

-- Profissional tambem continua podendo ser cliente da vitrine com a
-- mesma conta: o vinculo ativo e que libera a pagina dele, sem apagar
-- pedidos/agendamentos proprios de cliente.
create or replace function public.is_customer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
     where user_id = auth.uid()
       and role in ('customer', 'professional')
  );
$$;

-- Dono nao forja vinculo direto na tabela: convite/aceite passam pelas
-- RPCs (que ligam a trava interna); direto so desativar/reativar quem
-- ja aceitou e ajustar nome/profissional da agenda.
create or replace function public.guard_shop_professional_update()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master()
     and coalesce(current_setting('kora.professional_flow', true), '') <> '1'
     and (new.shop_id is distinct from old.shop_id
       or new.user_id is distinct from old.user_id
       or new.email is distinct from old.email
       or new.invite_token_hash is distinct from old.invite_token_hash
       or new.invite_expires_at is distinct from old.invite_expires_at
       or (new.status is distinct from old.status
           and not (old.user_id is not null
                    and new.status in ('active', 'disabled'))
               or (old.status = 'invited' and new.status = 'disabled'
                   and new.invite_token_hash = ''))) then
    raise exception 'convite e aceite de profissional passam pelo fluxo da Kora';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_shop_professional_update
  on public.shop_professionals;
create trigger guard_shop_professional_update
  before update on public.shop_professionals
  for each row execute function public.guard_shop_professional_update();
create or replace function public.guard_shop_professional_insert()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master()
     and coalesce(current_setting('kora.professional_flow', true), '') <> '1' then
    raise exception 'convite de profissional passa pelo fluxo da Kora';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_shop_professional_insert
  on public.shop_professionals;
create trigger guard_shop_professional_insert
  before insert on public.shop_professionals
  for each row execute function public.guard_shop_professional_insert();
grant select, insert, update, delete
  on public.shop_professionals, public.professional_shifts
  to service_role;

-- Dono cria (ou renova) o convite. Devolve o token limpo uma vez;
-- no banco fica so o hash. Convite vale 7 dias.
drop function if exists public.owner_create_professional_invite(uuid, text, text, uuid);
create function public.owner_create_professional_invite(
  p_shop uuid, p_name text, p_email text, p_barber uuid default null
) returns table (
  professional_id uuid, name text, email text, status text,
  invite_token text, invite_expires_at timestamptz
)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_name text := left(trim(coalesce(p_name, '')), 80);
  v_email text := lower(trim(coalesce(p_email, '')));
  v_token text;
  v_row public.shop_professionals%rowtype;
begin
  if auth.uid() is null or not public.mfa_satisfied()
     or (not public.is_master()
         and p_shop is distinct from public.my_shop_id()) then
    raise exception 'sem permissao';
  end if;
  if char_length(v_name) < 2 then
    raise exception 'digite o nome do profissional';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'digite um e-mail valido do profissional';
  end if;
  if p_barber is not null and not exists (
    select 1 from public.barbers b
     where b.id = p_barber and b.shop_id = p_shop) then
    raise exception 'profissional da agenda nao encontrado nesta empresa';
  end if;
  select * into v_row from public.shop_professionals sp
   where sp.shop_id = p_shop and lower(sp.email) = v_email;
  if v_row.id is not null and v_row.status = 'active' then
    raise exception 'esse profissional ja tem acesso ativo nesta empresa';
  end if;
  if exists (
    select 1 from auth.users u
    join public.profiles pr on pr.user_id = u.id
     where lower(u.email) = v_email and pr.role in ('owner', 'master')
  ) then
    raise exception 'use um e-mail separado do dono para o profissional';
  end if;
  perform set_config('kora.professional_flow', '1', true);
  v_token := replace(gen_random_uuid()::text, '-', '')
          || replace(gen_random_uuid()::text, '-', '');
  if v_row.id is null then
    insert into public.shop_professionals
      (shop_id, barber_id, name, email, status, invite_token_hash,
       invite_expires_at, created_by)
    values (p_shop, p_barber, v_name, v_email, 'invited',
      encode(sha256(v_token::bytea), 'hex'),
      now() + interval '7 days', auth.uid())
    returning * into v_row;
  else
    update public.shop_professionals
       set barber_id = p_barber, name = v_name, status = 'invited',
           user_id = null,
           invite_token_hash = encode(sha256(v_token::bytea), 'hex'),
           invite_expires_at = now() + interval '7 days',
           created_by = auth.uid(), updated_at = now()
     where id = v_row.id
    returning * into v_row;
  end if;
  return query select v_row.id, v_row.name, v_row.email, v_row.status,
                      v_token, v_row.invite_expires_at;
end;
$$;
revoke all on function public.owner_create_professional_invite(uuid, text, text, uuid)
  from public, anon;
grant execute on function public.owner_create_professional_invite(uuid, text, text, uuid)
  to authenticated;

-- Profissional aceita o convite com a conta dele. O e-mail da conta
-- precisa ser o mesmo do convite; dono/Master nao vira profissional.
drop function if exists public.accept_professional_invite(text);
create function public.accept_professional_invite(p_token text)
returns table (shop_id uuid, shop_name text, professional_id uuid)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_token text := trim(coalesce(p_token, ''));
  v_email text;
  v_role text;
  v_row public.shop_professionals%rowtype;
begin
  if auth.uid() is null or v_token = '' then
    raise exception 'convite invalido';
  end if;
  select lower(u.email) into v_email from auth.users u
   where u.id = auth.uid() and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'confirme o e-mail da conta e abra o link do convite de novo';
  end if;
  select role into v_role from public.profiles where user_id = auth.uid();
  if v_role in ('owner', 'master') then
    raise exception 'entre com a conta do profissional, separada da conta do dono';
  end if;
  select * into v_row from public.shop_professionals sp
   where sp.invite_token_hash = encode(sha256(v_token::bytea), 'hex')
     and sp.status = 'invited'
   for update;
  if v_row.id is null then
    raise exception 'convite invalido ou ja usado';
  end if;
  if v_row.invite_expires_at is null or v_row.invite_expires_at < now() then
    raise exception 'convite vencido, peca um novo para o dono';
  end if;
  if lower(v_row.email) is distinct from v_email then
    raise exception 'este convite e para outro e-mail';
  end if;
  perform set_config('kora.professional_flow', '1', true);
  update public.shop_professionals
     set user_id = auth.uid(), status = 'active',
         invite_token_hash = '', invite_expires_at = null,
         updated_at = now()
   where id = v_row.id;
  insert into public.profiles (user_id, role)
  values (auth.uid(), 'professional')
  on conflict (user_id) do update set role = 'professional'
    where public.profiles.role in ('customer', 'professional');
  return query
    select v_row.shop_id, s.name, v_row.id
      from public.shops s where s.id = v_row.shop_id;
end;
$$;
revoke all on function public.accept_professional_invite(text)
  from public, anon;
grant execute on function public.accept_professional_invite(text)
  to authenticated;

-- Dono cancela convite pendente: link morre na hora.
drop function if exists public.owner_cancel_professional_invite(uuid, uuid);
create function public.owner_cancel_professional_invite(
  p_shop uuid, p_professional uuid
) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  if auth.uid() is null or not public.mfa_satisfied()
     or (not public.is_master()
         and p_shop is distinct from public.my_shop_id()) then
    raise exception 'sem permissao';
  end if;
  perform set_config('kora.professional_flow', '1', true);
  update public.shop_professionals
     set status = 'disabled', invite_token_hash = '',
         invite_expires_at = null, updated_at = now()
   where id = p_professional and shop_id = p_shop
     and status = 'invited';
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'convite nao encontrado ou ja aceito';
  end if;
  return true;
end;
$$;
revoke all on function public.owner_cancel_professional_invite(uuid, uuid)
  from public, anon;
grant execute on function public.owner_cancel_professional_invite(uuid, uuid)
  to authenticated;

-- Contexto seguro da pagina: empresa, vinculo e so o necessario para
-- cobrar (Pix direto ligado e pagamento pelo site liberado). Nada de
-- assinatura, mensalidade ou configuracao da loja.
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
           s.payment_enabled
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

-- Cadastrar cliente na empresa: nome obrigatorio; e-mail, telefone,
-- CPF e endereco opcionais. CPF valido vira so os 3 ultimos digitos.
drop function if exists public.professional_register_client(uuid, text, text, text, text, jsonb);
create function public.professional_register_client(
  p_shop uuid, p_name text, p_email text default '',
  p_phone text default '', p_cpf text default '',
  p_address jsonb default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_name text := left(trim(coalesce(p_name, '')), 80);
  v_email text := lower(trim(coalesce(p_email, '')));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_address jsonb;
  v_id uuid;
  v_by_phone uuid;
  v_by_email uuid;
  v_account uuid;
  v_existing public.clients%rowtype;
begin
  if not public.is_shop_professional(p_shop) then
    raise exception 'sem permissao';
  end if;
  if char_length(v_name) < 2 then
    raise exception 'digite o nome do cliente';
  end if;
  if v_email <> ''
     and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'digite um e-mail valido ou deixe em branco';
  end if;
  if v_phone <> '' and length(v_phone) not between 10 and 13 then
    raise exception 'telefone invalido: confira o DDD e o numero';
  end if;
  if v_cpf <> '' and not public.valid_cpf(v_cpf) then
    raise exception 'CPF invalido: confira os numeros ou deixe em branco';
  end if;
  if p_address is not null and jsonb_typeof(p_address) = 'object' then
    v_address := jsonb_build_object(
      'cep', left(regexp_replace(coalesce(p_address->>'cep', ''), '\D', '', 'g'), 8),
      'street', left(trim(coalesce(p_address->>'street', '')), 120),
      'number', left(trim(coalesce(p_address->>'number', '')), 20),
      'neighborhood', left(trim(coalesce(p_address->>'neighborhood', '')), 80),
      'city', left(trim(coalesce(p_address->>'city', '')), 80),
      'uf', upper(left(trim(coalesce(p_address->>'uf', '')), 2)),
      'complement', left(trim(coalesce(p_address->>'complement', '')), 80),
      'reference', left(trim(coalesce(p_address->>'reference', '')), 160));
    if coalesce(v_address->>'cep', '') <> ''
       and length(v_address->>'cep') <> 8 then
      raise exception 'CEP invalido: confira os 8 numeros ou deixe em branco';
    end if;
    if coalesce(v_address->>'uf', '') <> ''
       and v_address->>'uf' not in ('AC','AL','AP','AM','BA','CE','DF',
         'ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ',
         'RN','RS','RO','RR','SC','SP','SE','TO') then
      raise exception 'UF invalida: confira a sigla do estado';
    end if;
    if not exists (select 1 from jsonb_each_text(v_address)
                    where value <> '') then
      v_address := null;
    end if;
  end if;
  begin
    select id into v_by_phone from public.clients c
     where c.shop_id = p_shop and v_phone <> ''
       and regexp_replace(c.phone, '\D', '', 'g') = v_phone limit 1;
    select id into v_by_email from public.clients c
     where c.shop_id = p_shop and v_email <> ''
       and lower(c.email) = v_email limit 1;
    if v_by_phone is not null and v_by_email is not null
       and v_by_phone <> v_by_email then
      raise exception 'telefone e e-mail sao de clientes diferentes: confira os dados';
    end if;
    v_id := coalesce(v_by_phone, v_by_email);
    if v_email <> '' then
      select u.id into v_account from auth.users u
       where lower(u.email) = v_email limit 1;
    end if;
    perform set_config('kora.professional_flow', '1', true);
    if v_id is null then
      insert into public.clients
        (shop_id, name, email, phone, address, cpf_last3, customer_user_id)
      values (p_shop, v_name, v_email, v_phone, v_address,
        case when v_cpf = '' then '' else right(v_cpf, 3) end, v_account)
      returning id into v_id;
    else
      select * into v_existing from public.clients where id = v_id;
      if v_existing.customer_user_id is not null then
        -- Cliente com conta: so completa o que falta, nunca sobrescreve.
        update public.clients
           set email = case when email = '' then v_email else email end,
               phone = case when phone = '' then v_phone else phone end,
               address = coalesce(address, v_address),
               cpf_last3 = case when cpf_last3 = '' and v_cpf <> ''
                                then right(v_cpf, 3) else cpf_last3 end
         where id = v_id;
      else
        update public.clients
           set name = v_name,
               email = case when v_email <> '' then v_email else email end,
               phone = case when v_phone <> '' then v_phone else phone end,
               address = coalesce(v_address, address),
               cpf_last3 = case when v_cpf <> '' then right(v_cpf, 3)
                                else cpf_last3 end,
               customer_user_id = coalesce(customer_user_id, v_account)
         where id = v_id;
      end if;
    end if;
  end;
  return v_id;
end;
$$;
revoke all on function public.professional_register_client(uuid, text, text, text, text, jsonb)
  from public, anon;
grant execute on function public.professional_register_client(uuid, text, text, text, text, jsonb)
  to authenticated;

-- Mudar quantidade em estoque. Zero marca esgotado; voltar acima de
-- zero marca disponivel. Nulo tira o controle de quantidade.
drop function if exists public.professional_set_product_stock(uuid, uuid, int);
create function public.professional_set_product_stock(
  p_shop uuid, p_product uuid, p_qty int
) returns table (product_id uuid, stock_qty int, available boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_shop_professional(p_shop) then
    raise exception 'sem permissao';
  end if;
  if p_qty is not null and p_qty not between 0 and 1000000 then
    raise exception 'quantidade invalida';
  end if;
  return query
    update public.products pr
       set stock_qty = p_qty,
           available = case when p_qty is not null then p_qty > 0
                            when pr.stock_qty = 0 then true
                            else pr.available end
     where pr.id = p_product and pr.shop_id = p_shop
    returning pr.id, pr.stock_qty, pr.available;
  if not found then
    raise exception 'produto nao encontrado nesta empresa';
  end if;
end;
$$;
revoke all on function public.professional_set_product_stock(uuid, uuid, int)
  from public, anon;
grant execute on function public.professional_set_product_stock(uuid, uuid, int)
  to authenticated;

-- Agendar pela pagina do profissional, para cliente cadastrado na
-- empresa. Preco vem do cadastro; horario confere funcionamento,
-- bloqueio e sobreposicao (constraint do banco tambem barra).
drop function if exists public.professional_book_appointment(uuid, uuid, uuid, uuid, date, time, jsonb);
create function public.professional_book_appointment(
  p_shop uuid, p_client uuid, p_barber uuid, p_service uuid,
  p_date date, p_time time, p_products jsonb default '[]'::jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_duration int;
  v_service_cents int;
  v_products_total int := 0;
  v_base int := 0;
  v_appt uuid;
  v_open time;
  v_close time;
  v_item jsonb;
  v_tz text := coalesce((select timezone from public.shops where id = p_shop),
                        'America/Sao_Paulo');
begin
  if not public.is_shop_professional(p_shop) then
    raise exception 'sem permissao';
  end if;
  select customer_user_id into v_customer from public.clients c
   where c.id = p_client and c.shop_id = p_shop;
  if not found then
    raise exception 'cliente nao encontrado nesta empresa';
  end if;
  if not exists (select 1 from public.barbers b
                  where b.id = p_barber and b.shop_id = p_shop and b.active) then
    raise exception 'profissional nao encontrado nesta empresa';
  end if;
  select duration_min, case when price_from then null else price_cents end
    into v_duration, v_service_cents
    from public.services
   where id = p_service and shop_id = p_shop and active;
  if v_duration is null then
    raise exception 'servico nao encontrado nesta empresa';
  end if;
  if p_date is null or p_time is null
     or (p_date + p_time) <= (now() at time zone v_tz)
     or p_date > (now() at time zone v_tz)::date + 92 then
    raise exception 'horario indisponivel';
  end if;
  select open, close into v_open, v_close
    from public.hours
   where shop_id = p_shop
     and weekday = extract(dow from p_date)::int;
  if v_open is null or v_close is null
     or p_time < v_open
     or p_time + make_interval(mins => v_duration) > v_close
     or extract(epoch from (p_time - v_open))::int % 1800 <> 0 then
    raise exception 'horario indisponivel';
  end if;
  if exists (select 1 from public.blocks
              where shop_id = p_shop and date = p_date
                and (barber_id is null or barber_id = p_barber)
                and from_time < p_time + make_interval(mins => v_duration)
                and p_time < to_time) then
    raise exception 'horario indisponivel';
  end if;
  if p_products is not null and jsonb_typeof(p_products) = 'array' then
    for v_item in select value from jsonb_array_elements(p_products) loop
      if coalesce(v_item->>'qty', '1') !~ '^(10|[1-9])$' then
        raise exception 'quantidade invalida: escolha de 1 a 10 por item';
      end if;
    end loop;
    select coalesce(sum(line_total), 0) into v_products_total from (
      select pr.price_cents * least(10, sum(
               least(10, greatest(1, coalesce((item->>'qty')::int, 1))))) as line_total
        from jsonb_array_elements(p_products) as item
        join public.products pr
          on pr.id = coalesce(item->>'productId', item->>'product_id')::uuid
         and pr.shop_id = p_shop and pr.available
       group by pr.id, pr.price_cents,
         case when jsonb_array_length(pr.sizes) = 0 then ''
              when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                then item->>'size' else pr.sizes->>0 end
    ) lines;
  end if;
  v_base := coalesce(v_service_cents, 0) + v_products_total;
  insert into public.appointments
    (shop_id, barber_id, service_id, client_id, customer_user_id,
     date, time, duration_min, subtotal_cents, discount_cents,
     final_total_cents)
  values (p_shop, p_barber, p_service, p_client, v_customer,
          p_date, p_time, v_duration, v_base, 0,
          case when v_service_cents is null then null else v_base end)
  returning id into v_appt;
  if p_products is not null and jsonb_typeof(p_products) = 'array' then
    insert into public.appointment_products
      (appointment_id, shop_id, product_id, name, size, qty,
       price_cents, subtotal_cents)
    select v_appt, p_shop, pr.id, pr.name,
           case when jsonb_array_length(pr.sizes) = 0 then ''
                when pr.sizes @> to_jsonb(coalesce(item->>'size', ''))
                  then item->>'size'
                else pr.sizes->>0 end,
           least(10, greatest(1, coalesce((item->>'qty')::int, 1))),
           pr.price_cents,
           pr.price_cents * least(10, greatest(1, coalesce((item->>'qty')::int, 1)))
      from jsonb_array_elements(p_products) as item
      join public.products pr
        on pr.id = coalesce(item->>'productId', item->>'product_id')::uuid
       and pr.shop_id = p_shop and pr.available
    on conflict (appointment_id, product_id, size) do update
       set qty = least(10, public.appointment_products.qty + excluded.qty),
           subtotal_cents = public.appointment_products.price_cents
             * least(10, public.appointment_products.qty + excluded.qty);
  end if;
  return v_appt;
end;
$$;
revoke all on function public.professional_book_appointment(uuid, uuid, uuid, uuid, date, time, jsonb)
  from public, anon;
grant execute on function public.professional_book_appointment(uuid, uuid, uuid, uuid, date, time, jsonb)
  to authenticated;

-- Desmarcar horario da propria empresa.
drop function if exists public.professional_cancel_appointment(uuid, uuid);
create function public.professional_cancel_appointment(
  p_shop uuid, p_appointment uuid
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  if not public.is_shop_professional(p_shop) then
    raise exception 'sem permissao';
  end if;
  if exists (select 1 from public.appointments a
              where a.id = p_appointment and a.shop_id = p_shop
                and a.payment_status = 'pago') then
    raise exception 'horario ja pago: desmarcar precisa do dono (estorno)';
  end if;
  if exists (select 1 from public.appointments a
              join public.shops s on s.id = a.shop_id
             where a.id = p_appointment and a.shop_id = p_shop
               and (a.date + a.time) <= (now() at time zone s.timezone)) then
    raise exception 'esse horario ja passou';
  end if;
  update public.appointments
     set status = 'cancelado'
   where id = p_appointment and shop_id = p_shop
     and status = 'confirmado';
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'agendamento nao encontrado ou ja cancelado';
  end if;
  return true;
end;
$$;
revoke all on function public.professional_cancel_appointment(uuid, uuid)
  from public, anon;
grant execute on function public.professional_cancel_appointment(uuid, uuid)
  to authenticated;

-- Retirada confirmada pode fechar o pedido direto (recebido/preparando
-- -> entregue): quem retirou na loja nao passa por "enviado". Entrega
-- continua avancando uma etapa por vez.
create or replace function public.guard_order_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_steps text[] := array['recebido','preparando','enviado','entregue'];
begin
  if auth.uid() is not null and not public.is_master() and (
       new.shop_id is distinct from old.shop_id
    or new.customer_user_id is distinct from old.customer_user_id
    or new.customer_name is distinct from old.customer_name
    or new.customer_phone is distinct from old.customer_phone
    or new.items is distinct from old.items
    or new.subtotal_cents is distinct from old.subtotal_cents
    or new.discount_cents is distinct from old.discount_cents
    or new.total_cents is distinct from old.total_cents
    or new.promo_code is distinct from old.promo_code
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'pedido so muda de status';
  end if;
  if new.status is distinct from old.status then
    if not (coalesce(old.fulfillment_type, '') = 'retirada'
            and new.status = 'entregue'
            and old.status in ('recebido', 'preparando', 'enviado'))
       and array_position(v_steps, new.status)
           <> array_position(v_steps, old.status) + 1 then
      raise exception 'status do pedido so avanca uma etapa por vez';
    end if;
    new.status_updated_at := now();
    if new.status = 'enviado' and new.shipped_at is null then
      new.shipped_at := now();
    end if;
  end if;
  return new;
end;
$$;

-- Confirmar retirada: so pedido de retirada ainda nao entregue.
drop function if exists public.professional_confirm_pickup(uuid, uuid);
create function public.professional_confirm_pickup(
  p_shop uuid, p_order uuid
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  if not public.is_shop_professional(p_shop) then
    raise exception 'sem permissao';
  end if;
  update public.orders
     set status = 'entregue', status_updated_at = now()
   where id = p_order and shop_id = p_shop
     and fulfillment_type = 'retirada'
     and status in ('recebido', 'preparando', 'enviado');
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'pedido de retirada nao encontrado ou ja entregue';
  end if;
  return true;
end;
$$;
revoke all on function public.professional_confirm_pickup(uuid, uuid)
  from public, anon;
grant execute on function public.professional_confirm_pickup(uuid, uuid)
  to authenticated;

-- PDF de clientes tambem para o profissional ativo da empresa, com
-- os dados do cadastro manual (e-mail, endereco, CPF 3 ultimos).
drop function if exists public.shop_account_customers_export(uuid, int, int);
create function public.shop_account_customers_export(
  p_shop uuid,
  p_limit int default 200,
  p_offset int default 0
)
returns table (
  customer_user_id uuid, name text, email text, phone text,
  address jsonb, cpf_last3 text
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_limit int := least(200, greatest(1, coalesce(p_limit, 200)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
begin
  if auth.uid() is null or not public.mfa_satisfied() then
    raise exception 'sem permissao';
  end if;
  if not public.is_master()
     and p_shop is distinct from public.my_shop_id()
     and not public.is_shop_professional(p_shop) then
    raise exception 'sem permissao';
  end if;
  return query
  with interacoes as (
    select a.customer_user_id as uid
      from public.appointments a
     where a.shop_id = p_shop and a.customer_user_id is not null
    union
    select o.customer_user_id
      from public.orders o
     where o.shop_id = p_shop and o.customer_user_id is not null
    union
    select c.customer_user_id
      from public.clients c
     where c.shop_id = p_shop and c.customer_user_id is not null
    union
    select l.customer_user_id
      from public.shop_customer_links l
     where l.shop_id = p_shop
  ),
  conta as (
    select i.uid as e_uid,
      coalesce(nullif(trim(cp.name), ''), nullif(trim(cl.name), ''), 'Cliente') as e_nome,
      coalesce(nullif(trim(cl.email), ''), u.email, '') as e_email,
      coalesce(nullif(trim(cp.phone), ''), nullif(trim(cl.phone), ''), '') as e_telefone,
      coalesce(cl.address, (
        select o.delivery_address
          from public.orders o
         where o.shop_id = p_shop
           and o.customer_user_id = i.uid
           and o.delivery_address is not null
         order by o.created_at desc
         limit 1
      )) as e_endereco,
      case
        when regexp_replace(coalesce(cp.cpf, ''), '\D', '', 'g') ~ '^[0-9]{11}$'
          then right(regexp_replace(cp.cpf, '\D', '', 'g'), 3)
        else coalesce(cl.cpf_last3, '')
      end as e_cpf_ultimos3
    from interacoes i
    join auth.users u on u.id = i.uid
    left join public.customer_profiles cp on cp.user_id = i.uid
    left join public.clients cl
      on cl.shop_id = p_shop and cl.customer_user_id = i.uid
  ),
  manual as (
    select null::uuid as e_uid,
      coalesce(nullif(trim(c.name), ''), 'Cliente') as e_nome,
      coalesce(trim(c.email), '') as e_email,
      coalesce(trim(c.phone), '') as e_telefone,
      c.address as e_endereco,
      coalesce(c.cpf_last3, '') as e_cpf_ultimos3
    from public.clients c
   where c.shop_id = p_shop and c.customer_user_id is null
  ),
  todos as (
    select * from conta
    union all
    select * from manual
  )
  select todos.e_uid, todos.e_nome, todos.e_email, todos.e_telefone,
         todos.e_endereco, todos.e_cpf_ultimos3
    from todos
   order by lower(todos.e_nome) asc, todos.e_email asc,
            todos.e_telefone asc, todos.e_uid asc nulls last
   limit v_limit offset v_offset;
end;
$$;
revoke all on function public.shop_account_customers_export(uuid, int, int)
  from public, anon;
grant execute on function public.shop_account_customers_export(uuid, int, int)
  to authenticated;

-- Cadastro do profissional pode vincular a conta existente pelo e-mail
-- (trava interna da RPC); painel do dono continua sem editar vinculo.
create or replace function public.guard_client_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master()
     and coalesce(current_setting('kora.professional_flow', true), '') <> '1'
     and new.customer_user_id is distinct from old.customer_user_id then
    raise exception 'vinculo com conta de cliente nao e editavel pelo painel';
  end if;
  return new;
end;
$$;
create or replace function public.guard_client_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master()
     and coalesce(current_setting('kora.professional_flow', true), '') <> '1'
     and new.customer_user_id is not null then
    raise exception 'cadastro manual nasce sem conta vinculada';
  end if;
  return new;
end;
$$;


notify pgrst, 'reload schema';
