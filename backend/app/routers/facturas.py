"""Facturas: se emiten agrupando albaranes, con numeración correlativa por año.
Una vez emitidas no se modifican (trigger en la BD): los errores se corrigen con una rectificativa.
PENDIENTE: integración con Verifactu (registro, huella encadenada y QR) antes de usarlas con clientes."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import GESTION, con_rol
from ..fichajes import fecha_local
from ..models import Albaran, Cliente, Empresa, Factura, SerieFactura, Usuario
from ..pdf_docs import pdf_factura, pdf_resumen_facturas
from ..schemas import CobroIn, FacturaIn, FacturaOut, RectificarIn
from .albaranes import concepto

router = APIRouter(prefix="/api/facturas", tags=["facturas"])
gestion = con_rol(*GESTION)
r2 = lambda x: round(float(x) + 0.0, 2)


def _siguiente(db: Session, anio: int) -> int:
    """Siguiente número de la serie del año, bloqueando la fila para que dos emisiones no se pisen."""
    s = db.scalars(select(SerieFactura).where(SerieFactura.anio == anio).with_for_update()).first()
    if not s:
        db.add(SerieFactura(anio=anio, ultimo=0)); db.flush()
        s = db.scalars(select(SerieFactura).where(SerieFactura.anio == anio).with_for_update()).first()
    s.ultimo += 1
    return s.ultimo


def _datos_emisor(db: Session) -> tuple[dict, Empresa]:
    e = db.get(Empresa, 1)
    return {"nombre": e.nombre_comercial, "titular": e.titular, "nif": e.nif, "direccion": e.direccion,
            "apartado": e.apartado, "telefono": e.telefono, "email": e.email}, e


@router.get("", response_model=list[FacturaOut])
def listar(anio: int | None = None, cliente_id: uuid.UUID | None = None, _: Usuario = Depends(gestion),
           db: Session = Depends(get_db)):
    q = select(Factura)
    if anio:
        q = q.where(Factura.anio == anio)
    if cliente_id:
        q = q.where(Factura.cliente_id == cliente_id)
    return db.scalars(q.order_by(Factura.fecha.desc(), Factura.codigo.desc()).limit(2000)).all()


@router.get("/resumen-pdf")
def resumen_pdf(mes: str, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    """Hoja de control de cobros: facturas emitidas en el mes y las que siguen sin cobrar de meses anteriores."""
    import calendar
    try:
        a, m = map(int, mes.split("-")); ini = date(a, m, 1)
    except ValueError:
        raise HTTPException(400, "Mes con formato AAAA-MM")
    fin = date(a, m, calendar.monthrange(a, m)[1])
    fila = lambda f: {"codigo": f.codigo, "fecha": f.fecha, "cliente": f.cliente.get("nombre") or "", "cif": f.cliente.get("cif"),
                      "base": float(f.base), "iva": float(f.iva), "total": float(f.total), "vencimiento": f.vencimiento,
                      "estado": f.estado, "fecha_cobro": f.fecha_cobro, "rectificativa": f.rectificativa}
    del_mes = [fila(f) for f in db.scalars(select(Factura).where(Factura.fecha >= ini, Factura.fecha <= fin).order_by(Factura.fecha, Factura.codigo)).all()]
    anteriores = [fila(f) for f in db.scalars(select(Factura).where(Factura.fecha < ini, Factura.estado == "emitida", Factura.rectificativa.is_(False))
                                              .order_by(Factura.vencimiento, Factura.codigo)).all()]
    emisor, e = _datos_emisor(db)
    contenido = pdf_resumen_facturas(ini, del_mes, anteriores, emisor, e.logo, fecha_local(datetime.now(timezone.utc)))
    return Response(contenido, media_type="application/pdf", headers={"Content-Disposition": f'inline; filename="control-cobros-{mes}.pdf"'})


@router.get("/{fid}", response_model=FacturaOut)
def ver(fid: uuid.UUID, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    f = db.get(Factura, fid)
    if not f:
        raise HTTPException(404, "Factura no encontrada")
    return f


@router.post("", response_model=FacturaOut, status_code=201)
def emitir(d: FacturaIn, u: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    c = db.get(Cliente, d.cliente_id)
    if not c:
        raise HTTPException(422, "Cliente no válido")
    emisor, e = _datos_emisor(db)
    if not e.nif:
        raise HTTPException(422, "Falta el NIF de la empresa: complétalo en Ajustes antes de facturar")
    if not c.cif:
        raise HTTPException(422, "Falta el CIF del cliente: complétalo en su ficha antes de facturar")
    ids = [l.albaran_id for l in d.lineas]
    if len(set(ids)) != len(ids):
        raise HTTPException(422, "Hay albaranes repetidos")
    albs = {a.id: a for a in db.scalars(select(Albaran).where(Albaran.id.in_(ids)).with_for_update()).all()}
    lineas = []
    for l in d.lineas:
        a = albs.get(l.albaran_id)
        if not a or a.cliente_id != c.id:
            raise HTTPException(422, "Algún albarán no existe o es de otro cliente")
        if a.factura_id:
            raise HTTPException(409, f"El albarán {a.numero} ya está facturado")
        lineas.append({"albaran_id": str(a.id), "albaran_numero": a.numero, "descripcion": concepto(a),
                       "km": float(a.km or 0), "chasis": a.maq or a.ctr or "", "importe": r2(l.importe)})   # chasis: nº de máquina o, si no hay, C.T.R.
    base = r2(sum(l["importe"] for l in lineas))
    iva_pct, ret_pct = float(e.iva_pct), float(e.retencion_pct)
    iva, ret = r2(base * iva_pct / 100), r2(base * ret_pct / 100)
    hoy = fecha_local(datetime.now(timezone.utc))
    n = _siguiente(db, hoy.year)
    f = Factura(anio=hoy.year, numero=n, codigo=f"{hoy.year}-{n:04d}", fecha=hoy, cliente_id=c.id,
                cliente={k: getattr(c, k) for k in ("nombre", "cif", "direccion", "poblacion", "cp", "telefono", "email")},
                emisor=emisor, lineas=lineas, base=base, iva_pct=iva_pct, iva=iva, ret_pct=ret_pct, ret=ret,
                total=r2(base + iva - ret), vencimiento=hoy + timedelta(days=c.dias_pago or 0), creado_por=u.id)
    db.add(f); db.flush()
    for a in albs.values():
        a.factura_id = f.id
    db.commit()
    return f


@router.post("/{fid}/cobro", response_model=FacturaOut)
def cobrar(fid: uuid.UUID, d: CobroIn, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    f = db.get(Factura, fid)
    if not f or f.rectificativa:
        raise HTTPException(404, "Factura no encontrada")
    if f.estado == "rectificada":
        raise HTTPException(409, "Esta factura está rectificada")
    f.estado, f.fecha_cobro = "cobrada", d.fecha or fecha_local(datetime.now(timezone.utc))
    db.commit()
    return f


@router.delete("/{fid}/cobro", response_model=FacturaOut)
def deshacer_cobro(fid: uuid.UUID, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    f = db.get(Factura, fid)
    if not f or f.estado != "cobrada":
        raise HTTPException(404, "Factura cobrada no encontrada")
    f.estado, f.fecha_cobro = "emitida", None
    db.commit()
    return f


@router.post("/{fid}/rectificar", response_model=FacturaOut, status_code=201)
def rectificar(fid: uuid.UUID, d: RectificarIn, u: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    """Rectificativa por el total: anula la original y deja sus albaranes libres para volver a facturarlos."""
    o = db.scalars(select(Factura).where(Factura.id == fid).with_for_update()).first()
    if not o or o.rectificativa:
        raise HTTPException(404, "Factura no encontrada")
    if o.estado == "rectificada":
        raise HTTPException(409, "Esta factura ya está rectificada")
    hoy = fecha_local(datetime.now(timezone.utc))
    n = _siguiente(db, -hoy.year)                      # serie propia de rectificativas (año en negativo)
    neg = lambda x: r2(-float(x))
    r = Factura(anio=hoy.year, numero=n, codigo=f"R{hoy.year}-{n:04d}", rectificativa=True, rectifica_id=o.id,
                motivo=d.motivo, fecha=hoy, cliente_id=o.cliente_id, cliente=o.cliente, emisor=_datos_emisor(db)[0],
                lineas=[{**l, "importe": neg(l["importe"])} for l in o.lineas], base=neg(o.base), iva_pct=o.iva_pct,
                iva=neg(o.iva), ret_pct=o.ret_pct, ret=neg(o.ret), total=neg(o.total), vencimiento=hoy, creado_por=u.id)
    db.add(r)
    o.estado = "rectificada"
    for a in db.scalars(select(Albaran).where(Albaran.factura_id == o.id)).all():
        a.factura_id = None
    db.commit()
    return r


@router.get("/{fid}/pdf")
def pdf(fid: uuid.UUID, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    f = db.get(Factura, fid)
    if not f:
        raise HTTPException(404, "Factura no encontrada")
    datos = {k: getattr(f, k) for k in ("codigo", "rectificativa", "motivo", "fecha", "emisor", "cliente", "lineas",
                                         "base", "iva_pct", "iva", "ret_pct", "ret", "total", "vencimiento")}
    if f.rectifica_id and (o := db.get(Factura, f.rectifica_id)):
        datos["rectifica_codigo"] = o.codigo
    e = db.get(Empresa, 1)
    return Response(pdf_factura(datos, e.logo if e else None), media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="factura-{f.codigo}.pdf"'})
