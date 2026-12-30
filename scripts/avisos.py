#!/usr/bin/env python3
"""Avisos de Dinero al móvil (Web Push). Se ejecuta en la Action diaria, después de descargar precios.

Lee tus datos de Supabase con tu clave (secreto PANOJA_CLAVE) y, según tus preferencias, avisa de:
  - aportacion: hoy toca tu aportación mensual
  - ejecutada:  ya hay precio del día de una aportación (para Ajustar con las participaciones reales)
  - caida:      tu cartera cruza un -10 %, -20 % o -30 % desde máximos (sin contar aportaciones)
  - domingo:    cada domingo, cómo ha ido la semana en una frase (sin contar aportaciones)
  - resumen:    el día 1, resumen del mes anterior y recordatorio de revisar saldos

No guarda estado: cada aviso se decide comparando hoy con ayer, así que no se repite.
Uso: python3 scripts/avisos.py --prev /tmp/precios_prev   (carpeta con los precios antes de la descarga)
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

RAIZ = Path(__file__).resolve().parent.parent
TZ = ZoneInfo("Europe/Madrid")
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]


def eur(n: float, dec: int = 0) -> str:
    s = f"{abs(n):,.{dec}f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return ("−" if n < 0 else "") + s + " €"


def fcorta(f: str) -> str:
    return f"{int(f[8:10])}/{int(f[5:7])}"


def sumar_dias(f: str, n: int) -> str:
    return (dt.date.fromisoformat(f) + dt.timedelta(days=n)).isoformat()


# ---------------------------------------------------------------- datos

def leer_datos() -> dict | None:
    clave = (os.environ.get("PANOJA_CLAVE") or "").strip()
    if not clave:
        print("Avisos: falta el secreto PANOJA_CLAVE; nada que hacer.")
        return None
    nube = json.loads((RAIZ / "config" / "nube.json").read_text(encoding="utf-8"))
    req = urllib.request.Request(
        nube["url"].strip() + "/rest/v1/rpc/panoja_get",
        data=json.dumps({"p_token": clave}).encode(),
        headers={"apikey": nube["key"].strip(), "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode() or "null")


def cargar_precios(carpeta: Path) -> dict[str, dict[str, float]]:
    out = {}
    for f in carpeta.glob("*.json"):
        try:
            out[f.stem] = json.loads(f.read_text(encoding="utf-8"))["historial"]
        except Exception:  # noqa: BLE001
            pass
    return out


class Precios:
    def __init__(self, hist: dict[str, dict[str, float]]):
        self.f = {k: sorted(v) for k, v in hist.items()}
        self.h = hist

    def en(self, a: str, f: str):
        fs = self.f.get(a) or []
        prev = [x for x in fs if x <= f]
        return self.h[a][prev[-1]] if prev else None

    def desde(self, a: str, f: str):
        for x in self.f.get(a) or []:
            if x >= f:
                return x, self.h[a][x]
        return None


# ---------------------------------------------------------------- cartera (misma lógica que la app)

RETARDO_INICIAL = 1  # como en nucleo.js


def a_habil(f: str) -> str:
    while dt.date.fromisoformat(f).weekday() > 4:
        f = sumar_dias(f, 1)
    return f


def sumar_habiles(f: str, n: int) -> str:
    f = a_habil(f)
    for _ in range(n):
        f = a_habil(sumar_dias(f, 1))
    return f


def habiles_entre(a: str, b: str) -> int:
    n, a = 0, a_habil(a)
    while a < b and n < 60:
        a, n = a_habil(sumar_dias(a, 1)), n + 1
    return n


def retardos(d: dict) -> dict[str, int]:
    """Días hábiles entre pedir una compra y su fecha efectiva (mediana de las últimas 6 confirmadas)."""
    m: dict[str, list] = {}

    def pon(a, sol, ef):
        if a != "btc" and ef >= sol and habiles_entre(sol, ef) <= 15:
            m.setdefault(a, []).append((ef, habiles_entre(sol, ef)))

    for r in d.get("plan") or []:
        for f, aj in (r.get("ajustes") or {}).items():
            if aj and aj.get("fecha") and aj.get("unidades"):
                pon(r["activo"], f, aj["fecha"])
    for o in d.get("movimientos") or []:
        if o.get("solicitud") and not o.get("porConfirmar"):
            pon(o["activo"], o["solicitud"], o["fecha"])
    out = {}
    for a, xs in m.items():
        v = sorted(n for _, n in sorted(xs, key=lambda x: x[0], reverse=True)[:6])
        out[a] = v[(len(v) - 1) // 2]
    return out


def operaciones(d: dict, P: Precios, hoy: str) -> list[dict]:
    ops = [dict(o) for o in d.get("movimientos") or []]
    for r in d.get("plan") or []:
        if not r.get("desde"):
            continue
        y, m = map(int, r["desde"].split("-")[:2])
        for _ in range(600):
            f = f"{y}-{m:02d}-{int(r['dia']):02d}"
            if f > hoy or (r.get("hasta") and f > r["hasta"]):
                break
            if f >= r["desde"] and f not in (r.get("omitidas") or []):
                aj = (r.get("ajustes") or {}).get(f)
                ops.append({"fecha": aj["fecha"] if aj else f, "activo": r["activo"], "tipo": "compra",
                            "importe": aj["importe"] if aj else r["importe"], "unidades": aj.get("unidades") if aj else None,
                            "plan": True, "fechaPlan": f, "ajustado": bool(aj), "porConfirmar": not aj, "solicitud": f})
            m += 1
            if m > 12:
                m, y = 1, y + 1
    ret = retardos(d)
    for o in ops:
        u = o.get("unidades")
        o["pend"] = False
        if o.get("porConfirmar") and o["tipo"] != "venta" and o["activo"] != "btc":
            sol = o.get("solicitud") or o["fecha"]
            prevista = sumar_habiles(sol, ret.get(o["activo"], RETARDO_INICIAL))
            p = P.desde(o["activo"], prevista) if prevista <= hoy else None
            if p:
                o["fecha"], o["u"], o["fprecio"], o["precio"] = p[0], o["importe"] / p[1], p[0], p[1]
            else:
                o["fecha"], o["u"], o["pend"] = sol, 0.0, True
        elif u in (None, ""):
            p = P.desde(o["activo"], o["fecha"])
            if p:
                o["u"], o["fprecio"], o["precio"] = o["importe"] / p[1], p[0], p[1]
            else:
                o["u"], o["pend"] = 0.0, True
        else:
            o["u"] = float(u)
    ops.sort(key=lambda o: o["fecha"])
    return ops


def serie(ops: list[dict], P: Precios, hasta: str) -> list[dict]:
    if not ops:
        return []
    st: dict[str, dict] = {}
    out, i, neto, f = [], 0, 0.0, ops[0]["fecha"]
    while f <= hasta:
        while i < len(ops) and ops[i]["fecha"] <= f:
            o = ops[i]; i += 1
            neto += -o["importe"] if o["tipo"] == "venta" else o["importe"]
            s = st.setdefault(o["activo"], {"u": 0.0, "coste": 0.0, "pend": 0.0})
            if o["tipo"] == "venta":
                med = s["coste"] / s["u"] if s["u"] > 0 else 0
                uv = min(o["u"], s["u"]); s["u"] -= uv; s["coste"] -= med * uv
            elif o["pend"]:
                s["pend"] += o["importe"]; s["coste"] += o["importe"]
            else:
                s["u"] += o["u"]; s["coste"] += o["importe"]
        valor = 0.0
        for a, s in st.items():
            p = P.en(a, f)
            valor += (s["u"] * p if p is not None else s["coste"] - s["pend"]) + s["pend"]
        out.append({"f": f, "valor": valor, "neto": neto})
        f = sumar_dias(f, 1)
    return out


def caidas(s: list[dict]) -> list[float]:
    idx, mx, out = 1.0, 1.0, [0.0]
    for a, b in zip(s, s[1:]):
        if a["valor"] > 0:
            idx *= (b["valor"] - (b["neto"] - a["neto"])) / a["valor"]
        mx = max(mx, idx)
        out.append(idx / mx - 1)
    return out


# ---------------------------------------------------------------- avisos

def decidir(d: dict, P: Precios, P_prev: Precios, nombres: dict, hoy: str) -> list[dict]:
    quiere = lambda k: (d.get("avisos") or {}).get(k, True)  # noqa: E731
    avisos = []
    vig = [r for r in d.get("plan") or [] if r.get("desde", "9") <= hoy and (not r.get("hasta") or r["hasta"] >= hoy)]

    if quiere("aportacion"):
        hoy_toca = [r for r in vig if int(r["dia"]) == int(hoy[8:10])]
        if hoy_toca:
            txt = ", ".join(f"{eur(r['importe'])} a {nombres.get(r['activo'], r['activo'])}" for r in hoy_toca)
            avisos.append({"title": "Hoy toca tu aportación", "body": txt + ". Dinero la apunta sola.", "tag": "aportacion"})

    ops = operaciones(d, P, hoy)
    if quiere("ejecutada"):
        nuevas = []
        for o in ops:
            if o.get("porConfirmar") and o.get("fprecio"):
                nueva = o["fprecio"] not in (P_prev.h.get(o["activo"]) or {})
                if nueva and o["fprecio"] >= sumar_dias(hoy, -10):
                    nuevas.append(o)
        if nuevas:
            txt = "; ".join(f"{nombres.get(o['activo'], o['activo'])} del {fcorta(o.get('solicitud') or o['fecha'])} a {eur(o['precio'], 3)}" for o in nuevas)
            avisos.append({"title": "Tu aportación ya debería ser efectiva", "body": txt + ". Mira la orden y pon en Dinero la fecha efectiva y las participaciones.", "tag": "ejecutada"})

    if quiere("caida"):
        s = serie(ops, P, hoy)
        if len(s) > 30:
            dd = caidas(s)
            ahora, antes = dd[-1], dd[-2]
            for t in (-0.30, -0.20, -0.10):
                if ahora <= t < antes:
                    avisos.append({"title": f"Tu cartera ha caído un {abs(ahora) * 100:.0f} % desde máximos",
                                   "body": "Es normal: caídas del 10 % ocurren casi un año de cada dos y suelen recuperarse. Vender ahora haría la pérdida definitiva.",
                                   "tag": "caida"})
                    break

    if quiere("domingo") and dt.date.fromisoformat(hoy).weekday() == 6 and hoy[8:10] != "01":
        por = {}
        for a in sorted({o["activo"] for o in ops}):
            s = serie([o for o in ops if o["activo"] == a], P, hoy)
            if len(s) > 7:
                por[a] = s[-1]["valor"] - s[-8]["valor"] - (s[-1]["neto"] - s[-8]["neto"])
        if por:
            g = sum(por.values())
            top = max(por, key=lambda a: por[a] if g >= 0 else -por[a])
            if abs(g) < 1:
                txt = "Semana plana: tus inversiones están casi igual que el domingo pasado."
            else:
                quien = "El que más tira" if g > 0 else "El que más pesa"
                txt = f"{'+' if g > 0 else ''}{eur(g)} esta semana." + (f" {quien}: {nombres.get(top, top)}." if len(por) > 1 else "")
            avisos.append({"title": "Tu semana en Dinero", "body": txt, "tag": "domingo"})

    if quiere("resumen") and hoy[8:10] == "01":
        ayer = sumar_dias(hoy, -1)
        ym = ayer[:7]
        s = serie(ops, P, ayer)
        partes = []
        if s:
            ini = next((p for p in reversed(s) if p["f"] < f"{ym}-01"), None)
            fin = s[-1]
            aport = fin["neto"] - (ini["neto"] if ini else 0)
            mercado = fin["valor"] - (ini["valor"] if ini else 0) - aport
            partes.append(f"Invertiste {eur(aport)}, el mercado {('+' if mercado >= 0 else '')}{eur(mercado)}; tienes {eur(fin['valor'])} invertidos")
        partes.append("¿Siguen igual tus saldos? Revísalos en Ajustes")
        avisos.append({"title": f"Tu {MESES[int(ym[5:7]) - 1]} en Dinero", "body": ". ".join(x[:1].upper() + x[1:] for x in partes) + ".", "tag": "resumen"})
    return avisos


def enviar(d: dict, avisos: list[dict]) -> None:
    from py_vapid import Vapid01
    from pywebpush import WebPushException, webpush

    priv = d["vapid"]["priv"]
    vapid = Vapid01.from_raw(priv.encode() if isinstance(priv, str) else priv)
    for a in avisos:
        try:
            webpush(subscription_info=d["push"], data=json.dumps({**a, "url": "./"}), vapid_private_key=vapid,
                    vapid_claims={"sub": "mailto:panoja@users.noreply.github.com"}, ttl=12 * 3600, timeout=20)
            print(f"Avisos: enviado «{a['title']}»")
        except WebPushException as e:
            code = getattr(e.response, "status_code", None)
            print(f"Avisos: no se pudo enviar ({code}). {'La suscripción ha caducado: vuelve a activar los avisos en Dinero.' if code in (404, 410) else e}")
        except Exception as e:  # noqa: BLE001
            print("Avisos: error de red al enviar:", type(e).__name__, str(e)[:200])


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--prev", default="")
    a = ap.parse_args()
    d = leer_datos()
    if not d:
        return 0
    if not d.get("push") or not d.get("vapid"):
        print("Avisos: no están activados en la app.")
        return 0
    hoy = dt.datetime.now(TZ).date().isoformat()
    P = Precios(cargar_precios(RAIZ / "data" / "precios"))
    P_prev = Precios(cargar_precios(Path(a.prev))) if a.prev and Path(a.prev).exists() else P
    conf = json.loads((RAIZ / "config" / "activos.json").read_text(encoding="utf-8"))
    nombres = {x["id"]: x.get("corto") or x["nombre"] for x in conf["activos"]}
    avisos = decidir(d, P, P_prev, nombres, hoy)
    if os.environ.get("AVISO_PRUEBA") == "1":
        avisos.append({"title": "Dinero", "body": "Aviso de prueba desde GitHub: todo funciona.", "tag": "prueba"})
    if not avisos:
        print("Avisos: hoy no hay nada que avisar.")
        return 0
    enviar(d, avisos)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # noqa: BLE001  (los avisos nunca deben romper la descarga de precios)
        print("Avisos: fallo", type(e).__name__, str(e)[:300])
        sys.exit(0)
