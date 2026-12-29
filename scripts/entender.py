#!/usr/bin/env python3
"""Datos para «entender»: qué pasó en las grandes caídas (tormentas) y de qué están hechos tus fondos (rayos X).

  python3 scripts/entender.py    # escribe data/tormentas.json y data/composicion.json

Tormentas: cierres de Yahoo Finance pasados a euros, en semanas. Composición: ficha mensual de
MSCI (PDF, con pypdf). Si algo falla, se queda lo que ya había.
"""

from __future__ import annotations

import csv
import datetime as dt
import io
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from descargar_precios import UA, http_get  # noqa: E402  (la misma descarga que los precios diarios)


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


# Fichas mensuales de MSCI: diez mayores empresas, sectores y países de los índices que siguen tus fondos
FICHAS = {
    "msci-world": ["msci-world-index-usd-net.pdf", "msci-world-index-eur-net.pdf", "msci-world-index-gbp-net.pdf", "msci-world-index-net.pdf", "msci-world-index.pdf"],
    "emergentes": ["msci-emerging-markets-index-usd-net.pdf", "msci-emerging-markets-index-net.pdf", "msci-emerging-markets-index-eur-net.pdf", "msci-emerging-markets-index-usd-gross.pdf", "msci-emerging-markets-index.pdf"],
}
SECTORES = "Info Tech|Comm Srvcs|Cons Discr|Cons Staples|Health Care|Financials|Industrials|Energy|Materials|Utilities|Real Estate"
MESES_EN = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split()


def leer_ficha(texto: str) -> dict:
    m = re.search(r"([A-Z]{3}) (\d{1,2}), (\d{4}) Index Factsheet", texto)
    fecha = f"{m[3]}-{MESES_EN.index(m[1]) + 1:02d}-{int(m[2]):02d}"
    zona = texto[texto.index("TOP 10 CONSTITUENTS"):]
    emp = [[n.strip(), pais or "", float(p), sec] for n, pais, _, p, sec in re.findall(rf"^\s*([A-Z0-9][^\n]*?)(?: ([A-Z]{{2}}))? ([\d,]+\.\d\d) (\d+\.\d+) ({SECTORES})\s*$", zona, re.M)][:10]
    if len(emp) != 10:
        raise RuntimeError(f"solo leo {len(emp)} empresas: {zona[:900]!r}")
    pares = [(a.strip(), float(b)) for a, b in re.findall(r"([A-Z][A-Za-z&. ]+?) (\d+\.?\d*)%", zona)]
    nsec = "Information Technology|Financials|Industrials|Consumer Discretionary|Health Care|Communication Services|Consumer Staples|Energy|Materials|Utilities|Real Estate".split("|")
    sec = {a: b for a, b in pares if a in nsec}
    paises = {a: b for a, b in pares if a not in nsec}
    n = re.search(r"With ([\d,]+) *constituents", re.sub(r"\s+", " ", texto))
    return {"fecha": fecha, "total": int(n[1].replace(",", "")) if n else None, "empresas": emp, "sectores": sorted(sec.items(), key=lambda x: -x[1]), "paises": sorted(paises.items(), key=lambda x: -x[1])}


def composicion() -> dict:
    from pypdf import PdfReader
    out = {}
    for fid, archivos in FICHAS.items():
        for a in archivos:
            url = "https://www.msci.com/documents/10199/255599/" + a
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=40) as r:
                    pdf = r.read()
                d = leer_ficha("\n".join(p.extract_text() for p in PdfReader(io.BytesIO(pdf)).pages))
                if fid not in out or d["fecha"] > out[fid]["fecha"]:
                    out[fid] = {**d, "url": url}
                print(fid, a, d["fecha"], d["total"], d["empresas"], d["sectores"], d["paises"])
                break
            except Exception as e:  # noqa: BLE001
                print(fid, a, type(e).__name__, str(e)[:1000])
    if len(out) < len(FICHAS):
        raise RuntimeError("falta alguna ficha")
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
