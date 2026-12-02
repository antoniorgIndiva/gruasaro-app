"""Fondo del mapa. Con GOOGLE_MAPS_KEY se usa el satélite de Google (Map Tiles API, con su sesión);
sin clave, la ortofoto del PNOA (IGN), que es gratuita.

La clave va al navegador para pedir las teselas: restríngela en Google Cloud al dominio de la app y a la Map Tiles API."""
from __future__ import annotations

import threading
import time

import httpx
from fastapi import APIRouter, Depends

from ..config import get_settings
from ..deps import usuario_actual
from ..models import Usuario

router = APIRouter(prefix="/api/mapa", tags=["mapa"])
_cache: dict = {}
_lock = threading.Lock()


def _sesion_google(key: str) -> dict | None:
    with _lock:
        c = _cache.get(key)
        if c and c["expira"] - time.time() > 86400:          # se renueva un día antes de caducar
            return c
        try:
            r = httpx.post(f"https://tile.googleapis.com/v1/createSession?key={key}", timeout=10,
                           json={"mapType": "satellite", "language": "es-ES", "region": "ES",
                                 "layerTypes": ["layerRoadmap"], "overlay": False, "scale": "scaleFactor2x", "highDpi": True})
            r.raise_for_status()
            d = r.json()
            c = {"sesion": d["session"], "expira": int(d.get("expiry", time.time() + 7 * 86400))}
            _cache[key] = c
            return c
        except (httpx.HTTPError, KeyError, ValueError):
            return None


@router.get("/config")
def config(_: Usuario = Depends(usuario_actual)):
    key = get_settings().google_maps_key
    if key and (s := _sesion_google(key)):
        return {"proveedor": "google", "clave": key, "sesion": s["sesion"]}
    return {"proveedor": "pnoa"}
