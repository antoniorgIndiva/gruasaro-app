"""Albaranes digitales: datos del servicio, fotos de la máquina y firma del receptor."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import archivos
from ..db import get_db
from ..deps import GESTION, con_rol, es_gestion, usuario_actual
from ..fichajes import fecha_local
from ..models import Albaran, Cliente, Empresa, Porte, Usuario, Vehiculo
from ..pdf_docs import pdf_albaran
from ..schemas import AlbaranEdit, AlbaranIn, AlbaranOut

router = APIRouter(prefix="/api/albaranes", tags=["albaranes"])
gestion = con_rol(*GESTION)
TIPOS = {"entrega": "Entrega", "recogida": "Recogida", "traslado": "Traslado"}


def importe_tarifa(c: Cliente, km: float, horas: float) -> float:
    return round(float(c.tarifa_servicio or 0) + float(km) * float(c.tarifa_km or 0) + float(horas) * float(c.tarifa_hora or 0), 2)


def concepto(a: Albaran) -> str:
    """Lo que sale en el albarán y en la factura: el texto escrito al hacerlo o, si no hay, uno compuesto."""
    if (a.concepto or "").strip():
        return a.concepto.strip()
    t = f"{TIPOS.get(a.tipo, 'Servicio')} de {a.maquina or 'maquinaria'}"
    mats = " y ".join(x for x in (a.ctr, a.maq) if x)
    if mats:
        t += f" ({mats})"
    if a.origen and a.destino:
        t += f", de {a.origen} a {a.destino}"
    elif a.origen or a.destino:
        t += f", {'en ' + a.origen if a.origen else 'a ' + a.destino}"
    if float(a.horas_espera or 0):
        t += f", {float(a.horas_espera):g} h de espera"
    return t


def _out(a: Albaran, u: Usuario | None = None) -> AlbaranOut:
    d = {k: getattr(a, k) for k in AlbaranOut.model_fields if hasattr(a, k)}
    d["con_firma"] = bool(a.firma)
    d["num_fotos"] = len(a.fotos or [])
    if u is not None and not es_gestion(u):
        d["factura_id"] = None          # el conductor no ve nada de facturación
    return AlbaranOut(**d)


def _visible(a: Albaran | None, u: Usuario) -> Albaran:
    if not a or (a.conductor_id != u.id and not es_gestion(u)):
        raise HTTPException(404, "Albarán no encontrado")
    return a


@router.post("", response_model=AlbaranOut)
def crear(d: AlbaranIn, response: Response, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    existente = db.get(Albaran, d.id)
    if existente:                                    # reenvío desde la cola sin conexión
        return _out(_visible(existente, u), u)
    cliente = db.get(Cliente, d.cliente_id)
    if not cliente:
        raise HTTPException(422, "Cliente no válido")
    ahora = datetime.now(timezone.utc)
    if d.creado_en.tzinfo is None or d.creado_en > ahora + timedelta(minutes=5) or d.creado_en < ahora - timedelta(days=14):
        raise HTTPException(422, "La hora del albarán no es válida: revisa la hora del móvil")
    conductor_id = d.conductor_id if (es_gestion(u) and d.conductor_id) else u.id
    fecha = d.fecha if (es_gestion(u) and d.fecha) else fecha_local(d.creado_en)
    if d.vehiculo_id and not db.get(Vehiculo, d.vehiculo_id):
        raise HTTPException(422, "Camión no válido")
    porte = None
    if d.porte_id:
        porte = db.scalars(select(Porte).where(Porte.id == d.porte_id).with_for_update()).first()
        if not porte or (porte.conductor_id != u.id and not es_gestion(u)):
            raise HTTPException(422, "Porte no válido")
        if porte.albaran_id:
            raise HTTPException(409, "Ese porte ya tiene albarán")
    manual = d.importe is not None and d.importe > 0
    a = Albaran(**d.model_dump(exclude={"firma", "fotos", "importe", "conductor_id", "fecha"}),
                conductor_id=conductor_id, fecha=fecha, importe=d.importe if manual else importe_tarifa(cliente, d.km, d.horas_espera),
                importe_manual=manual, fotos=[])
    if porte and not (a.concepto or "").strip() and porte.concepto:
        a.concepto = porte.concepto                    # el concepto planificado en la agenda pasa al albarán
    carpeta = f"albaranes/{fecha:%Y/%m}/{d.id}"
    if d.firma:
        a.firma = archivos.guardar(carpeta, "firma", d.firma)
    a.fotos = [archivos.guardar(carpeta, f"foto-{i + 1}", f) for i, f in enumerate(d.fotos)]
    db.add(a)
    if porte:
        porte.estado, porte.albaran_id = "hecho", a.id
    db.commit()
    db.refresh(a)
    response.status_code = 201
    return _out(a)


@router.put("/{aid}", response_model=AlbaranOut)
def editar(aid: uuid.UUID, d: AlbaranEdit, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    """Corregir un albarán mientras no esté facturado. El conductor solo los suyos y sin cambiar fecha ni conductor."""
    a = _visible(db.get(Albaran, aid), u)
    if a.factura_id:
        raise HTTPException(409, "Este albarán ya está facturado y no se puede cambiar. Si hay un error, hay que hacer una factura rectificativa."
                            if es_gestion(u) else "Este albarán ya no se puede cambiar: habla con la oficina.")
    cliente = db.get(Cliente, d.cliente_id)
    if not cliente:
        raise HTTPException(422, "Cliente no válido")
    if d.vehiculo_id and not db.get(Vehiculo, d.vehiculo_id):
        raise HTTPException(422, "Camión no válido")
    conservar = [n for n in dict.fromkeys(d.fotos_conservar) if 1 <= n <= len(a.fotos or [])]
    if len(conservar) + len(d.fotos_nuevas) > 3:
        raise HTTPException(422, "Máximo 3 fotos por albarán")
    if es_gestion(u):
        if d.conductor_id:
            if not db.get(Usuario, d.conductor_id):
                raise HTTPException(422, "Conductor no válido")
            a.conductor_id = d.conductor_id
        if d.fecha:
            a.fecha = d.fecha
    for k in ("hora", "vehiculo_id", "cliente_id", "tipo", "maquina", "ctr", "maq", "origen", "destino", "concepto",
              "km", "horas_espera", "receptor", "receptor_dni", "observaciones"):
        setattr(a, k, getattr(d, k))
    manual = d.importe is not None and d.importe > 0
    a.importe = d.importe if manual else importe_tarifa(cliente, d.km, d.horas_espera)
    a.importe_manual = manual
    carpeta = f"albaranes/{a.fecha:%Y/%m}/{a.id}"
    marca = uuid.uuid4().hex[:6]
    fotos = [a.fotos[n - 1] for n in conservar]
    fotos += [archivos.guardar(carpeta, f"foto-{marca}-{i + 1}", f) for i, f in enumerate(d.fotos_nuevas)]
    a.fotos = fotos
    if d.firma:
        a.firma = archivos.guardar(carpeta, f"firma-{marca}", d.firma)
    db.commit()
    db.refresh(a)
    return _out(a, u)


@router.get("", response_model=list[AlbaranOut])
def listar(desde: date | None = None, hasta: date | None = None, cliente_id: uuid.UUID | None = None,
           sin_facturar: bool = False, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    q = select(Albaran)
    if desde:
        q = q.where(Albaran.fecha >= desde)
    if hasta:
        q = q.where(Albaran.fecha <= hasta)
    if cliente_id:
        q = q.where(Albaran.cliente_id == cliente_id)
    if sin_facturar and es_gestion(u):
        q = q.where(Albaran.factura_id.is_(None))
    if not es_gestion(u):
        q = q.where(Albaran.conductor_id == u.id)
    if not (desde or sin_facturar):
        q = q.where(Albaran.fecha >= date.today() - timedelta(days=92))
    return [_out(a, u) for a in db.scalars(q.order_by(Albaran.fecha.desc(), Albaran.numero.desc()).limit(2000)).all()]


@router.get("/{aid}", response_model=AlbaranOut)
def ver(aid: uuid.UUID, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    return _out(_visible(db.get(Albaran, aid), u), u)


@router.get("/{aid}/firma")
def firma(aid: uuid.UUID, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    return archivos.servir(_visible(db.get(Albaran, aid), u).firma)


@router.get("/{aid}/fotos/{n}")
def foto(aid: uuid.UUID, n: int, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    a = _visible(db.get(Albaran, aid), u)
    if n < 1 or n > len(a.fotos or []):
        raise HTTPException(404, "No hay esa foto")
    return archivos.servir(a.fotos[n - 1])


@router.get("/{aid}/pdf")
def pdf(aid: uuid.UUID, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    a = _visible(db.get(Albaran, aid), u)
    e = db.get(Empresa, 1)
    c = db.get(Cliente, a.cliente_id)
    v = db.get(Vehiculo, a.vehiculo_id) if a.vehiculo_id else None
    cond = db.get(Usuario, a.conductor_id)
    emisor = {k: getattr(e, k) for k in ("titular", "nif", "direccion", "apartado", "telefono", "email")} if e else {}
    cli = {k: getattr(c, k) for k in ("nombre", "cif", "direccion", "poblacion", "cp", "telefono", "email")}
    datos = {"numero": a.numero, "fecha": a.fecha, "hora": a.hora, "ma": (v.matricula or v.nombre) if v else "",
             "concepto": concepto(a) + (f". {a.observaciones}" if a.observaciones else ""), "km": float(a.km or 0),
             "importe": float(a.importe), "ctr": a.ctr, "maq": a.maq, "origen": a.origen, "destino": a.destino,
             "receptor": a.receptor, "receptor_dni": a.receptor_dni, "conductor": cond.nombre if cond else None}
    contenido = pdf_albaran(datos, emisor, cli, e.logo if e else None, archivos.leer(a.firma))
    nombre = f"albaran-{a.numero}.pdf"
    return Response(contenido, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="{nombre}"'})


@router.delete("/{aid}", status_code=204)
def borrar(aid: uuid.UUID, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    a = db.get(Albaran, aid)
    if not a:
        raise HTTPException(404, "Albarán no encontrado")
    if a.factura_id:
        raise HTTPException(409, "No se puede borrar un albarán facturado")
    if a.porte_id and (p := db.get(Porte, a.porte_id)):
        p.estado, p.albaran_id = "pendiente", None
    db.delete(a)
    db.commit()
