#!/usr/bin/env python3
"""Avisos de Panoja al móvil (Web Push). Se ejecuta en la Action diaria, después de descargar precios.

Lee tus datos de Supabase con tu clave (secreto PANOJA_CLAVE) y, según tus preferencias, avisa de:
  - aportacion: hoy toca tu aportación mensual
  - ejecutada:  ya hay precio del día de una aportación (para Ajustar con las participaciones reales)
  - caida:      tu cartera cruza un -10 %, -20 % o -30 % desde máximos (sin contar aportaciones)
  - resumen:    el día 1, resumen del mes anterior y recordatorio de revisar saldos
  - rarezas:    un fijo que te cobra más, un cargo fijo nuevo o un pago mucho más grande de lo normal
                 (se avisa una vez por movimiento; lo avisado se guarda en banco.rarezasAvisadas)
  - presupuesto: una categoría llega al 80 % o al 100 % de su tope del mes (se avisa una vez por nivel;
                 lo ya avisado se guarda en tu Supabase, en banco.presuAvisos)

No guarda estado: cada aviso se decide comparando hoy con ayer, así que no se repite.
Uso: python3 scripts/avisos.py --prev /tmp/precios_prev   (carpeta con los precios antes de la descarga)
"""

from __future__ import annotations

import argparse
import base64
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
                            "plan": True, "fechaPlan": f, "ajustado": bool(aj)})
            m += 1
            if m > 12:
                m, y = 1, y + 1
    for o in ops:
        u = o.get("unidades")
        o["pend"] = False
        if u in (None, ""):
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


# ---------------------------------------------------------------- gastos

AHORRO = ["myinvestor", "trade republic", "kraken", "indexa", "finizens", "degiro", "interactive brokers", "bitpanda", "coinbase", "binance",
          "pocket", "hucha", "savings", "vault", "flexible cash", "cuenta remunerada"]
TRASPASO = AHORRO + ["top-up", "top up", "recarga", "pocket", "hucha", "savings", "vault", "to eur", "exchanged to", "transferencia propia", "traspaso"]


def totales_mes(d: dict, ym: str, hoy: str) -> tuple[float, float, int]:
    borr, cats = set(d.get("extBorrados") or []), d.get("extCats") or {}
    ext = []
    for x in d.get("externos") or []:
        if not x or x.get("id") in borr or not str(x.get("fecha", "")).startswith(ym):
            continue
        if (d.get("extTipos") or {}).get(x["id"]) == "ahorro":
            continue  # ahorro: ni gasto ni ingreso
        c = cats.get(x["id"]) or ("Traspasos" if any(p in (x.get("comercio") or "").lower() for p in TRASPASO) else "")
        imp = (d.get("extImportes") or {}).get(x["id"])
        ext.append({**x, "cat": c, **({"importe": imp} if imp is not None else {})})
    ap = [x for x in d.get("dinero") or [] if x["fecha"].startswith(ym)] + ext
    y, m = map(int, ym.split("-"))
    ultimo = (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.timedelta(days=1)).day
    for r in d.get("recurrentes") or []:
        f = f"{ym}-{min(int(r.get('dia') or 1), ultimo):02d}"
        if f < r["desde"] or (r.get("hasta") and f > r["hasta"]) or f > hoy or f in (r.get("omitidas") or []):
            continue
        ap.append(r)
    ing = sum(x["importe"] for x in ap if x["tipo"] == "ingreso" and x.get("cat") != "Traspasos")
    gas = sum(x["importe"] for x in ap if x["tipo"] == "gasto" and x.get("cat") != "Traspasos")
    return ing, gas, len(ap)


# ---------------------------------------------------------------- avisos

