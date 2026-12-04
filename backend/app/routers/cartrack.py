"""Posición de los camiones, leída del servicio interno de sincronización con Cartrack.
La clave de Cartrack vive solo en ese servicio; la app nunca la ve."""
from __future__ import annotations

import re
import uuid
from datetime import date, datetime, time, timedelta

import httpx
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..deps import GESTION, con_rol, usuario_actual
from ..models import Albaran, Cliente, Jornada, Porte, Usuario, Vehiculo

router = APIRouter(prefix="/api/cartrack", tags=["cartrack"])
norm = lambda m: re.sub(r"[^A-Z0-9]", "", (m or "").upper())


def _consultar(ruta: str, timeout: float = 5) -> list | dict | None:
    s = get_settings()
    if not s.cartrack_url:
        return None
    try:
        r = httpx.get(s.cartrack_url + ruta, headers={"Authorization": f"Bearer {s.cartrack_token}"}, timeout=timeout)
        return r.json() if r.status_code == 200 else None
    except (httpx.HTTPError, ValueError):
        return None


def odometro(matricula: str | None) -> float | None:
    if not matricula:
        return None
    d = _consultar(f"/api/vehiculos/{norm(matricula)}/odometro")
    return float(d["odometro_km"]) if isinstance(d, dict) and d.get("odometro_km") is not None else None


def _hoy() -> str:
    return datetime.now(get_settings().zona).date().isoformat()


@router.get("/vehiculos")
def vehiculos(_: Usuario = Depends(con_rol("encargado")), db: Session = Depends(get_db)):
    """Todos los camiones que ve Cartrack. Los que están en la flota llevan su vehiculo_id;
    los que no, salen igual (para poder darlos de alta)."""
    datos = _consultar("/api/vehiculos")
    if datos is None:
        return {"configurado": bool(get_settings().cartrack_url), "vehiculos": []}
    resumen = {norm(r.get("matricula")): r for r in (_consultar(f"/api/resumen-dia?fecha={_hoy()}") or [])}
    km_hoy = _consultar("/api/km-hoy", timeout=15)          # por cuentakilómetros: incluye el viaje en curso
    km_hoy = {norm(k): v for k, v in km_hoy.items()} if isinstance(km_hoy, dict) else {}
    por_mat = {norm(v.matricula): v for v in db.scalars(select(Vehiculo)).all() if v.matricula}
    habituales = {u.vehiculo_id: u.nombre for u in db.scalars(select(Usuario).where(Usuario.activo.is_(True), Usuario.vehiculo_id.is_not(None))).all()}
    out = []
    for d in datos:
        m = norm(d.get("matricula"))
        v = por_mat.get(m)
        r = resumen.get(m) or {}
        out.append({**d, "contacto": bool(d.get("contacto")), "vehiculo_id": str(v.id) if v else None,
                    "nombre": v.nombre if v else None, "habitual": habituales.get(v.id) if v else None, "km_hoy": km_hoy.get(m, r.get("km") or 0),
                    "marcha_hoy_s": r.get("segundos_marcha") or 0, "viajes_hoy": r.get("viajes") or 0})
    return {"configurado": True, "vehiculos": out}


COLORES = {"white": "Blanco", "black": "Negro", "red": "Rojo", "blue": "Azul", "green": "Verde", "yellow": "Amarillo",
           "orange": "Naranja", "grey": "Gris", "gray": "Gris", "silver": "Plata", "brown": "Marrón"}
CAMPOS = ("marca", "modelo", "anio", "color", "bastidor", "cartrack_id")


@router.post("/importar")
def importar(_: Usuario = Depends(con_rol("encargado")), db: Session = Depends(get_db)):
    """Da de alta en la flota los camiones de Cartrack que aún no están (por matrícula), con su marca, modelo,
    año, color y bastidor. A los que ya están les completa esos datos si les faltan (no pisa lo escrito a mano)."""
    from fastapi import HTTPException
    datos = _consultar("/api/catalogo") or _consultar("/api/vehiculos")
    if datos is None:
        raise HTTPException(503, "No se puede leer Cartrack ahora mismo")
    existentes = db.scalars(select(Vehiculo)).all()
    por_mat = {norm(v.matricula): v for v in existentes if v.matricula}
    nuevos, actualizados = [], []
    for d in sorted(datos, key=lambda x: x.get("matricula") or ""):
        m = norm(d.get("matricula"))
        if not m:
            continue
        ficha = {k: d.get(k) for k in CAMPOS}
        if ficha.get("color"):
            ficha["color"] = COLORES.get(str(ficha["color"]).lower(), ficha["color"])
        v = por_mat.get(m)
        if v is None:   # se llama como su matrícula: es como lo identifican en la empresa
            v = Vehiculo(nombre=m, matricula=m, activo=True,
                         **{k: x for k, x in ficha.items() if x is not None})
            db.add(v); nuevos.append(v); por_mat[m] = v
        else:
            cambios = {k: x for k, x in ficha.items() if x is not None and getattr(v, k) in (None, "")}
            for k, x in cambios.items():
                setattr(v, k, x)
            if cambios:
                actualizados.append(v)
    db.commit()
    f = lambda v: {"id": str(v.id), "nombre": v.nombre, "matricula": v.matricula}
    return {"creados": [f(v) for v in nuevos], "actualizados": [f(v) for v in actualizados]}


# ---------- Recorridos ----------

