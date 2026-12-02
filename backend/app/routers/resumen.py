"""Panel del encargado: cifras del mes, desglose por conductor, cobros y avisos de caducidad."""
from __future__ import annotations

import calendar
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import GESTION, con_rol
from ..fichajes import fecha_local
from ..models import Albaran, Factura, Jornada, Usuario, Vehiculo
from .gastos import gastos_mes

router = APIRouter(prefix="/api/resumen", tags=["resumen"])


def _aviso(nombre: str, doc: str, f: date | None, hoy: date, tipo: str, ref: str) -> dict | None:
    if not f:
        return None
    d = (f - hoy).days
    if d > 30:
        return None
    return {"tipo": tipo, "ref": ref, "nombre": nombre, "documento": doc, "fecha": f.isoformat(), "dias": d,
            "grave": d < 0}


@router.get("")
def resumen(mes: str | None = None, _: Usuario = Depends(con_rol(*GESTION)), db: Session = Depends(get_db)):
    hoy = fecha_local(datetime.now(timezone.utc))
    mes = mes or hoy.strftime("%Y-%m")
    y, m = (int(x) for x in mes.split("-"))
    ini, fin = date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])
    usuarios = db.scalars(select(Usuario)).all()
    nombres = {u.id: u.nombre for u in usuarios}

    albs_mes = db.scalars(select(Albaran).where(Albaran.fecha >= ini, Albaran.fecha <= fin)).all()
    sin_fact = db.scalars(select(Albaran).where(Albaran.factura_id.is_(None))).all()
    fact = db.scalars(select(Factura).where(Factura.rectificativa.is_(False), Factura.estado == "emitida")).all()
    jornadas = db.scalars(select(Jornada).where(Jornada.fecha >= ini, Jornada.fecha <= fin)).all()

    por_conductor: dict = {u.id: {"conductor_id": str(u.id), "nombre": u.nombre, "servicios": 0, "importe": 0.0, "km": 0.0}
                           for u in usuarios if u.activo and "conductor" in u.roles}
    for a in albs_mes:
        p = por_conductor.setdefault(a.conductor_id, {"conductor_id": str(a.conductor_id), "nombre": nombres.get(a.conductor_id, "?"),
                                                      "servicios": 0, "importe": 0.0, "km": 0.0})
        p["servicios"] += 1; p["importe"] += float(a.importe); p["km"] += float(a.km or 0)
    total_mes = sum(float(a.importe) for a in albs_mes)

    avisos = []
    for v in db.scalars(select(Vehiculo).where(Vehiculo.activo)).all():
        for doc, f in (("ITV", v.itv), ("Seguro", v.seguro), ("Tacógrafo", v.tacografo)):
            if (a := _aviso(v.nombre, doc, f, hoy, "vehiculo", str(v.id))):
                avisos.append(a)
    for u in usuarios:
        if u.activo:
            for doc, f in (("Carnet", u.carnet), ("CAP", u.cap), ("Tarjeta de tacógrafo", u.tarjeta_tacografo)):
                if (a := _aviso(u.nombre, doc, f, hoy, "usuario", str(u.id))):
                    avisos.append(a)

    return {
        "mes": mes,
        "por_facturar": {"importe": round(sum(float(a.importe) for a in sin_fact), 2), "albaranes": len(sin_fact)},
        "pendiente_cobro": {"importe": round(sum(float(f.total) for f in fact), 2), "facturas": len(fact),
                            "vencidas": sum(1 for f in fact if f.vencimiento < hoy),
                            "importe_vencido": round(sum(float(f.total) for f in fact if f.vencimiento < hoy), 2)},
        "servicios_mes": {"importe": round(total_mes, 2), "albaranes": len(albs_mes)},
        "km_mes": int(sum((j.km_fin or j.km_inicio) - j.km_inicio for j in jornadas if j.km_fin is not None)),
        "gastos_mes": round(sum(g.total for g in gastos_mes(db, mes)), 2),
        "por_conductor": sorted(({**p, "importe": round(p["importe"], 2),
                                  "porcentaje": round(100 * p["importe"] / total_mes) if total_mes else 0}
                                 for p in por_conductor.values()), key=lambda p: -p["importe"]),
        "avisos": sorted(avisos, key=lambda a: a["dias"]),
    }
