"""Cliente de la Fleet API de Cartrack y normalización de sus respuestas.

Los nombres exactos de los campos dependen de la versión de la API, así que
cada dato se busca entre varios nombres posibles. Si al ejecutar `probe.py`
aparece algún campo con otro nombre, basta con añadirlo a la lista correspondiente.
"""
from __future__ import annotations

import asyncio
import logging
import re
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from typing import Any, Iterable

import httpx

log = logging.getLogger("cartrack")


class CartrackError(Exception):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


class CartrackClient:
    def __init__(self, base_url: str, username: str, api_key: str, *, timeout: float = 20.0,
                 transport: httpx.AsyncBaseTransport | None = None, max_retries: int = 4,
                 backoff: float = 2.0):
        self._client = httpx.AsyncClient(
            base_url=base_url, auth=httpx.BasicAuth(username, api_key), timeout=timeout,
            headers={"Accept": "application/json"}, transport=transport)
        self._max_retries = max_retries
        self._backoff = backoff

    async def close(self) -> None:
        await self._client.aclose()

    async def get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        """GET con reintentos ante límite de peticiones (429) y errores de servidor (5xx)."""
        delay = self._backoff
        for intento in range(self._max_retries + 1):
            try:
                r = await self._client.get(path, params=params)
            except httpx.TransportError as exc:
                if intento == self._max_retries:
                    raise CartrackError(f"Sin conexión con Cartrack: {exc}") from exc
                await asyncio.sleep(delay); delay *= 2
                continue
            if r.status_code == 429 or r.status_code >= 500:
                if intento == self._max_retries:
                    raise CartrackError(f"Cartrack respondió {r.status_code} en {path}", r.status_code)
                espera = float(r.headers.get("Retry-After", delay))
                log.warning("Cartrack %s en %s; reintento en %.0f s", r.status_code, path, espera)
                await asyncio.sleep(espera); delay *= 2
                continue
            if r.status_code in (401, 403):
                raise CartrackError("Credenciales de Cartrack rechazadas (revisa usuario y clave API)", r.status_code)
            if r.status_code >= 400:
                raise CartrackError(f"Cartrack respondió {r.status_code} en {path}: {r.text[:200]}", r.status_code)
            try:
                return r.json()
            except ValueError as exc:
                raise CartrackError(f"Respuesta no JSON en {path}") from exc
        raise CartrackError("Reintentos agotados")

    async def get_all(self, path: str, params: dict[str, Any] | None = None, max_pages: int = 50) -> list[dict]:
        """Devuelve todos los registros, siguiendo la paginación si la respuesta la indica."""
        params = dict(params or {})
        out: list[dict] = []
        for page in range(1, max_pages + 1):
            payload = await self.get(path, params)
            rows = extract_rows(payload)
            out.extend(rows)
            nxt = _next_page(payload, page)
            if not nxt or not rows:
                break
            params["page"] = nxt
        return out


def extract_rows(payload: Any) -> list[dict]:
    if isinstance(payload, list):
        return [r for r in payload if isinstance(r, dict)]
    if isinstance(payload, dict):
        for key in ("data", "results", "vehicles", "trips", "items"):
            val = payload.get(key)
            if isinstance(val, list):
                return [r for r in val if isinstance(r, dict)]
            if isinstance(val, dict):
                inner = extract_rows(val)
                if inner:
                    return inner
    return []


def _next_page(payload: Any, current: int) -> int | None:
    if not isinstance(payload, dict):
        return None
    meta = payload.get("meta") or payload.get("pagination") or {}
    last = meta.get("last_page") or meta.get("total_pages")
    if isinstance(last, int) and current < last:
        return current + 1
    if payload.get("next_page"):
        return current + 1
    return None


# ── Normalización ────────────────────────────────────────────────────────

def pick(row: dict, *candidates: str) -> Any:
    """Primer valor no vacío entre varios nombres (admite rutas con puntos: 'location.latitude')."""
    for cand in candidates:
        cur: Any = row
        for part in cand.split("."):
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            else:
                cur = None
                break
        if cur not in (None, ""):
            return cur
    return None


def norm_plate(value: Any) -> str:
    """'0387-GSR', '0387 gsr' y '0387GSR' se tratan como la misma matrícula."""
    return re.sub(r"[^A-Z0-9]", "", str(value or "").upper())


def to_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(str(value).replace(",", "."))
    except ValueError:
        return None


def to_bool(value: Any) -> bool | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    s = str(value).strip().lower()
    if s in ("1", "true", "on", "yes", "si", "sí"):
        return True
    if s in ("0", "false", "off", "no"):
        return False
    return None


