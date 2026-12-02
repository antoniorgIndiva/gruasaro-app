"""Agenda de portes."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import deca
from ..db import get_db
from ..deps import GESTION, con_rol, es_gestion, usuario_actual, es_encargado
from ..models import Cliente, Porte, Usuario, Vehiculo
from ..schemas import PorteIn, PorteOut

router = APIRouter(prefix="/api/portes", tags=["portes"])
gestion = con_rol("encargado")   # la oficina no lleva agenda ni gastos


def _comprobar(db: Session, d: PorteIn) -> None:
    c = db.get(Usuario, d.conductor_id)
    if not c or not c.activo:
        raise HTTPException(422, "Conductor no válido")
    if not db.get(Cliente, d.cliente_id):
        raise HTTPException(422, "Cliente no válido")
    if d.vehiculo_id and not db.get(Vehiculo, d.vehiculo_id):
        raise HTTPException(422, "Camión no válido")


def _emitir(p: Porte) -> None:
    r = deca.emitir(p)
    p.deca_numero, p.deca_url, p.deca_simulado = r.numero, r.url, r.simulado
    p.deca_emitido_en = datetime.now(timezone.utc)


@router.get("", response_model=list[PorteOut])
def listar(desde: date, hasta: date, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    if (hasta - desde).days > 92:
        raise HTTPException(400, "Consulta como máximo tres meses")
    q = select(Porte).where(Porte.fecha >= desde, Porte.fecha <= hasta, Porte.estado != "anulado")
    if not es_encargado(u):
        q = q.where(Porte.conductor_id == u.id)
    return db.scalars(q.order_by(Porte.fecha, Porte.hora)).all()


@router.post("", response_model=PorteOut, status_code=201)
def crear(d: PorteIn, u: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    _comprobar(db, d)
    p = Porte(**d.model_dump(exclude={"emitir_deca"}), creado_por=u.id, estado="pendiente")
    if d.emitir_deca:
        _emitir(p)
    db.add(p)
    db.commit()
    return p


@router.put("/{pid}", response_model=PorteOut)
def editar(pid: uuid.UUID, d: PorteIn, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    p = db.get(Porte, pid)
    if not p or p.estado == "anulado":
        raise HTTPException(404, "Porte no encontrado")
    if p.estado == "hecho":
        raise HTTPException(409, "Este porte ya tiene albarán: no se puede cambiar")
    _comprobar(db, d)
    cambia_transporte = any(getattr(p, k) != v for k, v in d.model_dump(include={"origen", "destino", "vehiculo_id", "cliente_id", "maquina"}).items())
    for k, v in d.model_dump(exclude={"emitir_deca"}).items():
        setattr(p, k, v)
    if (d.emitir_deca and not p.deca_numero) or (p.deca_numero and cambia_transporte):
        _emitir(p)       # con la API real, un cambio sería una nueva versión del mismo DeCA
    db.commit()
    return p


@router.delete("/{pid}", status_code=204)
def anular(pid: uuid.UUID, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    p = db.get(Porte, pid)
    if not p:
        raise HTTPException(404, "Porte no encontrado")
    if p.estado != "pendiente":
        raise HTTPException(409, "Solo se pueden borrar portes pendientes")
    p.estado = "anulado"
    db.commit()


@router.post("/{pid}/empezar", response_model=PorteOut)
def empezar(pid: uuid.UUID, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    p = db.get(Porte, pid)
    if not p or (p.conductor_id != u.id and not es_encargado(u)):
        raise HTTPException(404, "Porte no encontrado")
    if p.estado == "encurso":
        return p                                  # reenvío
    if p.estado != "pendiente":
        raise HTTPException(409, "Este porte ya está hecho")
    if not p.deca_numero:
        raise HTTPException(409, "Falta el DeCA de este porte: pídeselo al encargado antes de salir")
    p.estado, p.inicio = "encurso", datetime.now(timezone.utc)
    db.commit()
    return p


@router.post("/{pid}/deca", response_model=PorteOut)
def emitir_deca(pid: uuid.UUID, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    p = db.get(Porte, pid)
    if not p or p.estado == "anulado":
        raise HTTPException(404, "Porte no encontrado")
    if not p.deca_numero:
        _emitir(p)
        db.commit()
    return p


@router.post("/deca-pendientes", response_model=dict)
def emitir_pendientes(fecha: date, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    emitidos, fallidos = 0, []
    for p in db.scalars(select(Porte).where(Porte.fecha == fecha, Porte.deca_numero.is_(None),
                                            Porte.estado.in_(("pendiente", "encurso")))).all():
        try:
            _emitir(p); emitidos += 1
        except HTTPException as e:
            fallidos.append({"porte_id": str(p.id), "motivo": e.detail})
    db.commit()
    return {"emitidos": emitidos, "fallidos": fallidos}
