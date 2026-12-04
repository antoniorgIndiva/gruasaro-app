"""API REST que consume la app de Grúas Aro. Arranca la sincronización en segundo plano."""
from __future__ import annotations

import asyncio
import hmac
import logging
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware

from .cartrack import CartrackClient, CartrackError, norm_plate, normalize_vehicle
from .ruta import CacheRutas, paradas, puntos, resumen, simplificar
from .config import Settings, get_settings
from .db import DB
from .sync import Syncer

settings: Settings = get_settings()
logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("api")


def build_app(s: Settings | None = None, *, transport=None, start_sync: bool = True) -> FastAPI:
    s = s or settings
    db = DB(s.db_path)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        stop = asyncio.Event(); task = None; client = None
        if s.cartrack_configured:
            client = CartrackClient(s.base_url, s.username, s.api_key, transport=transport)
            app.state.syncer = Syncer(s, db, client)
            if start_sync:
                task = asyncio.create_task(app.state.syncer.run_forever(stop))
        else:
            log.warning("Cartrack sin configurar: faltan CARTRACK_BASE_URL, CARTRACK_USERNAME o CARTRACK_API_KEY")
        yield
        stop.set()
        if task:
            await task
        if client:
            await client.close()

    app = FastAPI(title="Grúas Aro · Cartrack", version="1.0.0", lifespan=lifespan,
                  docs_url=None, redoc_url=None, openapi_url=None)
    app.state.db = db
    if s.cors_origins:
        app.add_middleware(CORSMiddleware, allow_origins=s.cors_origins, allow_methods=["GET"],
                           allow_headers=["Authorization"])

    def auth(request: Request) -> None:
        if not s.app_token:
            raise HTTPException(503, "APP_TOKEN sin configurar")
        header = request.headers.get("Authorization", "")
        token = header[7:] if header.startswith("Bearer ") else ""
        if not hmac.compare_digest(token.encode(), s.app_token.encode()):
            raise HTTPException(401, "Token no válido")

    @app.get("/salud")
    def salud():
        rows = {r["tipo"]: r for r in db.query("SELECT * FROM sync_log")}
        return {"cartrack_configurado": s.cartrack_configured, "sincronizacion": rows, "ahora": int(time.time())}

    @app.get("/api/vehiculos", dependencies=[Depends(auth)])
    def vehiculos():
        """Estado actual de cada camión: posición, contacto, velocidad, km y combustible."""
        return db.query("SELECT * FROM vehiculos_estado ORDER BY matricula")

    @app.get("/api/catalogo", dependencies=[Depends(auth)])
    async def catalogo():
        """Ficha de cada camión tal como está dada de alta en Cartrack (consulta en directo)."""
        syncer = getattr(app.state, "syncer", None)
        if not syncer:
            raise HTTPException(503, "Cartrack sin configurar")
        try:
            rows = await syncer.client.get_all(s.path_vehicles)
        except CartrackError as exc:
            raise HTTPException(502, f"Cartrack no responde: {exc}")
        return [v for v in (normalize_vehicle(r) for r in rows) if v]

    cache_rutas = CacheRutas()

    @app.get("/api/ruta", dependencies=[Depends(auth)])
    async def ruta(matricula: str, desde: int, hasta: int):
        """Recorrido de un camión entre dos instantes (epoch en segundos, máximo 2 días)."""
        syncer = getattr(app.state, "syncer", None)
        if not syncer:
            raise HTTPException(503, "Cartrack sin configurar")
        if hasta <= desde or hasta - desde > 2 * 86400:
            raise HTTPException(422, "Intervalo no válido (máximo 2 días)")
        mat = norm_plate(matricula)
        clave = f"{mat}:{desde}:{hasta}"
        if (c := cache_rutas.leer(clave)) is not None:
            return c
        zona = ZoneInfo(os.environ.get("CARTRACK_ZONA", "Europe/Madrid"))   # Cartrack interpreta las horas en la zona de la cuenta
        fmt = lambda t: datetime.fromtimestamp(t, zona).strftime("%Y-%m-%d %H:%M:%S")
        try:
            eventos = await syncer.client.get_all(f"/vehicles/{mat}/events", {"start_timestamp": fmt(desde), "end_timestamp": fmt(hasta), "limit": 1000}, max_pages=12)
        except CartrackError as exc:
            raise HTTPException(502, f"Cartrack no responde: {exc}")
        pts = puntos(eventos, s.odometer_unit)
        out = {"matricula": mat, "resumen": resumen(pts), "paradas": paradas(pts),
               "puntos": [[p["t"], p["lat"], p["lon"], p["v"]] for p in simplificar(pts)]}
        cache_rutas.guardar(clave, out, hasta)
        return out

    @app.get("/api/vehiculos/{matricula}", dependencies=[Depends(auth)])
    def vehiculo(matricula: str):
        rows = db.query("SELECT * FROM vehiculos_estado WHERE matricula=?", (norm_plate(matricula),))
        if not rows:
            raise HTTPException(404, "Matrícula sin datos de Cartrack")
        return rows[0]

    @app.get("/api/vehiculos/{matricula}/odometro", dependencies=[Depends(auth)])
    def odometro(matricula: str):
        """Kilómetros actuales: la app los usa para la salida y el cierre de la jornada."""
        rows = db.query("SELECT matricula, odometro_km, evento_ts, actualizado_ts FROM vehiculos_estado WHERE matricula=?",
                        (norm_plate(matricula),))
        if not rows or rows[0]["odometro_km"] is None:
            raise HTTPException(404, "Sin cuentakilómetros para esa matrícula")
        return rows[0]

    @app.get("/api/viajes", dependencies=[Depends(auth)])
    def viajes(matricula: str | None = None, desde: str | None = Query(None, description="AAAA-MM-DD"),
               hasta: str | None = Query(None, description="AAAA-MM-DD")):
        sql, params = "SELECT * FROM viajes WHERE 1=1", []
        if matricula:
            sql += " AND matricula=?"; params.append(norm_plate(matricula))
        if desde:
            sql += " AND inicio_ts>=?"; params.append(_day_ts(desde))
        if hasta:
            sql += " AND inicio_ts<?"; params.append(_day_ts(hasta) + 86400)
        return db.query(sql + " ORDER BY inicio_ts DESC LIMIT 1000", tuple(params))

    @app.get("/api/resumen-dia", dependencies=[Depends(auth)])
    def resumen_dia(fecha: str = Query(..., description="AAAA-MM-DD")):
        """Km, tiempo en marcha y ralentí por camión en un día."""
        ini = _day_ts(fecha)
        return db.query("""SELECT matricula, COUNT(*) AS viajes, ROUND(SUM(distancia_km),1) AS km,
                           SUM(duracion_s) AS segundos_marcha, SUM(ralenti_s) AS segundos_ralenti,
                           MIN(inicio_ts) AS primer_arranque, MAX(fin_ts) AS ultima_parada
                           FROM viajes WHERE inicio_ts>=? AND inicio_ts<? GROUP BY matricula ORDER BY matricula""",
                        (ini, ini + 86400))

    odometro_inicio: dict[tuple[str, str], float] = {}

    @app.get("/api/km-hoy", dependencies=[Depends(auth)])
    async def km_hoy():
        """Km hechos hoy por cada camión: cuentakilómetros actual menos el del primer dato GPS del día.
        Así cuenta también el viaje en curso (los viajes de Cartrack solo aparecen al terminar)."""
        syncer = getattr(app.state, "syncer", None)
        if not syncer:
            raise HTTPException(503, "Cartrack sin configurar")
        zona = ZoneInfo(os.environ.get("CARTRACK_ZONA", "Europe/Madrid"))
        ahora = datetime.now(zona)
        hoy = ahora.strftime("%Y-%m-%d")
        out = {}
        for e in db.query("SELECT matricula, odometro_km FROM vehiculos_estado"):
            mat, odo = e["matricula"], e["odometro_km"]
            if odo is None:
                continue
            clave = (mat, hoy)
            if clave not in odometro_inicio:
                try:
                    ev = await syncer.client.get_all(f"/vehicles/{mat}/events", {"start_timestamp": f"{hoy} 00:00:00",
                                                     "end_timestamp": ahora.strftime("%Y-%m-%d %H:%M:%S"), "limit": 1}, max_pages=1)
                except CartrackError:
                    continue
                pts = puntos(ev, s.odometer_unit)
                if not pts or pts[0]["odo"] is None:
                    out[mat] = 0.0          # aún no se ha movido hoy
                    continue
                odometro_inicio[clave] = pts[0]["odo"]
                for k in [k for k in odometro_inicio if k[1] != hoy]:
                    odometro_inicio.pop(k)
            out[mat] = round(max(0.0, odo - odometro_inicio[clave]), 1)
        return out

    @app.get("/api/posiciones", dependencies=[Depends(auth)])
    def posiciones(matricula: str, fecha: str = Query(..., description="AAAA-MM-DD")):
        """Recorrido de un camión en un día (puntos guardados en cada sincronización)."""
        ini = _day_ts(fecha)
        return db.query("SELECT ts, lat, lon, velocidad, contacto FROM posiciones WHERE matricula=? AND ts>=? AND ts<? ORDER BY ts",
                        (norm_plate(matricula), ini, ini + 86400))

    return app


def _day_ts(day: str) -> int:
    try:
        return int(datetime.strptime(day, "%Y-%m-%d").timestamp())
    except ValueError:
        raise HTTPException(400, "Fecha con formato AAAA-MM-DD")


app = build_app()
