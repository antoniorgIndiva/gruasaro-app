"""Panel del encargado: cifras del mes (o del año), desglose por conductor, cobros y avisos de caducidad."""
from __future__ import annotations

import calendar
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import GESTION, con_rol
from ..fichajes import fecha_local
from ..models import Empresa, Albaran, Factura, Jornada, Usuario, Vehiculo
from .gastos import _rango, gastos_mes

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
    mes = mes or hoy.strftime("%Y-%m")          # AAAA-MM, o AAAA para el año entero
    ini, fin = _rango(mes)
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
        for doc, f in (("ITV", v.itv), ("Seguro", v.seguro), ("Tacógrafo", v.tacografo), ("Tarjeta de transporte", v.tarjeta_transporte)):
            if (a := _aviso(v.nombre, doc, f, hoy, "vehiculo", str(v.id))):
                avisos.append(a)
    for u in usuarios:
        if u.activo:
            for doc, f in (("Carnet", u.carnet), ("CAP", u.cap), ("Tarjeta de tacógrafo", u.tarjeta_tacografo), ("Apto médico", u.apto_medico)):
                if (a := _aviso(u.nombre, doc, f, hoy, "usuario", str(u.id))):
                    avisos.append(a)

    return {
        "mes": mes,
        "por_facturar": {"importe": round(sum(float(a.importe) for a in sin_fact), 2), "albaranes": len(sin_fact)},
        "pendiente_cobro": {"importe": round(sum(float(f.total) for f in fact), 2), "facturas": len(fact),
                            "vencidas": sum(1 for f in fact if f.vencimiento < hoy),
                            "importe_vencido": round(sum(float(f.total) for f in fact if f.vencimiento < hoy), 2)},
        "servicios_mes": {"importe": round(total_mes, 2), "albaranes": len(albs_mes)},
        # Km de las jornadas cerradas; sin jornadas (fichajes apagados), los km apuntados en los portes
        "km_mes": int(sum((j.km_fin or j.km_inicio) - j.km_inicio for j in jornadas if j.km_fin is not None)
                      or sum(float(a.km or 0) for a in albs_mes)),
        "gastos_mes": round(sum(g.total for g in gastos_mes(db, mes)), 2),
        "por_conductor": sorted(({**p, "importe": round(p["importe"], 2),
                                  "porcentaje": round(100 * p["importe"] / total_mes) if total_mes else 0}
                                 for p in por_conductor.values()), key=lambda p: -p["importe"]),
        "avisos": sorted(avisos, key=lambda a: a["dias"]),
    }


@router.get("/beneficios")
def beneficios(mes: str | None = None, _: Usuario = Depends(con_rol("encargado")), db: Session = Depends(get_db)):
    """Ingresos (portes hechos, sin IVA) frente a gastos (sin IVA) de cada mes del año del mes pedido (enero a diciembre),
    y el detalle del mes por camión y por tipo de gasto. Solo el encargado: la oficina no ve los gastos."""
    hoy = fecha_local(datetime.now(timezone.utc))
    mes = mes or hoy.strftime("%Y-%m")          # AAAA-MM, o AAAA para el año entero
    anual = len(mes) == 4
    y, m = (int(mes), 12) if anual else (int(x) for x in mes.split("-"))
    base = lambda g: float(g.total) / (1 + float(g.iva_pct or 0) / 100)
    actual_hoy = hoy.strftime("%Y-%m")
    emp = db.scalars(select(Empresa)).first()
    iva_ventas = float(emp.iva_pct) if emp and emp.iva_pct is not None else 21.0

    def datos_mes(yy: int, mm: int) -> dict:
        clave = f"{yy}-{mm:02d}"
        if clave > actual_hoy:  # meses que aún no han llegado: sin datos
            return {"mes": clave, "ingresos": None, "gastos": None, "beneficio": None, "ingresos_con_iva": None, "gastos_con_iva": None}
        ini, fin = date(yy, mm, 1), date(yy, mm, calendar.monthrange(yy, mm)[1])
        ingresos = sum(float(a.importe) for a in db.scalars(select(Albaran).where(Albaran.fecha >= ini, Albaran.fecha <= fin)).all())
        gs = gastos_mes(db, clave)
        gastos = sum(base(g) for g in gs)
        # Para cuadrar con Facturas y Gastos, que muestran importes con IVA
        return {"mes": clave, "ingresos": round(ingresos, 2), "gastos": round(gastos, 2), "beneficio": round(ingresos - gastos, 2),
                "ingresos_con_iva": round(ingresos * (1 + iva_ventas / 100), 2), "gastos_con_iva": round(sum(float(g.total) for g in gs), 2)}

    serie = [datos_mes(y, mm) for mm in range(1, 13)]
    if anual:
        def suma(meses: list[dict], clave: str) -> dict:
            out: dict = {"mes": clave}
            for k in ("ingresos", "gastos", "beneficio", "ingresos_con_iva", "gastos_con_iva"):
                out[k] = round(sum(x[k] or 0 for x in meses), 2)
            return out
        actual = suma(serie, str(y))
        anterior = suma([datos_mes(y - 1, mm) for mm in range(1, 13)], str(y - 1))
    else:
        actual = serie[m - 1]
        anterior = serie[m - 2] if m > 1 else datos_mes(y - 1, 12)

    ini, fin = _rango(mes)
    albs = db.scalars(select(Albaran).where(Albaran.fecha >= ini, Albaran.fecha <= fin)).all()
    gs = gastos_mes(db, mes)          # mes o año entero
    nombres = {v.id: v.nombre for v in db.scalars(select(Vehiculo)).all()}
    camiones: dict = {}
    for a in albs:
        c = camiones.setdefault(a.vehiculo_id, {"ingresos": 0.0, "gastos": 0.0, "portes": 0})
        c["ingresos"] += float(a.importe); c["portes"] += 1
    for g in gs:
        camiones.setdefault(g.vehiculo_id, {"ingresos": 0.0, "gastos": 0.0, "portes": 0})["gastos"] += base(g)
    por_camion = sorted(({"vehiculo_id": str(k) if k else None, "nombre": nombres.get(k, "Sin camión (gastos generales)") if k else "Sin camión (gastos generales)",
                          "portes": v["portes"], "ingresos": round(v["ingresos"], 2), "gastos": round(v["gastos"], 2),
                          "beneficio": round(v["ingresos"] - v["gastos"], 2)} for k, v in camiones.items()),
                        key=lambda c: (c["vehiculo_id"] is None, -c["beneficio"]))
    por_tipo: dict[str, float] = {}
    for g in gs:
        por_tipo[g.categoria] = por_tipo.get(g.categoria, 0) + base(g)
    return {"mes": mes, "serie": serie, "actual": actual, "anterior": anterior, "por_camion": por_camion,
            "gastos_por_tipo": sorted(({"categoria": k, "importe": round(v, 2)} for k, v in por_tipo.items()), key=lambda x: -x["importe"])}
