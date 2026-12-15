"""Vehículos y clientes."""
from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import false, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import GESTION, con_rol, usuario_actual
from ..models import Cliente, Jornada, Usuario, Vehiculo
from .cartrack import odometro
from ..schemas import ClienteIn, ClienteOut, UltimoKmOut, VehiculoIn, VehiculoOut

router = APIRouter(prefix="/api", tags=["maestros"])
gestion = con_rol(*GESTION)


# ── Vehículos ────────────────────────────────────────────
@router.get("/vehiculos", response_model=list[VehiculoOut])
def vehiculos(_: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    return db.scalars(select(Vehiculo).order_by(Vehiculo.nombre)).all()


@router.post("/vehiculos", response_model=VehiculoOut, status_code=201)
def crear_vehiculo(d: VehiculoIn, _: Usuario = Depends(con_rol("encargado")), db: Session = Depends(get_db)):
    v = Vehiculo(**d.model_dump())
    db.add(v)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Ya hay un vehículo con esa matrícula")
    return v


@router.put("/vehiculos/{vid}", response_model=VehiculoOut)
def editar_vehiculo(vid: uuid.UUID, d: VehiculoIn, _: Usuario = Depends(con_rol("encargado")), db: Session = Depends(get_db)):
    v = db.get(Vehiculo, vid)
    if not v:
        raise HTTPException(404, "Vehículo no encontrado")
    if d.remolque_de_id == vid:
        raise HTTPException(422, "Un vehículo no puede ir enganchado a sí mismo")
    for k, val in d.model_dump().items():
        setattr(v, k, val)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Ya hay un vehículo con esa matrícula")
    return v


@router.get("/vehiculos/{vid}/ultimo-km", response_model=UltimoKmOut)
def ultimo_km(vid: uuid.UUID, _: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    """Km para empezar la jornada: los del cuentakilómetros de Cartrack si está conectado y, si no,
    los del último cierre de jornada de ese camión."""
    v = db.get(Vehiculo, vid)
    if v and (km := odometro(v.matricula)) is not None:
        return UltimoKmOut(vehiculo_id=vid, km=round(km), fecha=None, conductor=None, fuente="cartrack")
    j = db.scalars(select(Jornada).where(Jornada.vehiculo_id == vid, Jornada.km_fin.is_not(None))
                   .order_by(Jornada.fin.desc()).limit(1)).first()
    if not j:
        return UltimoKmOut(vehiculo_id=vid, km=None, fecha=None, conductor=None)
    u = db.get(Usuario, j.usuario_id)
    return UltimoKmOut(vehiculo_id=vid, km=j.km_fin, fecha=j.fecha, conductor=u.nombre if u else None, fuente="cierre")


# ── Clientes ─────────────────────────────────────────────
@router.get("/clientes", response_model=list[ClienteOut])
def clientes(_: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    return db.scalars(select(Cliente).order_by(Cliente.nombre)).all()


def _duplicado(db: Session, d: ClienteIn, excepto: uuid.UUID | None = None) -> Cliente | None:
    q = select(Cliente).where((func.lower(Cliente.nombre) == d.nombre.lower()) |
                              ((Cliente.cif == d.cif) if d.cif else false()))
    if excepto:
        q = q.where(Cliente.id != excepto)
    return db.scalars(q).first()


@router.post("/clientes", response_model=ClienteOut, status_code=201)
def crear_cliente(d: ClienteIn, forzar: bool = False, _: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    """Cualquier usuario puede dar de alta un cliente (el conductor, si llega uno nuevo en ruta)."""
    if not forzar and (dup := _duplicado(db, d)):
        raise HTTPException(409, f'Ya existe "{dup.nombre}". Repite con forzar=true para darlo de alta igualmente.')
    c = Cliente(**d.model_dump())
    db.add(c)
    db.commit()
    return c


@router.put("/clientes/{cid}", response_model=ClienteOut)
def editar_cliente(cid: uuid.UUID, d: ClienteIn, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    c = db.get(Cliente, cid)
    if not c:
        raise HTTPException(404, "Cliente no encontrado")
    for k, val in d.model_dump().items():
        setattr(c, k, val)
    db.commit()
    return c
