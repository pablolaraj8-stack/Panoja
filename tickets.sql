-- Panoja: fotos de tickets y justificantes de tus ventas (para Hacienda).
-- Ejecutar una sola vez en Supabase → SQL Editor → New query → Run.
-- Igual que tus datos: nadie puede leer la tabla directamente, solo estas funciones con tu clave secreta.

create table if not exists public.panoja_tickets (
  token text not null,
  id text not null,
  data text not null,            -- imagen comprimida (data:image/jpeg;base64,…)
  creado timestamptz not null default now(),
  primary key (token, id)
);
alter table public.panoja_tickets enable row level security;
revoke all on public.panoja_tickets from anon, authenticated;

create or replace function public.panoja_ticket_set(p_token text, p_id text, p_data text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or length(p_token) < 32 then raise exception 'clave no válida'; end if;
  if not exists (select 1 from public.panoja where token = p_token) then raise exception 'clave no encontrada'; end if;
  if p_data is null or p_data not like 'data:image/%' or length(p_data) > 2500000 then raise exception 'imagen no válida o demasiado grande'; end if;
  if (select count(*) from public.panoja_tickets where token = p_token) >= 2000 then raise exception 'demasiados tickets'; end if;
  insert into public.panoja_tickets (token, id, data) values (p_token, p_id, p_data)
  on conflict (token, id) do update set data = excluded.data;
end;
$$;

create or replace function public.panoja_ticket_get(p_token text, p_id text)
returns text language sql stable security definer set search_path = public as $$
  select data from public.panoja_tickets where token = p_token and id = p_id and length(p_token) >= 32;
$$;

create or replace function public.panoja_ticket_del(p_token text, p_id text)
returns void language sql security definer set search_path = public as $$
  delete from public.panoja_tickets where token = p_token and id = p_id and length(p_token) >= 32;
$$;

revoke all on function public.panoja_ticket_set(text, text, text), public.panoja_ticket_get(text, text), public.panoja_ticket_del(text, text) from public;
grant execute on function public.panoja_ticket_set(text, text, text), public.panoja_ticket_get(text, text), public.panoja_ticket_del(text, text) to anon, authenticated;
