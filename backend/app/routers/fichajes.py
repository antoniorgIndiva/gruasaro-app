"""Registro de jornada. Los fichajes nunca se modifican: se corrigen o anulan con filas nuevas."""
from __future__ import annotations

import base64
import binascii
import calendar
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..deps import con_rol, es_encargado, es_gestion, usuario_actual
from ..fichajes import (SIGUIENTE, calcular_dia, estado, fecha_local, marcas_del_dia, secuencia_valida, validas)
from ..models import Fichaje, FirmaRegistro, Usuario
from ..pdf import pdf_registro
from ..schemas import (AnulacionIn, CorreccionIn, DiaOut, EstadoFichajeOut, FichajeIn, FichajeOut, FirmaIn, MesOut)

router = APIRouter(prefix="/api/fichajes", tags=["fichajes"])
solo_encargado = con_rol("encargado")


def _bloquear_usuario(db: Session, usuario_id: uuid.UUID) -> None:
    """Serializa los fichajes de un mismo trabajador para que dos envíos simultáneos no se crucen."""
    db.execute(select(Usuario.id).where(Usuario.id == usuario_id).with_for_update())


def _out(f: Fichaje, anulados: set[uuid.UUID]) -> FichajeOut:
    o = FichajeOut.model_validate(f)
    o.anulado = f.id in anulados
    return o


@router.post("", response_model=FichajeOut)
def fichar(d: FichajeIn, response: Response, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    s = get_settings()
    existente = db.get(Fichaje, d.id)
    if existente:                                    # reenvío desde la cola sin conexión
        if existente.usuario_id != u.id:
            raise HTTPException(409, "Identificador en uso")
        return _out(existente, set())
    from ..models import Empresa
    if not (e := db.get(Empresa, 1)) or not e.fichajes_activo:
        raise HTTPException(409, "El registro de jornada (fichajes) está desactivado en la empresa")
    if d.ts.tzinfo is None:
        raise HTTPException(422, "La hora debe incluir la zona horaria")
    ahora = datetime.now(timezone.utc)
    if d.ts > ahora + timedelta(minutes=s.fichaje_futuro_max_min):
        raise HTTPException(422, "La hora del móvil va adelantada: revísala y vuelve a fichar")
    if d.ts < ahora - timedelta(days=s.fichaje_atraso_max_dias):
        raise HTTPException(422, "Fichaje demasiado antiguo: pide al encargado que lo añada como corrección")
    _bloquear_usuario(db, u.id)
    fecha = fecha_local(d.ts)
    marcas, anulados = marcas_del_dia(db, u.id, fecha)
    vivas = validas(marcas, anulados)
    if vivas and d.ts < vivas[-1].ts:
        raise HTTPException(409, "Hay un fichaje posterior a este: pide al encargado que lo corrija")
    est, _ = estado(vivas)
    if d.tipo not in SIGUIENTE[est]:
        raise HTTPException(409, f"No puedes fichar «{d.tipo}» ahora (estado actual: {est})")
    f = Fichaje(id=d.id, usuario_id=u.id, tipo=d.tipo, fecha=fecha, ts=d.ts, origen="app", creado_por=u.id)
    db.add(f)
    db.commit()
    db.refresh(f)
    response.status_code = 201
    return _out(f, set())


@router.get("/estado", response_model=EstadoFichajeOut)
def mi_estado(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    hoy = fecha_local(datetime.now(timezone.utc))
    marcas, anulados = marcas_del_dia(db, u.id, hoy)
    vivas = validas(marcas, anulados)
    est, desde = estado(vivas)
    return EstadoFichajeOut(estado=est, desde=desde, minutos_hoy=calcular_dia(vivas, hoy).minutos_trabajo)


@router.get("/equipo", response_model=dict[str, EstadoFichajeOut])
def estado_equipo(_: Usuario = Depends(con_rol("encargado")), db: Session = Depends(get_db)):
    hoy = fecha_local(datetime.now(timezone.utc))
    out = {}
    for us in db.scalars(select(Usuario).where(Usuario.activo)).all():
        marcas, anulados = marcas_del_dia(db, us.id, hoy)
        vivas = validas(marcas, anulados)
        est, desde = estado(vivas)
        out[str(us.id)] = EstadoFichajeOut(estado=est, desde=desde, minutos_hoy=calcular_dia(vivas, hoy).minutos_trabajo)
    return out


@router.post("/correccion", response_model=FichajeOut, status_code=201)
def corregir(d: CorreccionIn, yo: Usuario = Depends(solo_encargado), db: Session = Depends(get_db)):
    """Añade un fichaje olvidado. Queda marcado como corrección, con quién, cuándo y por qué."""
    if db.get(Fichaje, d.id):
        raise HTTPException(409, "Identificador en uso")
    if not db.get(Usuario, d.usuario_id):
        raise HTTPException(404, "Trabajador no encontrado")
    if d.ts.tzinfo is None or d.ts > datetime.now(timezone.utc):
        raise HTTPException(422, "Hora no válida")
    _bloquear_usuario(db, d.usuario_id)
    fecha = fecha_local(d.ts)
    marcas, anulados = marcas_del_dia(db, d.usuario_id, fecha)
    tipos = [m.tipo for m in sorted(validas(marcas, anulados) + [Fichaje(tipo=d.tipo, ts=d.ts)], key=lambda m: m.ts)]
    if not secuencia_valida(tipos):
        raise HTTPException(409, "Con esta corrección el día quedaría con fichajes incoherentes "
                                 "(por ejemplo, dos entradas seguidas). Anula antes el fichaje erróneo.")
    f = Fichaje(id=d.id, usuario_id=d.usuario_id, tipo=d.tipo, fecha=fecha, ts=d.ts, origen="correccion",
                creado_por=yo.id, motivo=d.motivo)
    db.add(f)
    db.commit()
    db.refresh(f)
    return _out(f, set())


@router.post("/{fid}/anular", response_model=FichajeOut, status_code=201)
def anular(fid: uuid.UUID, d: AnulacionIn, yo: Usuario = Depends(solo_encargado), db: Session = Depends(get_db)):
    f = db.get(Fichaje, fid)
    if not f or f.tipo == "anulacion":
        raise HTTPException(404, "Fichaje no encontrado")
    if db.scalar(select(Fichaje.id).where(Fichaje.anula_id == fid)):
        raise HTTPException(409, "Ese fichaje ya está anulado")
    a = Fichaje(id=d.id, usuario_id=f.usuario_id, tipo="anulacion", fecha=f.fecha, ts=datetime.now(timezone.utc),
                origen="anulacion", creado_por=yo.id, motivo=d.motivo, anula_id=f.id)
    db.add(a)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Identificador en uso")
    db.refresh(a)
    return _out(a, set())


def _mes(db: Session, usuario_id: uuid.UUID, mes: str) -> MesOut:
    try:
        y, m = (int(x) for x in mes.split("-"))
        ini, fin = date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])
    except (ValueError, TypeError):
        raise HTTPException(400, "Mes con formato AAAA-MM")
    filas = db.scalars(select(Fichaje).where(Fichaje.usuario_id == usuario_id, Fichaje.fecha >= ini,
                                             Fichaje.fecha <= fin).order_by(Fichaje.ts)).all()
    anulados = {f.anula_id for f in filas if f.tipo == "anulacion"}
    por_dia: dict[date, list[Fichaje]] = {}
    for f in filas:
        if f.tipo != "anulacion":
            por_dia.setdefault(f.fecha, []).append(f)
    dias, tot = [], [0, 0, 0]
    for fecha in sorted(por_dia):
        marcas = por_dia[fecha]
        c = calcular_dia(validas(marcas, anulados), fecha)
        tot[0] += c.minutos_trabajo; tot[1] += c.ordinarios; tot[2] += c.minutos_extra
        dias.append(DiaOut(fecha=fecha, entrada=c.entrada, salida=c.salida, minutos_trabajo=c.minutos_trabajo,
                           minutos_pausa=c.minutos_pausa, minutos_extra=c.minutos_extra, incompleto=c.incompleto,
                           fichajes=[_out(x, anulados) for x in marcas]))
    firma = db.get(FirmaRegistro, (usuario_id, mes))
    return MesOut(usuario_id=usuario_id, mes=mes, dias=dias, minutos_trabajo=tot[0], minutos_ordinarios=tot[1],
                  minutos_extra=tot[2], firmado_en=firma.firmado_en if firma else None)


