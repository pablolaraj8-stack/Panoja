#!/usr/bin/env python3
"""Movimientos de Revolut (u otro banco europeo) por Open Banking, con Enable Banking (modo restringido, gratis).

  python3 scripts/banco.py --conectar   # pide permiso al banco: deja el enlace en Panoja y espera tu autorización
  python3 scripts/banco.py              # sincroniza los movimientos nuevos (cada día, en la Action de precios)

Secretos del repo: PANOJA_CLAVE, EB_APP_ID, EB_PRIVATE_KEY (el .pem que te da Enable Banking).
Los movimientos se guardan en tu Supabase (tabla panoja_extra), nunca en el repo.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
EB = "https://api.enablebanking.com"
PANOJA_URL = os.environ.get("PANOJA_URL", "https://pablolaraj8-stack.github.io/Panoja/")
BANCO = os.environ.get("BANCO_NOMBRE", "Revolut")
PAIS = os.environ.get("BANCO_PAIS", "ES")
ESPERA_MIN = 12


def log(*a):
    print("Banco:", *a, flush=True)


# ---------------------------------------------------------------- Supabase (tu nube)

def nube_rpc(fn: str, body: dict):
    nube = json.loads((RAIZ / "config" / "nube.json").read_text(encoding="utf-8"))
    req = urllib.request.Request(nube["url"].strip() + "/rest/v1/rpc/" + fn, data=json.dumps(body).encode(),
                                 headers={"apikey": nube["key"].strip(), "Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=30) as r:
        t = r.read().decode()
        return json.loads(t) if t else None


def clave() -> str:
    k = (os.environ.get("PANOJA_CLAVE") or "").strip()
    if not k:
        raise SystemExit("Banco: falta el secreto PANOJA_CLAVE.")
    return k


def banco_set(estado: dict, nuevos: list | None = None):
    nube_rpc("panoja_extra_set", {"p_token": clave(), "p_banco": estado, "p_nuevos": nuevos or []})


# ---------------------------------------------------------------- Enable Banking

def jwt() -> str:
    import jwt as pyjwt  # PyJWT
    app_id = (os.environ.get("EB_APP_ID") or "").strip()
    key = (os.environ.get("EB_PRIVATE_KEY") or "").strip()
    if not app_id or not key:
        raise SystemExit("Banco: faltan los secretos EB_APP_ID y/o EB_PRIVATE_KEY.")
    if "\\n" in key and "\n" not in key:
        key = key.replace("\\n", "\n")
    ahora = int(time.time())
    return pyjwt.encode({"iss": "enablebanking.com", "aud": "api.enablebanking.com", "iat": ahora, "exp": ahora + 3600},
                        key, algorithm="RS256", headers={"kid": app_id})


def eb(metodo: str, ruta: str, body: dict | None = None, query: dict | None = None):
    url = EB + ruta + ("?" + urllib.parse.urlencode(query) if query else "")
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, method=metodo,
                                 headers={"Authorization": "Bearer " + jwt(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode() or "null")
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{metodo} {ruta} → {e.code}: {e.read().decode()[:400]}") from None


def buscar_banco() -> dict:
    for pais in (PAIS, "LT"):
        lista = eb("GET", "/aspsps", query={"country": pais}).get("aspsps") or []
        for a in lista:
            if BANCO.lower() in (a.get("name") or "").lower():
                return {"name": a["name"], "country": a.get("country") or pais}
    raise RuntimeError(f"No encuentro {BANCO} en Enable Banking ({PAIS}).")


# ---------------------------------------------------------------- conectar

def conectar() -> None:
    aspsp = buscar_banco()
    state = "pj-" + uuid.uuid4().hex
    url = None
    for dias in (180, 90):
        hasta = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=dias)).isoformat(timespec="seconds")
        try:
            url = eb("POST", "/auth", {"access": {"valid_until": hasta}, "aspsp": aspsp, "state": state,
                                       "redirect_url": PANOJA_URL, "psu_type": "personal"})["url"]
            break
        except RuntimeError as e:
            log(f"no acepta {dias} días:", e)
    if not url:
        raise RuntimeError("El banco no ha aceptado la petición de permiso.")
    banco_set({"estado": "esperando", "state": state, "auth_url": url, "auth_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
               "banco": aspsp["name"], "error": None})
    log(f"Enlace listo. Abre Panoja → Ajustes → Movimientos del banco y toca «Autorizar en {aspsp['name']}» (tienes {ESPERA_MIN} minutos).")
    log(url)
    limite = time.time() + ESPERA_MIN * 60
    code = None
    while time.time() < limite:
        b = nube_rpc("panoja_banco_get", {"p_token": clave()}) or {}
        if b.get("state") == state and b.get("code"):
            code = b["code"]
            break
        time.sleep(5)
    if not code:
        banco_set({"estado": "sin_conectar", "auth_url": None, "state": None, "error": "No se autorizó a tiempo. Vuelve a lanzar «Conectar banco»."})
        raise SystemExit("Banco: no llegó la autorización a tiempo.")
    s = eb("POST", "/sessions", {"code": code})
    cuentas = [{"uid": a["uid"], "nombre": a.get("name") or a.get("product") or "", "moneda": a.get("currency")} for a in s.get("accounts") or []]
    banco_set({"estado": "conectado", "session_id": s["session_id"], "cuentas": cuentas, "valid_until": (s.get("access") or {}).get("valid_until"),
               "conectado_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "auth_url": None, "state": None, "code": None, "error": None})
    log(f"Conectado: {len(cuentas)} cuenta(s). Primera sincronización…")
    sincronizar()


# ---------------------------------------------------------------- sincronizar

def a_apunte(t: dict) -> dict | None:
    try:
        imp = abs(float((t.get("transaction_amount") or {}).get("amount")))
    except (TypeError, ValueError):
        return None
    if not imp:
        return None
    tipo = "ingreso" if t.get("credit_debit_indicator") == "CRDT" else "gasto"
    otro = (t.get("creditor") if tipo == "gasto" else t.get("debtor")) or {}
    rem = t.get("remittance_information") or []
    comercio = (otro.get("name") or (" ".join(rem) if isinstance(rem, list) else str(rem)) or t.get("note") or "").strip()
    fecha = t.get("booking_date") or t.get("value_date") or t.get("transaction_date")
    ref = t.get("entry_reference") or t.get("transaction_id") or hashlib.sha1(json.dumps(t, sort_keys=True).encode()).hexdigest()[:16]
    moneda = (t.get("transaction_amount") or {}).get("currency") or "EUR"
    return {"id": "eb:" + str(ref), "fecha": fecha, "tipo": tipo, "importe": round(imp, 2), "comercio": comercio[:80],
            "origen": "banco", **({"moneda": moneda} if moneda != "EUR" else {})}


def duplicado(n: dict, existentes: list[dict], recurrentes: list[dict]) -> bool:
    """Evita apuntar dos veces lo que ya entró por Apple Pay, a mano o como gasto fijo."""
    f = dt.date.fromisoformat(n["fecha"])
    for x in existentes:
        if x.get("tipo") != n["tipo"] or abs(float(x.get("importe") or 0) - n["importe"]) > 0.005 or x.get("origen") == "banco":
            continue
        try:
            if abs((dt.date.fromisoformat(x["fecha"]) - f).days) <= 3:
                x["origen"] = "banco"  # una coincidencia solo tapa un movimiento
                return True
        except (KeyError, ValueError):
            pass
    for r in recurrentes:
        if r.get("tipo") == n["tipo"] and abs(float(r.get("importe") or 0) - n["importe"]) < 0.005 \
                and r.get("desde", "9") <= n["fecha"] and (not r.get("hasta") or r["hasta"] >= n["fecha"]) \
                and n["fecha"][:7] not in (r.get("_vistos") or []):
            r.setdefault("_vistos", []).append(n["fecha"][:7])
            return True
    return False


def movimientos_cuenta(uid: str, desde: str):
    ck = None
    for _ in range(80):
        q = {"date_from": desde, "transaction_status": "BOOK"}
        if ck:
            q["continuation_key"] = ck
        r = eb("GET", f"/accounts/{uid}/transactions", query=q)
        yield from r.get("transactions") or []
        ck = r.get("continuation_key")
        if not ck:
            break


PREF_SALDO = ["ITAV", "CLAV", "ITBD", "XPCD", "CLBD", "OPBD", "OTHR"]


def leer_saldos(cuentas: list[dict]) -> dict | None:
    """Saldo de cada cuenta (para que la liquidez de Panoja sea automática). Si falla, no estropea la sincronización."""
    out = []
    for c in cuentas:
        try:
            bs = eb("GET", f"/accounts/{c['uid']}/balances").get("balances") or []
        except Exception as e:  # noqa: BLE001
            log(f"saldo de {c.get('nombre') or c['uid'][:6]}: {e}")
            continue
        if not bs:
            continue
        bs.sort(key=lambda x: PREF_SALDO.index(x.get("balance_type")) if x.get("balance_type") in PREF_SALDO else 99)
        a = bs[0].get("balance_amount") or {}
        try:
            saldo = round(float(a.get("amount")), 2)
        except (TypeError, ValueError):
            continue
        out.append({"uid": c["uid"], "nombre": c.get("nombre") or "", "moneda": a.get("currency") or c.get("moneda") or "EUR", "saldo": saldo})
    if not out:
        return None
    log(f"saldo leído de {len(out)} cuenta(s).")  # sin importes: el registro de la Action es público
    return {"fecha": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "cuentas": out}


def sincronizar() -> None:
    b = nube_rpc("panoja_banco_get", {"p_token": clave()}) or {}
    if b.get("estado") != "conectado" or not b.get("session_id"):
        log("no hay banco conectado; nada que hacer.")
        return
    if b.get("valid_until") and b["valid_until"] < dt.datetime.now(dt.timezone.utc).isoformat():
        banco_set({"estado": "caducado", "error": "El permiso del banco ha caducado. Renuévalo con «Conectar banco»."})
        log("permiso caducado.")
        return
    datos = nube_rpc("panoja_get", {"p_token": clave()}) or {}
    existentes = [dict(x) for x in (datos.get("dinero") or []) + (datos.get("externos") or [])]
    ids = set(b.get("ids") or []) | {x.get("id") for x in existentes}
    recurrentes = [dict(r) for r in datos.get("recurrentes") or []]
    hoy = dt.date.today()
    desde = b.get("desde") or (hoy - dt.timedelta(days=60)).isoformat()
    nuevos, vistos = [], []
    # De qué cuenta es cada movimiento (para apartar las cuentas compartidas). La primera vez se rellena hacia atrás.
    ids_cuenta = {k: list(v) for k, v in (b.get("idsCuenta") or {}).items()}
    try:
        if not b.get("mapaCuentas"):
            for c in b.get("cuentas") or []:
                l = ids_cuenta.setdefault(c["uid"], [])
                for dias in (400, 89):  # pasados 5 min del permiso, el banco solo deja ver ~90 días
                    try:
                        for t in movimientos_cuenta(c["uid"], (hoy - dt.timedelta(days=dias)).isoformat()):
                            n = a_apunte(t)
                            if n and n["id"] not in l:
                                l.append(n["id"])
                        break
                    except RuntimeError as e:
                        log(f"historial de {dias} días no disponible: {str(e)[:120]}")
            log("movimientos asignados a su cuenta.")
        for c in b.get("cuentas") or []:
            l = ids_cuenta.setdefault(c["uid"], [])
            for t in movimientos_cuenta(c["uid"], desde):
                n = a_apunte(t)
                if not n or not n["fecha"]:
                    continue
                if n["id"] not in l:
                    l.append(n["id"])
                if n["id"] in ids:
                    continue
                n["cuenta"] = c["uid"]
                ids.add(n["id"]); vistos.append(n["id"])
                if not duplicado(n, existentes, recurrentes):
                    nuevos.append(n)
    except RuntimeError as e:
        msg = str(e)
        if any(x in msg for x in ("401", "403", "EXPIRED", "expired", "Session")):
            banco_set({"estado": "caducado", "error": "El banco ha cerrado el permiso. Renuévalo con «Conectar banco»."})
        else:
            banco_set({"error": msg[:300]})
        raise
    todos_ids = (list(b.get("ids") or []) + vistos)[-3000:]
    saldos = leer_saldos(b.get("cuentas") or [])
    banco_set({**({"saldos": saldos} if saldos else {}), "idsCuenta": {k: v[-3000:] for k, v in ids_cuenta.items()}, "mapaCuentas": True, "ids": todos_ids, "desde": (hoy - dt.timedelta(days=7)).isoformat(),
               "ultima": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "error": None}, nuevos)
    log(f"{len(nuevos)} movimiento(s) nuevo(s); {len(vistos) - len(nuevos)} ya estaban apuntados.")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--conectar", action="store_true")
    a = ap.parse_args()
    try:
        conectar() if a.conectar else sincronizar()
    except SystemExit as e:
        print(e); return 0 if not a.conectar else 1
    except Exception as e:  # noqa: BLE001
        log("fallo", type(e).__name__, str(e)[:400])
        return 1 if a.conectar else 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
