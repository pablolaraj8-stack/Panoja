"""Acceso a tu nube (Supabase) desde las Actions. Necesita el secreto PANOJA_CLAVE."""

from __future__ import annotations

import json
import os
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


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
        raise SystemExit("Falta el secreto PANOJA_CLAVE.")
    return k
