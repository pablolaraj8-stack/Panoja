#!/usr/bin/env python3
"""Inflación y precio de la vivienda (INE) para «Euros de verdad» y la cuenta atrás del piso. Escribe data/ine.json.

El IPC cambió de base en 2026: hasta diciembre de 2025 queda el índice de la base 2021 (ya no se mueve) y desde ahí
cada mes sale del mismo mes del año anterior por su variación anual (serie IPC290750). Si algo falla, se queda lo que había.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from pathlib import Path

SALIDA = Path(__file__).resolve().parent.parent / "data" / "ine.json"
API = "https://servicios.ine.es/wstempus/js/ES/"


def pedir(ruta: str):
    req = urllib.request.Request(API + ruta, headers={"User-Agent": "Mozilla/5.0 (dinero-app)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def main() -> int:
    d = json.loads(SALIDA.read_text(encoding="utf-8"))
    try:
        s = pedir("DATOS_SERIE/IPC290750?nult=14")
        if "ndice general. Variación anual" not in s["Nombre"]:
            raise ValueError("la serie ha cambiado: " + s["Nombre"])
        for x in sorted(s["Data"], key=lambda q: (q["Anyo"], q["FK_Periodo"])):
            y, m, v = x["Anyo"], x["FK_Periodo"], x["Valor"]
            previo = d["ipc"].get(f"{y - 1}-{m:02d}")
            if y >= 2026 and v is not None and previo and -10 < v < 30:
                d["ipc"][f"{y}-{m:02d}"] = round(previo * (1 + v / 100), 3)
                d["anual"] = v
        print("IPC hasta", max(d["ipc"]), d["anual"])
    except Exception as e:  # noqa: BLE001
        print("IPC: fallo", type(e).__name__, str(e)[:200])
    try:
        mejor = None
        for t in pedir("TABLAS_OPERACION/IPV"):
            if not re.search(r"CCAA|comunidad", t.get("Nombre", ""), re.I) or "onderaci" in t.get("Nombre", ""):
                continue
            for s in pedir(f"DATOS_TABLA/{t['Id']}?nult=1"):
                n = s["Nombre"]
                if "Madrid" in n and "General" in n and "ariación anual" in n and s.get("Data"):
                    x = s["Data"][0]
                    k = (x["Anyo"], x["FK_Periodo"])
                    if x["Valor"] is not None and (not mejor or k > mejor[0]):
                        mejor = (k, x["Valor"], n, t["Id"])
        print("Vivienda:", mejor)
        if mejor:
            (y, p), v = mejor[0], mejor[1]
            tri = {19: "primer", 20: "segundo", 21: "tercer", 22: "cuarto"}.get(p)
            if tri and -30 < v < 40:
                d["vivienda"] = {"madrid": v, "cuando": f"{tri} trimestre de {y}"}
    except Exception as e:  # noqa: BLE001
        print("Vivienda: fallo", type(e).__name__, str(e)[:200])
    SALIDA.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