def decidir(d: dict, P: Precios, P_prev: Precios, nombres: dict, hoy: str) -> list[dict]:
    quiere = lambda k: (d.get("avisos") or {}).get(k, True)  # noqa: E731
    avisos = []
    vig = [r for r in d.get("plan") or [] if r.get("desde", "9") <= hoy and (not r.get("hasta") or r["hasta"] >= hoy)]

    if quiere("aportacion"):
        hoy_toca = [r for r in vig if int(r["dia"]) == int(hoy[8:10])]
        if hoy_toca:
            txt = ", ".join(f"{eur(r['importe'])} a {nombres.get(r['activo'], r['activo'])}" for r in hoy_toca)
            avisos.append({"title": "Hoy toca tu aportación", "body": txt + ". Panoja la apunta sola.", "tag": "aportacion"})

    ops = operaciones(d, P, hoy)
    if quiere("ejecutada"):
        nuevas = []
        for o in ops:
            if o.get("plan") and not o.get("ajustado") and o.get("fprecio"):
                nueva = o["fprecio"] not in (P_prev.h.get(o["activo"]) or {})
                if nueva and o["fprecio"] >= sumar_dias(hoy, -10):
                    nuevas.append(o)
        if nuevas:
            txt = "; ".join(f"{nombres.get(o['activo'], o['activo'])} del {fcorta(o['fechaPlan'])} a {eur(o['precio'], 3)}" for o in nuevas)
            avisos.append({"title": "Ya hay precio de tu aportación", "body": txt + ". Si tu bróker te dio otras participaciones, toca Ajustar en Panoja.", "tag": "ejecutada"})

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

    b = d.get("banco") or {}
    if b.get("estado") == "conectado" and b.get("valid_until"):
        quedan = (dt.date.fromisoformat(b["valid_until"][:10]) - dt.date.fromisoformat(hoy)).days
        if quedan in (7, 3, 1):
            avisos.append({"title": "Renueva la conexión con tu banco", "body": f"El permiso para leer tus movimientos caduca en {quedan} día{'s' if quedan > 1 else ''}. En GitHub: Actions → Conectar banco → Run workflow, y autoriza desde Panoja.", "tag": "banco"})
    elif b.get("estado") == "caducado" and hoy[8:10] in ("01", "15"):
        avisos.append({"title": "Tu banco ya no está conectado", "body": "Panoja no puede leer tus movimientos. Renueva el permiso: Actions → Conectar banco.", "tag": "banco"})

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
        ing, gas, n = totales_mes(d, ym, ayer)
        if n and ing:
            partes.append(f"ahorraste el {round((ing - gas) / ing * 100)} % de lo que ingresaste")
        partes.append("¿Siguen igual tus saldos? Revísalos en Ajustes")
        avisos.append({"title": f"Tu {MESES[int(ym[5:7]) - 1]} en Panoja", "body": ". ".join(x[:1].upper() + x[1:] for x in partes) + ".", "tag": "resumen"})
    return avisos


def presupuestos(d: dict) -> tuple[list[dict], dict | None]:
    """Avisos de presupuesto. Calcula con nucleo.js (node) para contar igual que la app."""
    if not (d.get("avisos") or {}).get("presupuesto", True) or not any(float(v or 0) > 0 for v in (d.get("presupuestos") or {}).values()):
        return [], None
    import subprocess
    try:
        r = subprocess.run(["node", str(RAIZ / "scripts" / "presupuesto.js")], input=json.dumps(d), capture_output=True,
                           text=True, timeout=60, env={**os.environ, "TZ": "Europe/Madrid"})
        res = json.loads(r.stdout)
    except Exception as e:  # noqa: BLE001
        print("Avisos: no se pudo calcular el presupuesto:", type(e).__name__, str(e)[:200])
        return [], None
    ym = res["ym"]
    previo = {k: v for k, v in ((d.get("banco") or {}).get("presuAvisos") or {}).items() if k.startswith(ym + "|")}
    nuevo, pasados, llenos = dict(previo), [], []
    for x in res["items"]:
        nivel = 100 if x["p"] >= 1 else 80 if x["p"] >= 0.8 else 0
        k = f"{ym}|{x['cat']}"
        if nivel > int(previo.get(k) or 0):
            nuevo[k] = nivel
            (pasados if nivel == 100 else llenos).append(x)
    avisos = []
    if pasados:
        avisos.append({"title": "Te has pasado del presupuesto",
                       "body": "; ".join(f"{x['cat']}: {eur(x['gastado'])} de {eur(x['tope'])}" for x in pasados) + ".", "tag": "presupuesto"})
    if llenos:
        avisos.append({"title": "Presupuesto casi agotado",
                       "body": "; ".join(f"{x['cat']}: llevas {eur(x['gastado'])} de {eur(x['tope'])} ({round(x['p'] * 100)} %)" for x in llenos)
                       + ". Aún queda mes.", "tag": "presupuesto80"})
    return avisos, (nuevo if nuevo != previo else None)


