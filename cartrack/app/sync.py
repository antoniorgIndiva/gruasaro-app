"""Sincronización periódica Cartrack -> base de datos local."""
from __future__ import annotations

import asyncio
import logging
import os
import time
from datetime import datetime, timedelta

from .cartrack import CartrackClient, CartrackError, extract_rows, normalize_many, normalize_status, normalize_trip, norm_plate
from .config import Settings
from .db import DB

log = logging.getLogger("sync")


class Syncer:
    def __init__(self, settings: Settings, db: DB, client: CartrackClient):
        self.s, self.db, self.client = settings, db, client
        self.p_from = os.environ.get("CARTRACK_TRIPS_PARAM_FROM", "start_timestamp")
        self.p_to = os.environ.get("CARTRACK_TRIPS_PARAM_TO", "end_timestamp")
        self.date_fmt = os.environ.get("CARTRACK_TRIPS_DATE_FORMAT", "%Y-%m-%d %H:%M:%S")

    async def sync_status(self) -> int:
        try:
            rows = await self.client.get_all(self.s.path_status)
            estados = normalize_many(rows, normalize_status, odometer_unit=self.s.odometer_unit)
            if rows and not estados:
                raise CartrackError("Cartrack devolvió vehículos pero sin matrícula reconocible: revisa los campos con probe.py")
            self.db.upsert_estados([e.dict() for e in estados])
            self.db.purge_posiciones(self.s.positions_keep_days)
            self.db.log_sync("estado")
            log.info("Estado actualizado: %d vehículos", len(estados))
            return len(estados)
        except Exception as exc:  # se registra y se reintenta en el siguiente ciclo
            self.db.log_sync("estado", str(exc))
            log.error("Error al sincronizar estado: %s", exc)
            return 0

    async def sync_trips(self) -> int:
        try:
            hasta = datetime.now()
            desde = hasta - timedelta(days=self.s.trips_lookback_days)
            params = {self.p_from: desde.strftime(self.date_fmt), self.p_to: hasta.strftime(self.date_fmt)}
            viajes = []
            if "{registration}" in self.s.path_trips:
                # API que pide los viajes vehículo a vehículo
                for v in self.db.query("SELECT matricula FROM vehiculos_estado"):
                    path = self.s.path_trips.replace("{registration}", v["matricula"])
                    rows = await self.client.get_all(path, params)
                    viajes += normalize_many(rows, normalize_trip, default_plate=v["matricula"], odometer_unit=self.s.odometer_unit)
            else:
                rows = await self.client.get_all(self.s.path_trips, params)
                viajes = normalize_many(rows, normalize_trip, odometer_unit=self.s.odometer_unit)
            n = self.db.upsert_viajes([t.dict() for t in viajes])
            self.db.log_sync("viajes")
            log.info("Viajes actualizados: %d", n)
            return n
        except Exception as exc:
            self.db.log_sync("viajes", str(exc))
            log.error("Error al sincronizar viajes: %s", exc)
            return 0

    async def run_forever(self, stop: asyncio.Event) -> None:
        next_status = next_trips = 0.0
        while not stop.is_set():
            now = time.monotonic()
            if now >= next_status:
                await self.sync_status(); next_status = now + self.s.sync_status_seconds
            if now >= next_trips:
                await self.sync_trips(); next_trips = now + self.s.sync_trips_seconds
            try:
                await asyncio.wait_for(stop.wait(), timeout=5)
            except asyncio.TimeoutError:
                pass
