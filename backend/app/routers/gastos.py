"""Gastos de la empresa (taller, gasoil, seguros...). El gasoil y los peajes de las jornadas se suman aparte."""
from __future__ import annotations

import base64
import calendar
import csv
import io
import json
import uuid
from datetime import date

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import archivos
from ..config import get_settings
from ..db import get_db
from ..deps import GESTION, con_rol, es_gestion, usuario_actual, es_encargado
from ..models import CATEGORIAS_GASTO, Gasto, Jornada, Usuario, Vehiculo
from ..schemas import GastoIn, GastoOut, ImagenIn

router = APIRouter(prefix="/api/gastos", tags=["gastos"])
gestion = con_rol("encargado")   # la oficina no lleva agenda ni gastos


def _rango(mes: str) -> tuple[date, date]:
    """AAAA-MM: ese mes; AAAA: el año entero."""
    try:
        if len(mes) == 4:
            return date(int(mes), 1, 1), date(int(mes), 12, 31)
        y, m = (int(x) for x in mes.split("-"))
        return date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])
    except (ValueError, TypeError):
        raise HTTPException(400, "Mes con formato AAAA-MM")


def _out(g: Gasto) -> GastoOut:
    d = {k: getattr(g, k) for k in GastoOut.model_fields if hasattr(g, k)}
    return GastoOut(**d, con_foto=bool(g.foto))


def gastos_mes(db: Session, mes: str) -> list[GastoOut]:
    ini, fin = _rango(mes)
    out = [_out(g) for g in db.scalars(select(Gasto).where(Gasto.fecha >= ini, Gasto.fecha <= fin)).all()]
    for j in db.scalars(select(Jornada).where(Jornada.fecha >= ini, Jornada.fecha <= fin)).all():
        for cat, imp in (("Gasoil", j.gasoil), ("Peajes", j.peajes)):
            if float(imp or 0) > 0:
                out.append(GastoOut(id=uuid.uuid5(j.id, cat), fecha=j.fecha, categoria=cat, total=float(imp), iva_pct=21,
                                    vehiculo_id=j.vehiculo_id, conductor_id=j.usuario_id, proveedor=None, num_factura=None,
                                    pago=None, notas="Apuntado al cerrar la jornada", con_foto=False, origen="jornada"))
    return sorted(out, key=lambda g: g.fecha, reverse=True)


@router.get("", response_model=list[GastoOut])
def listar(mes: str, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    """Gestión ve todos; el conductor, solo los suyos (los que ha apuntado y los de sus jornadas)."""
    out = gastos_mes(db, mes)
    return out if es_encargado(u) else [g for g in out if g.conductor_id == u.id]


@router.post("", response_model=GastoOut)
def crear(d: GastoIn, response: Response, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    """Gestión apunta cualquier gasto; el conductor puede apuntar los suyos (p. ej. el ticket de gasoil)."""
    if (g := db.get(Gasto, d.id)):
        return _out(g)                                   # reenvío
    if d.categoria not in CATEGORIAS_GASTO:
        raise HTTPException(422, "Tipo de gasto no válido")
    conductor = d.conductor_id if es_encargado(u) else u.id
    g = Gasto(**d.model_dump(exclude={"foto", "conductor_id"}), conductor_id=conductor, creado_por=u.id)
    if d.foto:
        g.foto = archivos.guardar(f"gastos/{d.fecha:%Y/%m}", str(d.id), d.foto)
    db.add(g); db.commit()
    response.status_code = 201
    return _out(g)


@router.put("/{gid}", response_model=GastoOut)
def editar(gid: uuid.UUID, d: GastoIn, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    g = db.get(Gasto, gid)
    if not g:
        raise HTTPException(404, "Gasto no encontrado")
    if d.categoria not in CATEGORIAS_GASTO:
        raise HTTPException(422, "Tipo de gasto no válido")
    for k, v in d.model_dump(exclude={"foto", "id"}).items():
        setattr(g, k, v)
    if d.foto:
        g.foto = archivos.guardar(f"gastos/{d.fecha:%Y/%m}", str(g.id), d.foto)
    db.commit()
    return _out(g)


@router.delete("/{gid}", status_code=204)
def borrar(gid: uuid.UUID, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    g = db.get(Gasto, gid)
    if not g:
        raise HTTPException(404, "Gasto no encontrado")
    db.delete(g); db.commit()


@router.get("/{gid}/foto")
def foto(gid: uuid.UUID, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    g = db.get(Gasto, gid)
    if not g or (not es_encargado(u) and g.creado_por != u.id):
        raise HTTPException(404, "Gasto no encontrado")
    return archivos.servir(g.foto)


@router.get("/exportar/csv")
def exportar(mes: str, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    """CSV para la gestoría (separador «;», decimales con coma, se abre bien en Excel)."""
    veh = {v.id: v for v in db.scalars(select(Vehiculo)).all()}
    us = {x.id: x.nombre for x in db.scalars(select(Usuario)).all()}
    n = lambda x: f"{x:.2f}".replace(".", ",")
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["Fecha", "Tipo", "Proveedor", "Nº factura", "Camión", "Matrícula", "Conductor", "Base", "IVA %",
                "Cuota IVA", "Total", "Forma de pago", "Apuntado desde"])
    for g in gastos_mes(db, mes):
        base = g.total / (1 + g.iva_pct / 100)
        v = veh.get(g.vehiculo_id)
        w.writerow([g.fecha.isoformat(), g.categoria, g.proveedor or "", g.num_factura or "", v.nombre if v else "",
                    v.matricula if v else "", us.get(g.conductor_id, ""), n(base), f"{g.iva_pct:g}", n(g.total - base),
                    n(g.total), g.pago or "", "Jornada" if g.origen == "jornada" else "Oficina"])
    return Response("﻿" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="gastos-{mes}.csv"'})


@router.post("/leer-ticket")
def leer_ticket(d: ImagenIn, _: Usuario = Depends(usuario_actual)):
    """Lectura automática del ticket con Claude (opcional: requiere ANTHROPIC_API_KEY en el servidor)."""
    clave = get_settings().anthropic_api_key
    if not clave:
        raise HTTPException(501, "La lectura automática de tickets no está activada")
    datos, mime, _ext = archivos.decodificar(d.imagen)
    prompt = ("La imagen es un ticket o factura de un gasto de una empresa española de transporte de maquinaria. "
              "Responde SOLO con un objeto JSON con las claves: fecha (AAAA-MM-DD o \"\"), total (número, con IVA), "
              "iva_pct (número), proveedor (texto), num_factura (texto o \"\") y categoria (una de: "
              + ", ".join(CATEGORIAS_GASTO) + ").")
    try:
        r = httpx.post("https://api.anthropic.com/v1/messages", timeout=60, headers={
            "x-api-key": clave, "anthropic-version": "2023-06-01", "content-type": "application/json"},
            json={"model": "claude-haiku-5-5", "max_tokens": 400, "messages": [{"role": "user", "content": [
                {"type": "image", "source": {"type": "base64", "media_type": mime, "data": base64.b64encode(datos).decode()}},
                {"type": "text", "text": prompt}]}]})
        r.raise_for_status()
        texto = "".join(b.get("text", "") for b in r.json().get("content", []))
        res = json.loads(texto[texto.index("{"): texto.rindex("}") + 1])
    except (httpx.HTTPError, ValueError, KeyError):
        raise HTTPException(502, "No se ha podido leer el ticket")
    if res.get("categoria") not in CATEGORIAS_GASTO:
        res["categoria"] = "Otros"
    return res
