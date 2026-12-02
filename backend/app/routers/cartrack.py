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


def _hoy() -> str:
    from datetime import datetime
    return datetime.now(get_settings().zona).date().isoformat()


@router.get("/vehiculos")
def vehiculos(_: Usuario = Depends(con_rol(*GESTION)), db: Session = Depends(get_db)):
    """Todos los camiones que ve Cartrack. Los que están en la flota llevan su vehiculo_id;
    los que no, salen igual (para poder darlos de alta)."""
    datos = _consultar("/api/vehiculos")
    if datos is None:
        return {"configurado": bool(get_settings().cartrack_url), "vehiculos": []}
    resumen = {norm(r.get("matricula")): r for r in (_consultar(f"/api/resumen-dia?fecha={_hoy()}") or [])}
    por_mat = {norm(v.matricula): v for v in db.scalars(select(Vehiculo)).all() if v.matricula}
    out = []
    for d in datos:
        m = norm(d.get("matricula"))
        v = por_mat.get(m)
        r = resumen.get(m) or {}
        out.append({**d, "contacto": bool(d.get("contacto")), "vehiculo_id": str(v.id) if v else None,
                    "nombre": v.nombre if v else None, "km_hoy": r.get("km") or 0,
                    "marcha_hoy_s": r.get("segundos_marcha") or 0, "viajes_hoy": r.get("viajes") or 0})
    return {"configurado": True, "vehiculos": out}


COLORES = {"white": "Blanco", "black": "Negro", "red": "Rojo", "blue": "Azul", "green": "Verde", "yellow": "Amarillo",
           "orange": "Naranja", "grey": "Gris", "gray": "Gris", "silver": "Plata", "brown": "Marrón"}
CAMPOS = ("marca", "modelo", "anio", "color", "bastidor", "cartrack_id")


@router.post("/importar")
def importar(_: Usuario = Depends(con_rol(*GESTION)), db: Session = Depends(get_db)):
    """Da de alta en la flota los camiones de Cartrack que aún no están (por matrícula), con su marca, modelo,
    año, color y bastidor. A los que ya están les completa esos datos si les faltan (no pisa lo escrito a mano)."""
    from fastapi import HTTPException
    datos = _consultar("/api/catalogo") or _consultar("/api/vehiculos")
    if datos is None:
        raise HTTPException(503, "No se puede leer Cartrack ahora mismo")
    existentes = db.scalars(select(Vehiculo)).all()
    por_mat = {norm(v.matricula): v for v in existentes if v.matricula}
    numeros = [int(x) for v in existentes for x in re.findall(r"\d+", v.nombre or "")[:1]]
    n = max(numeros, default=0)
    nuevos, actualizados = [], []
    for d in sorted(datos, key=lambda x: x.get("matricula") or ""):
        m = norm(d.get("matricula"))
        if not m:
            continue
        ficha = {k: d.get(k) for k in CAMPOS}
        if ficha.get("color"):
            ficha["color"] = COLORES.get(str(ficha["color"]).lower(), ficha["color"])
        v = por_mat.get(m)
        if v is None:
            n += 1
            v = Vehiculo(nombre=d.get("nombre") or f"Camión {n}", matricula=m, activo=True,
                         **{k: x for k, x in ficha.items() if x is not None})
            db.add(v); nuevos.append(v); por_mat[m] = v
        else:
            cambios = {k: x for k, x in ficha.items() if x is not None and getattr(v, k) in (None, "")}
            for k, x in cambios.items():
                setattr(v, k, x)
            if cambios:
                actualizados.append(v)
    db.commit()
    f = lambda v: {"id": str(v.id), "nombre": v.nombre, "matricula": v.matricula}
    return {"creados": [f(v) for v in nuevos], "actualizados": [f(v) for v in actualizados]}
