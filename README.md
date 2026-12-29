# Dinero

Lo que tengo: fondos indexados, bitcoin, ahorro y cartas. Sin gastos del día a día.

El repositorio, la dirección web, el secreto `PANOJA_CLAVE` y las tablas de Supabase conservan el nombre antiguo (Panoja) para no romper la app instalada, el widget ni los datos.

## Precios

- `config/activos.json` — qué activos se siguen y de dónde se sacan los precios.
- `scripts/descargar_precios.py` — descarga los precios (solo librería estándar de Python).
- `data/precios/<id>.json` — historial diario por activo (`"YYYY-MM-DD": precio`).
- `data/estado.json` — resultado de la última ejecución.
- `.github/workflows/precios.yml` — se ejecuta cada día y hace commit de los cambios. Se puede lanzar a mano desde *Actions → Descargar precios → Run workflow*.

Fuentes: Yahoo Finance (por ISIN, con histórico) y FT como respaldo para los fondos; API pública de Kraken para BTC.

Si Yahoo no encuentra un fondo o elige el que no es, se puede fijar el símbolo en `yahoo_symbol` dentro de `config/activos.json`.

Para probar en local:

```bash
python3 scripts/descargar_precios.py
```
