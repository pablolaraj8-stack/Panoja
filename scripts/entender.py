#!/usr/bin/env python3
"""Datos para «entender»: qué pasó en las grandes caídas (tormentas) y de qué están hechos tus fondos (rayos X).

  python3 scripts/entender.py    # escribe data/tormentas.json y data/composicion.json

Tormentas: cierres de Yahoo Finance pasados a euros, en semanas. Composición: cartera publicada por iShares de los ETF
que siguen los mismos índices que tus fondos. Si algo falla, se queda lo que ya había. Solo librería estándar.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import json
import sys
import time
import urllib.parse
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from descargar_precios import http_get  # noqa: E402  (la misma descarga que los precios diarios)


def bajar(url: str) -> str:
    err = None
    for k in range(3):
        try:
            return http_get(url, 40)
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(4 + 8 * k)
    raise RuntimeError(f"{url[:110]}: {err}")


def cambio_bce(a: str, b: str) -> dict[str, float]:
    """Dólares por euro, del Banco Central Europeo."""
    t = bajar(f"https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?startPeriod={a}&endPeriod={b}&format=csvdata")
    return {r["TIME_PERIOD"]: float(r["OBS_VALUE"]) for r in csv.DictReader(io.StringIO(t)) if r.get("OBS_VALUE")}


def yahoo(sim: str, a: str, b: str) -> dict[str, float]:
    t = lambda f: int(dt.datetime.fromisoformat(f).replace(tzinfo=dt.timezone.utc).timestamp())  # noqa: E731
    d = json.loads(bajar(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sim)}?period1={t(a)}&period2={t(b)}&interval=1d&events=div"))["chart"]["result"][0]
    q = d["indicators"]; v = (q.get("adjclose") or [{}])[0].get("adjclose") or q["quote"][0]["close"]
    return {dt.datetime.fromtimestamp(x, dt.timezone.utc).date().isoformat(): y for x, y in zip(d["timestamp"], v) if y}


def hasta(s: dict[str, float], f: str):
    k = [x for x in s if x <= f]
    return s[max(k)] if k else None


# id → (nombre, inicio de la descarga, fin, { activo: [símbolos por orden de preferencia, ¿en dólares?] })
TORMENTAS = {
    "2008": ("2007-01-01", "2014-12-31", {"msci-world": [("^990100-USD-STRD", True), ("URTH", True)], "emergentes": [("EEM", True)]}),
    "2020": ("2020-01-01", "2021-06-30", {"msci-world": [("IWDA.AS", False), ("URTH", True)], "emergentes": [("IEMA.AS", False), ("EEM", True)], "btc": [("BTC-EUR", False)]}),
    "2022": ("2021-10-01", "2024-12-31", {"msci-world": [("IWDA.AS", False), ("URTH", True)], "emergentes": [("IEMA.AS", False), ("EEM", True)], "btc": [("BTC-EUR", False)]}),
}


def tormentas() -> dict:
    out = {}
    for tid, (a, b, activos) in TORMENTAS.items():
        cambio = cambio_bce((dt.date.fromisoformat(a) - dt.timedelta(days=10)).isoformat(), b)
        series, usados = {}, {}
        for act, simbolos in activos.items():
            for sim, usd in simbolos:
                try:
                    s = yahoo(sim, a, b)
                    if len(s) < 100:
                        raise RuntimeError(f"solo {len(s)} días")
                    series[act] = {f: v / hasta(cambio, f) if usd else v for f, v in s.items() if not usd or hasta(cambio, f)}
                    usados[act] = sim
                    break
                except Exception as e:  # noqa: BLE001
                    print(f"{tid} {act} {sim}: {e}")
        m = series["msci-world"]
        fs = sorted(m)
        # máximo previo = desde donde empieza la mayor caída; recuperación = primera vez que lo vuelve a tocar
        pico, mejor, ini, fondo = m[fs[0]], 0.0, fs[0], fs[0]
        fp = fs[0]
        for f in fs:
            if m[f] > pico:
                pico, fp = m[f], f
            if m[f] / pico - 1 < mejor:
                mejor, ini, fondo = m[f] / pico - 1, fp, f
        rec = next((f for f in fs if f > fondo and m[f] >= m[ini]), None)
        fin = rec or fs[-1]
        puntos, d = [], dt.date.fromisoformat(ini)
        while d.isoformat() < fin:
            puntos.append(d.isoformat()); d += dt.timedelta(days=7)
        puntos = sorted(set(puntos) | {fin, fondo})
        out[tid] = {"inicio": ini, "fondo": fondo, "recupera": rec, "simbolos": usados, "fechas": puntos,
                    "series": {k: [round(hasta(s, f) / hasta(s, ini), 4) if hasta(s, f) and hasta(s, ini) else None for f in puntos] for k, s in series.items()}}
        print(tid, ini, fondo, round(mejor, 4), rec, {k: min(x for x in v if x) for k, v in out[tid]["series"].items()}, usados)
    return out


FONDOS = {
    "msci-world": ("251882/ishares-msci-world-ucits-etf-acc-fund", "IWDA", "iShares Core MSCI World"),
    "emergentes": ("251858/ishares-msci-emerging-markets-ucits-etf-acc-fund", "SEMA", "iShares MSCI EM"),
}


def composicion() -> dict:
    out = {}
    for fid, (ruta, tk, nombre) in FONDOS.items():
        t = bajar(f"https://www.ishares.com/uk/individual/en/products/{ruta}/1506575576011.ajax?fileType=csv&fileName={tk}_holdings&dataType=fund").lstrip("\ufeff")
        lineas = t.splitlines()
        i = next((k for k, x in enumerate(lineas) if x.startswith("Ticker,")), None)
        if i is None:
            raise RuntimeError(f"{tk}: no es la cartera, sino: {t[:300]!r}")
        fecha = next((x for x in lineas[:i] if "as of" in x.lower()), "")
        filas = [r for r in csv.DictReader(io.StringIO("\n".join(lineas[i:]))) if (r.get("Asset Class") or "") == "Equity"]
        col = next(c for c in filas[0] if c.startswith("Weight"))
        num = lambda r: float((r[col] or "0").replace(",", ""))  # noqa: E731
        filas.sort(key=num, reverse=True)
        suma = lambda c: sorted(((k, round(sum(num(r) for r in filas if r.get(c) == k), 2)) for k in {r.get(c) for r in filas}), key=lambda x: -x[1])  # noqa: E731
        lugar = "Location" if "Location" in filas[0] else "Country"
        out[fid] = {"fuente": nombre, "fecha": fecha.split(",", 1)[-1].strip('" ,'), "empresas_total": len(filas),
                    "empresas": [[r["Ticker"], r["Name"].title(), round(num(r), 2), r.get("Sector"), r.get(lugar)] for r in filas[:40]], "sectores": suma("Sector"), "paises": suma(lugar)[:12]}
        print(fid, out[fid]["fecha"], len(filas), out[fid]["empresas"][:5], out[fid]["paises"][:4], out[fid]["sectores"][:3])
    return out


def main() -> int:
    ok = 0
    for nombre, fn in (("tormentas", tormentas), ("composicion", composicion)):
        try:
            d = fn()
            (RAIZ / "data" / f"{nombre}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            ok += 1
        except Exception as e:  # noqa: BLE001
            print(f"{nombre}: fallo {type(e).__name__}: {e}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