def rarezas(d: dict) -> tuple[list[dict], list | None]:
    """Cargos raros de los últimos días (misma lógica que la app, con node)."""
    if not (d.get("avisos") or {}).get("rarezas", True):
        return [], None
    import subprocess
    try:
        r = subprocess.run(["node", str(RAIZ / "scripts" / "rarezas.js")], input=json.dumps(d), capture_output=True,
                           text=True, timeout=60, env={**os.environ, "TZ": "Europe/Madrid"})
        items = json.loads(r.stdout)
    except Exception as e:  # noqa: BLE001
        print("Avisos: no se pudieron revisar los cargos:", type(e).__name__, str(e)[:200])
        return [], None
    ya = list((d.get("banco") or {}).get("rarezasAvisadas") or [])
    nuevos = [x for x in items if x["id"] not in ya]
    if not nuevos:
        return [], None
    avisos = []
    for x in nuevos[:3]:
        if x["tipo"] == "subida":
            avisos.append({"title": f"{x['nombre']} te cobra más", "body": f"{eur(x['importe'], 2)} el {fcorta(x['fecha'])}; antes, {eur(x['antes'], 2)}.", "tag": "raro-" + x["id"]})
        elif x["tipo"] == "nuevo":
            avisos.append({"title": "Nuevo cargo fijo", "body": f"{x['nombre']}: {eur(x['importe'], 2)} dos meses seguidos. ¿Es una suscripción que quieres mantener?", "tag": "raro-" + x["id"]})
        else:
            avisos.append({"title": "Pago grande", "body": f"{x['nombre']}: {eur(x['importe'], 2)} el {fcorta(x['fecha'])}. Mucho más de lo normal; ¿lo reconoces?", "tag": "raro-" + x["id"]})
    return avisos, (ya + [x["id"] for x in nuevos])[-150:]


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
            print(f"Avisos: no se pudo enviar ({code}). {'La suscripción ha caducado: vuelve a activar los avisos en Panoja.' if code in (404, 410) else e}")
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
    av_presu, estado_presu = presupuestos(d)
    av_raro, estado_raro = rarezas(d)
    avisos += av_presu + av_raro
    if os.environ.get("AVISO_PRUEBA") == "1":
        avisos.append({"title": "Panoja", "body": "Aviso de prueba desde GitHub: todo funciona.", "tag": "prueba"})
    if not avisos:
        print("Avisos: hoy no hay nada que avisar.")
        return 0
    enviar(d, avisos)
    guardar = {}
    if estado_presu is not None:
        guardar["presuAvisos"] = estado_presu
    if estado_raro is not None:
        guardar["rarezasAvisadas"] = estado_raro
    if guardar:
        try:
            sys.path.insert(0, str(Path(__file__).resolve().parent))
            from banco import nube_rpc, clave  # noqa: E402
            nube_rpc("panoja_extra_set", {"p_token": clave(), "p_banco": guardar, "p_nuevos": []})
        except Exception as e:  # noqa: BLE001
            print("Avisos: no se pudo guardar qué se ha avisado:", type(e).__name__, str(e)[:200])
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:  # noqa: BLE001  (los avisos nunca deben romper la descarga de precios)
        print("Avisos: fallo", type(e).__name__, str(e)[:300])
        sys.exit(0)
