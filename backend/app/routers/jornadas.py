from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import es_encargado, es_gestion, usuario_actual
from ..fichajes import fecha_local
from ..models import Jornada, Usuario, Vehiculo
from ..schemas import JornadaCierreIn, JornadaIn, JornadaOut

router = APIRouter(prefix="/api/jornadas", tags=["jornadas"])


def _hora_razonable(ts: datetime) -> None:
    ahora = datetime.now(timezone.utc)
    if ts.tzinfo is None:
        raise HTTPException(422, "La hora debe incluir la zona horaria")
    if ts > ahora + timedelta(minutes=5) or ts < ahora - timedelta(days=7):
        raise HTTPException(422, "La hora de la jornada no es válida: revisa la hora del móvil")


@router.post("", response_model=JornadaOut)
def empezar(d: JornadaIn, response: Response, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    existente = db.get(Jornada, d.id)
    if existente:                                   # reenvío desde la cola sin conexión: no se duplica
        if existente.usuario_id != u.id:
            raise HTTPException(409, "Identificador en uso")
        return existente
    _hora_razonable(d.inicio)
    if not db.get(Vehiculo, d.vehiculo_id):
        raise HTTPException(404, "Camión no encontrado")
    abierta = db.scalars(select(Jornada).where(Jornada.usuario_id == u.id, Jornada.fin.is_(None))).first()
    if abierta:
        raise HTTPException(409, "Ya tienes una jornada abierta: ciérrala antes de empezar otra")
    j = Jornada(id=d.id, usuario_id=u.id, vehiculo_id=d.vehiculo_id, inicio=d.inicio, km_inicio=d.km_inicio,
                fecha=fecha_local(d.inicio))
    db.add(j)
    db.commit()
    response.status_code = 201
    return j


@router.post("/{jid}/cerrar", response_model=JornadaOut)
def cerrar(jid: uuid.UUID, d: JornadaCierreIn, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    j = db.get(Jornada, jid)
    if not j or (j.usuario_id != u.id and not es_encargado(u)):
        raise HTTPException(404, "Jornada no encontrada")
    if j.fin is not None:                            # ya cerrada (reenvío): devolver tal cual
        return j
    _hora_razonable(d.fin)
    if d.fin < j.inicio:
        raise HTTPException(422, "La hora de cierre es anterior a la de inicio")
    if d.km_fin < j.km_inicio:
        raise HTTPException(422, "Los km de llegada no pueden ser menos que los de salida")
    for k, v in d.model_dump().items():
        setattr(j, k, v)
    db.commit()
    return j


@router.get("", response_model=list[JornadaOut])
def listar(desde: date, hasta: date, usuario_id: uuid.UUID | None = None,
           u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    if (hasta - desde).days > 92:
        raise HTTPException(400, "Consulta como máximo tres meses")
    q = select(Jornada).where(Jornada.fecha >= desde, Jornada.fecha <= hasta)
    if not es_encargado(u):
        q = q.where(Jornada.usuario_id == u.id)
    elif usuario_id:
        q = q.where(Jornada.usuario_id == usuario_id)
    return db.scalars(q.order_by(Jornada.inicio.desc())).all()


@router.get("/abierta", response_model=JornadaOut | None)
def abierta(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    return db.scalars(select(Jornada).where(Jornada.usuario_id == u.id, Jornada.fin.is_(None))).first()
