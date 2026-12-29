-- Dinero: datos que llegan de fuera (saldo de Kraken y Ledger).
-- Las funciones de banco y Apple Pay son de cuando la app leía Revolut; ya no se usan.
-- Van en una tabla aparte para que la app nunca los pueda pisar al guardar.
-- Ejecutar una vez en Supabase → SQL Editor → Run. Se puede volver a ejecutar sin problema.

create table if not exists public.panoja_extra (
  token text primary key,
  banco jsonb not null default '{}'::jsonb,
  mov jsonb not null default '[]'::jsonb,
  ms bigint not null default 0
);
alter table public.panoja_extra enable row level security;
revoke all on public.panoja_extra from anon, authenticated;

-- Lo que lee la app y el widget: tus datos + lo de fuera (banco y apuntes externos)
create or replace function public.panoja_get(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when e.token is null then p.data
         else p.data || jsonb_build_object(
           'banco', e.banco - 'state' - 'code' - 'session_id',
           'externos', e.mov,
           'actualizado', greatest(coalesce((p.data->>'actualizado')::bigint, 0), e.ms)) end
    from public.panoja p left join public.panoja_extra e on e.token = p.token
   where p.token = p_token and length(p_token) >= 32;
$$;

-- La app guarda sus datos; lo de fuera nunca se guarda aquí
create or replace function public.panoja_set(p_token text, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or length(p_token) < 32 then raise exception 'clave no válida'; end if;
  if pg_column_size(p_data) > 500000 then raise exception 'datos demasiado grandes'; end if;
  insert into public.panoja (token, data, updated_at) values (p_token, p_data - 'banco' - 'externos', now())
  on conflict (token) do update set data = excluded.data, updated_at = now();
end;
$$;

-- Apple Pay: el Atajo apunta aquí el pago
create or replace function public.panoja_add_gasto(p_token text, p_importe text, p_comercio text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s text; v numeric; hoy text; v_ms bigint;
begin
  if p_token is null or length(p_token) < 32 then raise exception 'clave no válida'; end if;
  if not exists (select 1 from public.panoja where token = p_token) then raise exception 'clave no encontrada'; end if;
  s := regexp_replace(coalesce(p_importe, ''), '[^0-9,.]', '', 'g');
  if s ~ ',' and s ~ '\.' then
    if strpos(reverse(s), ',') < strpos(reverse(s), '.') then s := replace(replace(s, '.', ''), ',', '.');
    else s := replace(s, ',', ''); end if;
  else s := replace(s, ',', '.'); end if;
  begin v := s::numeric; exception when others then raise exception 'importe no válido: %', p_importe; end;
  if v is null or v <= 0 then raise exception 'importe no válido: %', p_importe; end if;
  hoy := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD');
  v_ms := floor(extract(epoch from clock_timestamp()) * 1000);
  insert into public.panoja_extra (token, mov, ms) values (p_token, '[]'::jsonb, v_ms) on conflict (token) do nothing;
  update public.panoja_extra
     set mov = mov || jsonb_build_array(jsonb_build_object('id', 'ap' || v_ms, 'fecha', hoy, 'tipo', 'gasto', 'importe', round(v, 2),
                 'comercio', coalesce(p_comercio, ''), 'origen', 'applepay')),
         ms = v_ms
   where token = p_token;
end;
$$;

-- La Action del banco: actualiza el estado de la conexión y añade movimientos nuevos
create or replace function public.panoja_extra_set(p_token text, p_banco jsonb, p_nuevos jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_ms bigint := floor(extract(epoch from clock_timestamp()) * 1000);
begin
  if not exists (select 1 from public.panoja where token = p_token and length(p_token) >= 32) then raise exception 'clave no encontrada'; end if;
  insert into public.panoja_extra (token, ms) values (p_token, v_ms) on conflict (token) do nothing;
  update public.panoja_extra
     set banco = case when p_banco is null then banco else jsonb_strip_nulls(banco || p_banco) end,
         mov = mov || coalesce(p_nuevos, '[]'::jsonb),
         ms = v_ms
   where token = p_token;
end;
$$;

-- Solo para la Action: lee el estado completo del banco (con el código de autorización)
create or replace function public.panoja_banco_get(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select e.banco from public.panoja_extra e where e.token = p_token and length(p_token) >= 32;
$$;

-- Vuelta del banco: la web recibe ?code=…&state=… y lo guarda (el "state" es secreto y de un solo uso)
create or replace function public.panoja_banco_code(p_state text, p_code text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_state is null or length(p_state) < 20 or p_code is null then return false; end if;
  update public.panoja_extra set banco = banco || jsonb_build_object('code', p_code, 'estado', 'autorizado')
   where banco->>'state' = p_state and banco->>'estado' = 'esperando';
  return found;
end;
$$;

revoke all on function public.panoja_get(text), public.panoja_set(text, jsonb), public.panoja_add_gasto(text, text, text),
  public.panoja_extra_set(text, jsonb, jsonb), public.panoja_banco_get(text), public.panoja_banco_code(text, text) from public;
grant execute on function public.panoja_get(text), public.panoja_set(text, jsonb), public.panoja_add_gasto(text, text, text),
  public.panoja_extra_set(text, jsonb, jsonb), public.panoja_banco_get(text), public.panoja_banco_code(text, text) to anon, authenticated;
