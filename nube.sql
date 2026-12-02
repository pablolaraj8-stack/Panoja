-- Panoja: guardar tus datos en Supabase para que el widget y otros dispositivos los lean.
-- Ejecutar una sola vez en Supabase → SQL Editor → New query → Run.
-- Nadie puede leer la tabla directamente: solo con las dos funciones y tu clave secreta (32+ caracteres).

create table if not exists public.panoja (
  token text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.panoja enable row level security;
revoke all on public.panoja from anon, authenticated;

create or replace function public.panoja_get(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select data from public.panoja where token = p_token and length(p_token) >= 32;
$$;

create or replace function public.panoja_set(p_token text, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or length(p_token) < 32 then raise exception 'clave no válida'; end if;
  if pg_column_size(p_data) > 500000 then raise exception 'datos demasiado grandes'; end if;
  insert into public.panoja (token, data, updated_at) values (p_token, p_data, now())
  on conflict (token) do update set data = excluded.data, updated_at = now();
end;
$$;

revoke all on function public.panoja_get(text), public.panoja_set(text, jsonb) from public;
grant execute on function public.panoja_get(text), public.panoja_set(text, jsonb) to anon, authenticated;