def _puede_ver(u: Usuario, usuario_id: uuid.UUID) -> None:
    if usuario_id != u.id and not es_encargado(u):
        raise HTTPException(403, "Solo puedes ver tus propios fichajes")


@router.get("/mes", response_model=MesOut)
def mes(mes: str, usuario_id: uuid.UUID | None = None, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    usuario_id = usuario_id or u.id
    _puede_ver(u, usuario_id)
    return _mes(db, usuario_id, mes)


@router.post("/firma", status_code=201)
def firmar_mes(d: FirmaIn, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    """El trabajador firma su propio registro mensual, una vez terminado el mes."""
    if d.mes >= fecha_local(datetime.now(timezone.utc)).strftime("%Y-%m"):
        raise HTTPException(400, "Solo se pueden firmar meses ya terminados")
    if db.get(FirmaRegistro, (u.id, d.mes)):
        raise HTTPException(409, "Ese mes ya está firmado")
    try:
        png = base64.b64decode(d.firma_png_base64.split(",")[-1], validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "Firma no válida")
    if not png.startswith(b"\x89PNG"):
        raise HTTPException(422, "La firma debe ser una imagen PNG")
    db.add(FirmaRegistro(usuario_id=u.id, mes=d.mes, firma_png=png))
    db.commit()
    return {"ok": True}


@router.get("/informe.pdf")
def informe(mes: str, usuario_id: uuid.UUID | None = None, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    usuario_id = usuario_id or u.id
    _puede_ver(u, usuario_id)
    trabajador = db.get(Usuario, usuario_id)
    if not trabajador:
        raise HTTPException(404, "Trabajador no encontrado")
    datos = _mes(db, usuario_id, mes)
    nombres = {x.id: x.nombre for x in db.scalars(select(Usuario)).all()}
    firma = db.get(FirmaRegistro, (usuario_id, mes))
    pdf = pdf_registro(trabajador.nombre, datos, nombres, firma.firma_png if firma else None)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="registro-jornada-{trabajador.usuario}-{mes}.pdf"'})
