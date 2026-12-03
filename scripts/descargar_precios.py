#!/usr/bin/env python3
"""Descarga diaria de precios para Panoja.

Lee config/activos.json y, para cada activo, guarda su historial en
data/precios/<id>.json con el formato:

    {"id": ..., "nombre": ..., "moneda": "EUR", "fuente": ..., "actualizado": ...,
     "historial": {"YYYY-MM-DD": precio, ...}}

Fuentes:
  - yahoo:  busca el símbolo por ISIN y descarga el histórico diario (sirve para rellenar años atrás).
  - ft:     scraping de la ficha del fondo en markets.ft.com (solo último valor liquidativo).
  - kraken: API pública de Kraken (histórico diario de ~2 años + precio actual).

Solo usa la librería estándar. Si un activo falla se registra y se sigue con el resto;
el script solo devuelve error si fallan TODOS.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CONFIG = RAIZ / "config" / "activos.json"
DIR_PRECIOS = RAIZ / "data" / "precios"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)


def http_get(url: str, timeout: int = 30) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "es-ES,es;q=0.9,en;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", errors="replace")


def http_json(url: str) -> dict:
    return json.loads(http_get(url))


def fecha_utc(ts: int) -> str:
    return dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).date().isoformat()


# ---------------------------------------------------------------- fuentes

def fuente_yahoo(activo: dict) -> dict[str, float]:
    simbolo = activo.get("yahoo_symbol") or ""
    if not simbolo:
        q = urllib.parse.quote(activo["isin"])
        res = http_json(f"https://query2.finance.yahoo.com/v1/finance/search?q={q}&quotesCount=5&newsCount=0")
        quotes = res.get("quotes") or []
        if not quotes:
            raise RuntimeError(f"Yahoo no encuentra el ISIN {activo['isin']}")
        simbolo = quotes[0]["symbol"]
        print(f"    Yahoo: ISIN {activo['isin']} -> {simbolo}")

    s = urllib.parse.quote(simbolo)
    data = http_json(f"https://query1.finance.yahoo.com/v8/finance/chart/{s}?range=5y&interval=1d")
    result = (data.get("chart") or {}).get("result") or []
    if not result:
        raise RuntimeError(f"Yahoo sin datos para {simbolo}")
    r = result[0]
    moneda = (r.get("meta") or {}).get("currency")
    esperada = activo.get("moneda_origen") or activo.get("moneda", "EUR")
    if moneda and moneda != esperada:
        raise RuntimeError(f"Yahoo devuelve {simbolo} en {moneda}, se esperaba {esperada}")
    ts = r.get("timestamp") or []
    cierres = ((r.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
    hist = {fecha_utc(t): round(float(c), 4) for t, c in zip(ts, cierres) if c is not None}
    if not hist:
        raise RuntimeError(f"Yahoo sin cierres para {simbolo}")
    if activo.get("fx_symbol"):  # p. ej. acciones en CHF: se pasan a EUR con el cambio de cada día
        fx = serie_yahoo(activo["fx_symbol"])
        fechas_fx = sorted(fx)
        conv = {}
        for f, v in hist.items():
            prev = [x for x in fechas_fx if x <= f]
            if prev:
                conv[f] = round(v / fx[prev[-1]], 4)
        if not conv:
            raise RuntimeError("sin tipo de cambio")
        hist = conv
    return hist


def serie_yahoo(simbolo: str) -> dict[str, float]:
    s = urllib.parse.quote(simbolo)
    data = http_json(f"https://query1.finance.yahoo.com/v8/finance/chart/{s}?range=5y&interval=1d")
    r = data["chart"]["result"][0]
    ts = r.get("timestamp") or []
    cierres = r["indicators"]["quote"][0].get("close") or []
    return {fecha_utc(t): float(c) for t, c in zip(ts, cierres) if c is not None}


MESES_EN = {m: i for i, m in enumerate(
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], start=1)}


def fuente_ft(activo: dict) -> dict[str, float]:
    s = urllib.parse.quote(f"{activo['isin']}:{activo.get('moneda', 'EUR')}")
    html = http_get(f"https://markets.ft.com/data/funds/tearsheet/summary?s={s}")
    m = re.search(r'mod-ui-data-list__value">\s*([0-9.,]+)\s*<', html)
    if not m:
        raise RuntimeError("FT: no se encuentra el valor liquidativo en la página")
    precio = float(m.group(1).replace(",", ""))
    fecha = dt.date.today().isoformat()
    f = re.search(r"as of ([A-Z][a-z]{2}) (\d{1,2}) (\d{4})", html)
    if f and f.group(1) in MESES_EN:
        fecha = dt.date(int(f.group(3)), MESES_EN[f.group(1)], int(f.group(2))).isoformat()
    return {fecha: round(precio, 4)}


def fuente_kraken(activo: dict) -> dict[str, float]:
    par = activo.get("kraken_pair", "XBTEUR")
    hist: dict[str, float] = {}
    ohlc = http_json(f"https://api.kraken.com/0/public/OHLC?pair={par}&interval=1440")
    if ohlc.get("error"):
        raise RuntimeError(f"Kraken: {ohlc['error']}")
    for clave, filas in ohlc["result"].items():
        if clave == "last":
            continue
        for fila in filas:  # [time, open, high, low, close, vwap, volume, count]
            hist[fecha_utc(int(fila[0]))] = round(float(fila[4]), 2)
    tick = http_json(f"https://api.kraken.com/0/public/Ticker?pair={par}")
    if not tick.get("error"):
        ultimo = next(iter(tick["result"].values()))["c"][0]
        hist[dt.datetime.now(dt.timezone.utc).date().isoformat()] = round(float(ultimo), 2)
    if not hist:
        raise RuntimeError("Kraken sin datos")
    return hist


FUENTES = {"yahoo": fuente_yahoo, "ft": fuente_ft, "kraken": fuente_kraken}


# ---------------------------------------------------------------- guardado

def cargar(ruta: Path) -> dict:
    if ruta.exists():
        return json.loads(ruta.read_text(encoding="utf-8"))
    return {}


def guardar(activo: dict, nuevos: dict[str, float], fuente: str) -> int:
    ruta = DIR_PRECIOS / f"{activo['id']}.json"
    actual = cargar(ruta)
    hist = dict(actual.get("historial") or {})
    antes = dict(hist)
    hist.update(nuevos)
    hist = dict(sorted(hist.items()))
    cambios = sum(1 for k, v in hist.items() if antes.get(k) != v)
    if cambios == 0 and ruta.exists():
        return 0
    salida = {
        "id": activo["id"],
        "nombre": activo["nombre"],
        "tipo": activo.get("tipo"),
        "isin": activo.get("isin"),
        "moneda": activo.get("moneda", "EUR"),
        "fuente": fuente,
        "actualizado": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "historial": hist,
    }
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(salida, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return cambios


def main() -> int:
    activos = json.loads(CONFIG.read_text(encoding="utf-8"))["activos"]
    resumen = {}
    for activo in activos:
        print(f"> {activo['id']}")
        ok = False
        for nombre in activo.get("fuentes", []):
            try:
                hist = FUENTES[nombre](activo)
                ultima = max(hist)
                cambios = guardar(activo, hist, nombre)
                print(f"    OK ({nombre}): {len(hist)} días, último {ultima} = {hist[ultima]} · {cambios} cambios")
                resumen[activo["id"]] = {"ok": True, "fuente": nombre, "fecha": ultima, "precio": hist[ultima]}
                ok = True
                break
            except Exception as e:  # noqa: BLE001
                print(f"    fallo {nombre}: {e}")
        if not ok:
            resumen[activo["id"]] = {"ok": False}

    estado = {
        "ejecutado": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "activos": resumen,
    }
    (RAIZ / "data").mkdir(exist_ok=True)
    (RAIZ / "data" / "estado.json").write_text(json.dumps(estado, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    fallidos = [k for k, v in resumen.items() if not v["ok"]]
    if fallidos:
        print(f"\nAtención: sin precio para {', '.join(fallidos)}")
    return 1 if len(fallidos) == len(activos) else 0


if __name__ == "__main__":
    sys.exit(main())