def _recorrido(matricula: str, desde: datetime, hasta: datetime) -> dict:
    from fastapi import HTTPException
    if not get_settings().cartrack_url:
        raise HTTPException(503, "Cartrack no está conectado")
    d = _consultar(f"/api/ruta?matricula={norm(matricula)}&desde={int(desde.timestamp())}&hasta={int(hasta.timestamp())}", timeout=40)
    if not isinstance(d, dict):
        raise HTTPException(502, "Cartrack no ha devuelto el recorrido. Prueba otra vez en un momento.")
    return d


@router.get("/ruta")
def ruta_dia(vehiculo_id: uuid.UUID, fecha: date, _: Usuario = Depends(con_rol("encargado")), db: Session = Depends(get_db)):
    """Recorrido completo de un camión en un día, con sus paradas, y lo que dice la app de ese día
    (jornadas y albaranes) para poder cruzarlo."""
    from fastapi import HTTPException
    v = db.get(Vehiculo, vehiculo_id)
    if not v or not v.matricula:
        raise HTTPException(404, "Camión no encontrado o sin matrícula")
    zona = get_settings().zona
    ini = datetime.combine(fecha, time(0, 0), zona)
    fin = min(ini + timedelta(days=1) - timedelta(seconds=1), datetime.now(zona))
    if fin <= ini:
        raise HTTPException(422, "Ese día todavía no ha empezado")
    r = _recorrido(v.matricula, ini, fin)
    jornadas = db.scalars(select(Jornada).where(Jornada.vehiculo_id == v.id, Jornada.fecha == fecha).order_by(Jornada.inicio)).all()
    albs = db.scalars(select(Albaran).where(Albaran.vehiculo_id == v.id, Albaran.fecha == fecha).order_by(Albaran.creado_en)).all()
    nombres = {u.id: u.nombre for u in db.scalars(select(Usuario)).all()}
    clientes = {c.id: c.nombre for c in db.scalars(select(Cliente)).all()}
    r["jornadas"] = [{"conductor": nombres.get(j.usuario_id), "inicio": j.inicio.isoformat(), "fin": j.fin.isoformat() if j.fin else None,
                      "km_inicio": j.km_inicio, "km_fin": j.km_fin} for j in jornadas]
    r["albaranes"] = [{"id": str(a.id), "numero": a.numero, "hora": a.hora, "ts": int(a.creado_en.timestamp()), "cliente": clientes.get(a.cliente_id),
                       "conductor": nombres.get(a.conductor_id), "origen": a.origen, "destino": a.destino, "km": float(a.km or 0)} for a in albs]
    # Cada albarán se asocia a una sola parada: aquella en la que se hizo o, si no, la más cercana en el tiempo (hasta 30 min)
    ps = r.get("paradas", [])
    for a in r["albaranes"]:
        dist = lambda p: 0 if p["desde"] <= a["ts"] <= p["hasta"] else min(abs(a["ts"] - p["desde"]), abs(a["ts"] - p["hasta"]))
        cand = [p for p in ps if not p.get("primera") and not p.get("ultima") and dist(p) <= 1800 and "albaran" not in p]
        if cand:
            min(cand, key=dist)["albaran"] = a["numero"]
    r["vehiculo"] = {"id": str(v.id), "nombre": v.nombre, "matricula": v.matricula}
    r["fecha"] = fecha.isoformat()
    return r


@router.get("/ruta-albaran/{aid}")
def ruta_albaran(aid: uuid.UUID, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    """Trayecto real de un porte: desde que empezó (o desde el albarán anterior del camión ese día,
    o desde el inicio de la jornada) hasta que se firmó el albarán."""
    from fastapi import HTTPException
    from ..deps import es_encargado
    a = db.get(Albaran, aid)
    if not a or (a.conductor_id != u.id and not es_encargado(u)):
        raise HTTPException(404, "Albarán no encontrado")
    v = db.get(Vehiculo, a.vehiculo_id) if a.vehiculo_id else None
    if not v or not v.matricula:
        raise HTTPException(422, "El albarán no tiene camión con matrícula")
    fin = a.creado_en + timedelta(minutes=5)
    ini = None
    origen_txt = None
    if a.porte_id and (p := db.get(Porte, a.porte_id)) and p.inicio and p.inicio < a.creado_en:
        ini, origen_txt = p.inicio, "desde que empezó el porte"
    if ini is None:
        prev = db.scalars(select(Albaran).where(Albaran.vehiculo_id == v.id, Albaran.fecha == a.fecha, Albaran.creado_en < a.creado_en)
                          .order_by(Albaran.creado_en.desc())).first()
        if prev:
            ini, origen_txt = prev.creado_en, f"desde el albarán anterior (nº {prev.numero})"
    if ini is None and a.jornada_id and (j := db.get(Jornada, a.jornada_id)) and j.inicio < a.creado_en:
        ini, origen_txt = j.inicio, "desde el inicio de la jornada"
    if ini is None:
        ini, origen_txt = a.creado_en - timedelta(hours=3), "las 3 horas anteriores al albarán"
    r = _recorrido(v.matricula, ini, fin)
    r["tramo"] = origen_txt
    r["km_declarados"] = float(a.km or 0)
    r["albaran"] = {"numero": a.numero, "ts": int(a.creado_en.timestamp()), "origen": a.origen, "destino": a.destino}
    return r
