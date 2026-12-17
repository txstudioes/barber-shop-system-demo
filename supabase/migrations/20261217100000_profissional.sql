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
  v_customer uuid;
  v_wanted int := 0;
  v_found int := 0;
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
exception when exclusion_violation then
  raise exception 'horario indisponivel: ja existe agendamento nesse horario';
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
    select i.uid as e_uid, i.uid::text as e_tie,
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
    select null::uuid as e_uid, c.id::text as e_tie,
      coalesce(nullif(trim(c.name), ''), 'Cliente') as e_nome,
      coalesce(trim(c.email), '') as e_email,
      coalesce(trim(c.phone), '') as e_telefone,
      c.address as e_endereco,
      coalesce(c.cpf_last3, '') as e_cpf_ultimos3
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
