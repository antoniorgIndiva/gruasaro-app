from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import con_rol, usuario_actual
from ..models import Usuario
from ..schemas import ResetPasswordIn, UsuarioIn, UsuarioOut, UsuarioPatch
from ..security import hash_password, password_valida

router = APIRouter(prefix="/api/usuarios", tags=["usuarios"])
solo_encargado = con_rol("encargado")


@router.get("", response_model=list[UsuarioOut])
def listar(_: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    """Todos ven la lista (nombres para agenda y equipo); solo el encargado la modifica."""
    return db.scalars(select(Usuario).order_by(Usuario.nombre)).all()


@router.post("", response_model=UsuarioOut, status_code=201)
def crear(datos: UsuarioIn, _: Usuario = Depends(solo_encargado), db: Session = Depends(get_db)):
    if motivo := password_valida(datos.password):
        raise HTTPException(400, motivo)
    u = Usuario(**datos.model_dump(exclude={"password"}), password_hash=hash_password(datos.password),
                debe_cambiar_password=True)
    db.add(u)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Ya existe un usuario con ese nombre de acceso")
    return u


def _otros_encargados(db: Session, excepto: uuid.UUID) -> int:
    return len([u for u in db.scalars(select(Usuario).where(Usuario.activo, Usuario.id != excepto)).all()
                if "encargado" in u.roles])


@router.patch("/{uid}", response_model=UsuarioOut)
def modificar(uid: uuid.UUID, datos: UsuarioPatch, yo: Usuario = Depends(solo_encargado), db: Session = Depends(get_db)):
    u = db.get(Usuario, uid)
    if not u:
        raise HTTPException(404, "Usuario no encontrado")
    cambios = datos.model_dump(exclude_unset=True)
    pierde_encargado = ("roles" in cambios and "encargado" not in cambios["roles"]) or cambios.get("activo") is False
    if "encargado" in u.roles and pierde_encargado and _otros_encargados(db, u.id) == 0:
        raise HTTPException(400, "Tiene que quedar al menos un encargado activo")
    for k, v in cambios.items():
        setattr(u, k, v)
    if cambios.get("activo") is False:
        u.token_version += 1                     # le cierra la sesión en todos sus dispositivos
    db.commit()
    return u


@router.post("/{uid}/password", status_code=204)
def restablecer_password(uid: uuid.UUID, datos: ResetPasswordIn, _: Usuario = Depends(solo_encargado),
                         db: Session = Depends(get_db)):
    u = db.get(Usuario, uid)
    if not u:
        raise HTTPException(404, "Usuario no encontrado")
    if motivo := password_valida(datos.password):
        raise HTTPException(400, motivo)
    u.password_hash = hash_password(datos.password)
    u.debe_cambiar_password = True
    u.token_version += 1
    db.commit()
