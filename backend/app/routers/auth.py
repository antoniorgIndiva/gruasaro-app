from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import usuario_actual
from ..models import Usuario
from ..schemas import CambioPasswordIn, LoginIn, LoginOut, UsuarioOut
from ..security import check_password, crear_token, freno, hash_password, password_valida

router = APIRouter(prefix="/api/auth", tags=["acceso"])


def _ip(request: Request) -> str:
    # Caddy añade X-Forwarded-For; el backend solo es accesible a través de Caddy.
    return (request.headers.get("X-Forwarded-For") or (request.client.host if request.client else "?")).split(",")[0].strip()


@router.post("/login", response_model=LoginOut)
def login(datos: LoginIn, request: Request, db: Session = Depends(get_db)):
    nombre = datos.usuario.strip().lower()
    claves = (f"u:{nombre}", f"ip:{_ip(request)}")
    if freno.bloqueado(*claves):
        raise HTTPException(429, "Demasiados intentos. Espera 15 minutos.")
    u = db.scalar(select(Usuario).where(Usuario.usuario == nombre))
    if not check_password(datos.password, u.password_hash if u else None) or not u or not u.activo:
        freno.fallo(*claves)
        raise HTTPException(401, "Usuario o contraseña incorrectos")
    freno.acierto(*claves)
    return LoginOut(token=crear_token(u.id, u.token_version), usuario=UsuarioOut.model_validate(u))


@router.get("/yo", response_model=UsuarioOut)
def yo(u: Usuario = Depends(usuario_actual)):
    return u


@router.post("/password", response_model=LoginOut)
def cambiar_password(datos: CambioPasswordIn, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    if not check_password(datos.actual, u.password_hash):
        raise HTTPException(400, "La contraseña actual no es correcta")
    if motivo := password_valida(datos.nueva):
        raise HTTPException(400, motivo)
    u.password_hash = hash_password(datos.nueva)
    u.debe_cambiar_password = False
    u.token_version += 1                       # cierra las demás sesiones
    db.commit()
    return LoginOut(token=crear_token(u.id, u.token_version), usuario=UsuarioOut.model_validate(u))


@router.post("/salir-de-todo", status_code=204)
def cerrar_sesiones(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    u.token_version += 1
    db.commit()
