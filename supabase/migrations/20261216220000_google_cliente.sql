-- Entrar com Google (16/12/2026): nome do Google (full_name) no perfil.
create or replace function public.handle_new_customer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id) do nothing;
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
