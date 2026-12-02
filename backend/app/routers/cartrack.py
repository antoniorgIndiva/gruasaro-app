"""Posición de los camiones, leída del servicio interno de sincronización con Cartrack.
La clave de Cartrack vive solo en ese servicio; la app nunca la ve."""
from __future__ import annotations

import re

import httpx
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..deps import GESTION, con_rol, usuario_actual
from ..models import Usuario, Vehiculo

router = APIRouter(prefix="/api/cartrack", tags=["cartrack"])
norm = lambda m: re.sub(r"[^A-Z0-9]", "", (m or "").upper())


def _consultar(ruta: str) -> list | dict | None:
    s = get_settings()
    if not s.cartrack_url:
        return None
    try:
        r = httpx.get(s.cartrack_url + ruta, headers={"Authorization": f"Bearer {s.cartrack_token}"}, timeout=5)
        return r.json() if r.status_code == 200 else None
    except (httpx.HTTPError, ValueError):
        return None


def odometro(matricula: str | None) -> float | None:
    if not matricula:
        return None
    d = _consultar(f"/api/vehiculos/{norm(matricula)}/odometro")
    return float(d["odometro_km"]) if isinstance(d, dict) and d.get("odometro_km") is not None else None


@router.get("/vehiculos")
def vehiculos(_: Usuario = Depends(con_rol(*GESTION)), db: Session = Depends(get_db)):
    datos = _consultar("/api/vehiculos")
    if datos is None:
        return {"configurado": bool(get_settings().cartrack_url), "vehiculos": []}
    por_mat = {norm(v.matricula): v for v in db.scalars(select(Vehiculo)).all() if v.matricula}
    out = []
    for d in datos:
        v = por_mat.get(norm(d.get("matricula")))
        if v:
            out.append({**d, "vehiculo_id": str(v.id)})
    return {"configurado": True, "vehiculos": out}
