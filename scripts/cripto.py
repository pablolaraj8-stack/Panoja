#!/usr/bin/env python3
"""Saldo real de bitcoin: Kraken (API de solo lectura) y Ledger (clave pública xpub, sin tocar el dispositivo).

  python3 scripts/cripto.py          # lee los saldos y los deja en tu nube (cada día, en la Action de precios)
  python3 scripts/cripto.py --prueba # solo los muestra

Secretos del repo (los que no pongas se ignoran):
  KRAKEN_KEY, KRAKEN_SECRET  → Kraken: Settings → API → clave con permiso "Query Funds" (nada más)
  LEDGER_XPUB                → Ledger Live: cuenta de Bitcoin → ⋯ → Editar cuenta → Avanzado → "xpub" (varias, separadas por comas)
  PANOJA_CLAVE               → para guardar en tu nube
El saldo se guarda en tu Supabase, nunca en el repo. La xpub permite ver tus direcciones, pero no mover fondos.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from banco import nube_rpc, clave  # noqa: E402

UA = {"User-Agent": "Panoja/1.0"}
EXPLORADORES = ["https://mempool.space/api", "https://blockstream.info/api"]
HUECO = 20  # direcciones vacías seguidas para dar por terminada una cadena


def log(*a):
    print("Cripto:", *a, flush=True)


def http_json(url, data=None, headers=None, timeout=25):
    req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})}, method="POST" if data is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())


# ---------------------------------------------------------------- Kraken

def kraken() -> dict:
    key, sec = (os.environ.get("KRAKEN_KEY") or "").strip(), (os.environ.get("KRAKEN_SECRET") or "").strip()
    if not key or not sec:
        return {}
    ruta = "/0/private/Balance"
    nonce = str(int(time.time() * 1000))
    cuerpo = urllib.parse.urlencode({"nonce": nonce})
    firma = hmac.new(base64.b64decode(sec), ruta.encode() + hashlib.sha256((nonce + cuerpo).encode()).digest(), hashlib.sha512)
    r = http_json("https://api.kraken.com" + ruta, cuerpo.encode(), {
        "API-Key": key, "API-Sign": base64.b64encode(firma.digest()).decode(),
        "Content-Type": "application/x-www-form-urlencoded"})
    if r.get("error"):
        raise RuntimeError("Kraken: " + ", ".join(r["error"]))
    btc = eur = 0.0
    for k, v in (r.get("result") or {}).items():
        base = k.split(".")[0].upper()
        if base in ("XXBT", "XBT"):
            btc += float(v)
        elif base in ("ZEUR", "EUR"):
            eur += float(v)
    return {"btc": round(btc, 8), "eur": round(eur, 2)}


# ---------------------------------------------------------------- Ledger (xpub)

VERSIONES = {"xpub": bytes.fromhex("0488b21e"), "ypub": bytes.fromhex("049d7cb2"), "zpub": bytes.fromhex("04b24746")}


def cambiar_version(k: str, a: str) -> str:
    from bip_utils import Base58Decoder, Base58Encoder
    raw = Base58Decoder.CheckDecode(k)
    return Base58Encoder.CheckEncode(VERSIONES[a] + raw[4:])


def direcciones(xpub: str, solo: str | None = None):
    """Generadores de direcciones por tipo. Ledger Live enseña "xpub" aunque la cuenta sea Native SegWit: probamos los tres."""
    from bip_utils import Bip44, Bip49, Bip84, Bip44Coins, Bip49Coins, Bip84Coins, Bip44Changes
    pref = xpub[:4]
    tipos = [solo] if solo else {"zpub": ["84"], "ypub": ["49"]}.get(pref, ["84", "49", "44"])
    clases = {"84": (Bip84, Bip84Coins.BITCOIN, "zpub"), "49": (Bip49, Bip49Coins.BITCOIN, "ypub"), "44": (Bip44, Bip44Coins.BITCOIN, "xpub")}
    for t in tipos:
        cls, coin, ver = clases[t]
        cuenta = cls.FromExtendedKey(cambiar_version(xpub, ver), coin)
        for cad in (Bip44Changes.CHAIN_EXT, Bip44Changes.CHAIN_INT):
            rama = cuenta.Change(cad)
            yield t, (lambda i, r=rama: r.AddressIndex(i).PublicKey().ToAddress())


def saldo_direccion(a: str) -> tuple[int, int]:
    err = None
    for base in EXPLORADORES:
        try:
            d = http_json(f"{base}/address/{a}", timeout=10)
            c, m = d["chain_stats"], d["mempool_stats"]
            return (c["funded_txo_sum"] - c["spent_txo_sum"] + m["funded_txo_sum"] - m["spent_txo_sum"],
                    c["tx_count"] + m["tx_count"])
        except Exception as e:  # probamos el siguiente explorador
            err = e
            time.sleep(1)
    raise RuntimeError(f"no se pudo leer {a[:10]}…: {err}")


def blockchair(xp: str, solo: str | None):
    """Una sola consulta: Blockchair entiende xpub/ypub/zpub. Si falla, escaneamos dirección a dirección."""
    claves = [cambiar_version(xp, {"84": "zpub", "49": "ypub", "44": "xpub"}[solo])] if solo else [xp] if xp[:4] != "xpub" else [cambiar_version(xp, "zpub"), cambiar_version(xp, "ypub"), xp]
    total = usadas = 0
    try:
        for k in claves:
            d = http_json(f"https://api.blockchair.com/bitcoin/dashboards/xpub/{k}?limit=0,0", timeout=30)["data"][k]["xpub"]
            total += int(d.get("balance") or 0); usadas += int(d.get("address_count") or 0)
        log(f"Ledger (Blockchair): {usadas} dirección(es) usadas.")
        return total, usadas
    except Exception as e:
        log(f"Blockchair no responde ({e}); escaneo dirección a dirección.")
        return None


def escanear(xp: str, solo: str | None):
    from concurrent.futures import ThreadPoolExecutor
    total = usadas = 0
    with ThreadPoolExecutor(8) as pool:
        for tipo, gen in direcciones(xp, solo):
            vacias, i = 0, 0
            while vacias < HUECO and i < 1000:
                lote = [gen(j) for j in range(i, i + HUECO)]
                for sats, ntx in pool.map(saldo_direccion, lote):
                    total += sats
                    if ntx:
                        usadas += 1; vacias = 0
                    else:
                        vacias += 1
                i += HUECO
    return total, usadas


def ledger() -> dict:
    import re
    bruto = os.environ.get("LEDGER_XPUB") or ""
    if not bruto.strip():
        return {}
    # Vale pegar la xpub sola o todo el bloque "Avanzado" de Ledger Live (JSON, comillas, espacios…)
    xpubs = list(dict.fromkeys(re.findall(r"[xyz]pub[1-9A-HJ-NP-Za-km-z]{100,112}", bruto)))
    if not xpubs:
        raise RuntimeError(f"LEDGER_XPUB no contiene ninguna xpub válida (empieza por «{bruto.strip()[:4]}…», {len(bruto.strip())} caracteres)")
    solo = "84" if ("native_segwit" in bruto or "84'" in bruto) else "49" if ("segwit" in bruto or "49'" in bruto) else "44" if ("legacy" in bruto or "44'" in bruto) else None
    total, usadas = 0, 0
    for xp in xpubs:
        r = blockchair(xp, solo)
        if r is not None:
            total += r[0]; usadas += r[1]
            continue
        total_xp, us_xp = escanear(xp, solo)
        total += total_xp; usadas += us_xp
    log(f"Ledger: {usadas} dirección(es) con movimientos.")
    return {"btc": round(total / 1e8, 8)}


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--prueba", action="store_true")
    args = ap.parse_args()
    hoy = dt.date.today().isoformat()
    previo = {}
    if not args.prueba:
        try:
            previo = ((nube_rpc("panoja_banco_get", {"p_token": clave()}) or {}).get("cripto") or {})
        except Exception as e:
            log("no se pudo leer el saldo anterior:", e)
    nuevo, fallos = {}, 0
    for nombre, fn in (("kraken", kraken), ("ledger", ledger)):
        try:
            r = fn()
            if r:
                nuevo[nombre] = {**r, "fecha": hoy}
                log(f"{nombre}: saldo leído.")  # sin importes: el registro de la Action es público
        except Exception as e:
            fallos += 1
            log(f"{nombre}: error: {e}")
            if previo.get(nombre):
                nuevo[nombre] = {**previo[nombre], "error": str(e)[:200]}
    if not nuevo:
        log("sin configurar (faltan KRAKEN_KEY/KRAKEN_SECRET o LEDGER_XPUB)")
        return
    if args.prueba:
        print(json.dumps(nuevo, indent=2))
        return
    nube_rpc("panoja_extra_set", {"p_token": clave(), "p_banco": {"cripto": nuevo}, "p_nuevos": []})
    log("guardado en tu nube.")
    if fallos:
        sys.exit(1)


if __name__ == "__main__":
    main()