def to_ts(value: Any) -> int | None:
    """Convierte a epoch en segundos (acepta epoch en s o ms y fechas ISO)."""
    if value is None:
        return None
    if isinstance(value, (int, float)) or str(value).isdigit():
        n = float(value)
        return int(n / 1000) if n > 1e12 else int(n)
    s = str(value).strip().replace(" ", "T")
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int(dt.timestamp())


@dataclass
class VehicleStatus:
    matricula: str
    cartrack_id: str | None
    lat: float | None
    lon: float | None
    velocidad: float | None
    contacto: bool | None
    odometro_km: float | None
    combustible: float | None
    evento_ts: int | None

    def dict(self) -> dict:
        return asdict(self)


def normalize_status(row: dict, odometer_unit: str = "m") -> VehicleStatus | None:
    plate = norm_plate(pick(row, "registration", "vehicle_registration", "registration_number", "plate",
                            "vehicle.registration", "license_plate"))
    if not plate:
        return None
    odo = to_float(pick(row, "odometer", "odometer_value", "vehicle.odometer", "odo", "mileage"))
    if odo is not None and odometer_unit == "m":
        odo = odo / 1000.0
    return VehicleStatus(
        matricula=plate,
        cartrack_id=str(pick(row, "vehicle_id", "id", "terminal_serial", "vehicle.id") or "") or None,
        lat=to_float(pick(row, "latitude", "lat", "location.latitude", "position.latitude", "gps.lat")),
        lon=to_float(pick(row, "longitude", "lng", "lon", "location.longitude", "position.longitude", "gps.lng")),
        velocidad=to_float(pick(row, "speed", "location.speed", "gps.speed")),
        contacto=to_bool(pick(row, "ignition", "ignition_status", "engine_on", "status.ignition")),
        odometro_km=round(odo, 1) if odo is not None else None,
        combustible=to_float(pick(row, "fuel_level", "fuel.level", "fuel_percentage", "fuel")),
        evento_ts=to_ts(pick(row, "event_ts", "timestamp", "last_updated", "updated_at", "location.timestamp", "gps_time")),
    )


@dataclass
class Trip:
    id: str
    matricula: str
    inicio_ts: int | None
    fin_ts: int | None
    distancia_km: float | None
    duracion_s: float | None
    ralenti_s: float | None
    origen: str | None
    destino: str | None

    def dict(self) -> dict:
        return asdict(self)


def normalize_trip(row: dict, default_plate: str = "", odometer_unit: str = "m") -> Trip | None:
    plate = norm_plate(pick(row, "registration", "vehicle_registration", "registration_number", "vehicle.registration")) or default_plate
    inicio = to_ts(pick(row, "start_timestamp", "start_time", "trip_start", "start.timestamp"))
    if not plate or inicio is None:
        return None
    dist = to_float(pick(row, "distance", "trip_distance", "distance_km"))
    if dist is not None and odometer_unit == "m":  # Cartrack da distancias en metros (igual que el cuentakilómetros)
        dist = dist / 1000.0
    trip_id = str(pick(row, "trip_id", "id") or f"{plate}-{inicio}")
    return Trip(
        id=trip_id, matricula=plate, inicio_ts=inicio,
        fin_ts=to_ts(pick(row, "end_timestamp", "end_time", "trip_end", "end.timestamp")),
        distancia_km=round(dist, 2) if dist is not None else None,
        duracion_s=to_float(pick(row, "trip_duration_seconds", "duration_seconds", "duration")),
        ralenti_s=to_float(pick(row, "idle_time_seconds", "idling_duration", "idle_duration")),
        origen=pick(row, "start_location", "start_address", "start.address", "start_location.address"),
        destino=pick(row, "end_location", "end_address", "end.address", "end_location.address"),
    )


def normalize_vehicle(row: dict) -> dict | None:
    """Ficha del camión en Cartrack (marca, modelo, año, bastidor…)."""
    plate = norm_plate(pick(row, "registration", "vehicle_registration", "registration_number", "plate"))
    if not plate:
        return None
    anio = pick(row, "model_year", "year")
    try:
        anio = int(anio) if anio not in (None, "") else None
    except (TypeError, ValueError):
        anio = None
    limpio = lambda v: (str(v).strip() or None) if v not in (None, "") else None
    return {
        "matricula": plate, "cartrack_id": limpio(pick(row, "vehicle_id", "id")),
        "marca": limpio(pick(row, "manufacturer", "make", "brand")), "modelo": limpio(pick(row, "model")),
        "anio": anio, "color": limpio(pick(row, "colour", "color")),
        "bastidor": limpio(pick(row, "chassis_number", "vin")),
        "nombre": limpio(pick(row, "vehicle_name", "client_vehicle_description", "name")),
    }


def normalize_many(rows: Iterable[dict], fn, **kw) -> list:
    out = []
    for r in rows:
        item = fn(r, **kw)
        if item is not None:
            out.append(item)
    return out
