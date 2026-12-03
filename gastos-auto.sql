-- Gastos automáticos: un Atajo de iPhone llama a esta función al pagar con Apple Pay.
-- Acepta el importe tal y como lo da el iPhone ("12,50 €", "€12.50", "1.234,56 €"…).
create or replace function public.panoja_add_gasto(p_token text, p_importe text, p_comercio text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s text; v numeric; hoy text; ms bigint;
begin
  if p_token is null or length(p_token) < 32 then raise exception 'clave no válida'; end if;
  s := regexp_replace(coalesce(p_importe, ''), '[^0-9,.]', '', 'g');
  if s ~ ',' and s ~ '\.' then
    if strpos(reverse(s), ',') < strpos(reverse(s), '.') then s := replace(replace(s, '.', ''), ',', '.');
    else s := replace(s, ',', ''); end if;
  else s := replace(s, ',', '.'); end if;
  begin v := s::numeric; exception when others then raise exception 'importe no válido: %', p_importe; end;
  if v is null or v <= 0 then raise exception 'importe no válido: %', p_importe; end if;
  hoy := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD');
  ms := floor(extract(epoch from clock_timestamp()) * 1000);
  update public.panoja
     set data = jsonb_set(
                  jsonb_set(data, '{dinero}', coalesce(data->'dinero', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
                    'id', 'ap' || ms, 'fecha', hoy, 'tipo', 'gasto', 'importe', round(v, 2), 'cat', 'Otros',
                    'nota', coalesce(p_comercio, ''), 'comercio', coalesce(p_comercio, ''), 'auto', true))),
                  '{actualizado}', to_jsonb(ms)),
         updated_at = now()
   where token = p_token;
  if not found then raise exception 'clave no encontrada'; end if;
end;
$$;
revoke all on function public.panoja_add_gasto(text, text, text) from public;
grant execute on function public.panoja_add_gasto(text, text, text) to anon, authenticated;
