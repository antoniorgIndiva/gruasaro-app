from __future__ import annotations

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from .db import get_db
from .models import Usuario
from .security import leer_token


def usuario_actual(request: Request, db: Session = Depends(get_db)) -> Usuario:
    h = request.headers.get("Authorization", "")
    datos = leer_token(h[7:]) if h.startswith("Bearer ") else None
    if not datos:
        raise HTTPException(401, "Sesión no válida")
    uid, version = datos
    u = db.get(Usuario, uid)
    if not u or not u.activo or u.token_version != version:
        raise HTTPException(401, "Sesión no válida")
    return u


def con_rol(*roles: str):
    def dep(u: Usuario = Depends(usuario_actual)) -> Usuario:
        if not set(roles) & set(u.roles):
            raise HTTPException(403, "No tienes permiso para esto")
        return u
    return dep


GESTION = ("encargado", "oficina")


def es_gestion(u: Usuario) -> bool:
    return bool(set(GESTION) & set(u.roles))


def es_encargado(u: Usuario) -> bool:
    """La oficina solo factura: agenda, gastos, camiones, jornadas y equipo son del encargado."""
    return "encargado" in u.roles


solo_encargado = con_rol("encargado")
