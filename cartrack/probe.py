"""Prueba de conexión con Cartrack.

Uso:  python probe.py
Comprueba las credenciales, muestra los campos que devuelve cada endpoint y
cómo los interpreta el servicio. No guarda nada y no muestra la clave API.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
from datetime import datetime, timedelta

from app.cartrack import CartrackClient, CartrackError, extract_rows, normalize_status, normalize_trip
from app.config import get_settings


def show(title: str, rows: list[dict], norm=None, **kw) -> None:
    print(f"\n=== {title}: {len(rows)} registros ===")
    if not rows:
        return
    print("Campos del primer registro:", ", ".join(sorted(rows[0].keys())))
    print("Ejemplo:", json.dumps(rows[0], ensure_ascii=False, default=str)[:800])
    if norm:
        n = norm(rows[0], **kw)
        print("Interpretado como:", n.dict() if n else "NO RECONOCIDO (añadir el nombre del campo en app/cartrack.py)")


async def main() -> int:
    s = get_settings()
    if not s.cartrack_configured:
        print("Faltan CARTRACK_BASE_URL, CARTRACK_USERNAME o CARTRACK_API_KEY en el .env"); return 2
    print(f"Servidor: {s.base_url}  Usuario: {s.username}")
    c = CartrackClient(s.base_url, s.username, s.api_key, max_retries=1)
    try:
        show("Vehículos", extract_rows(await c.get(s.path_vehicles)))
        show("Estado", extract_rows(await c.get(s.path_status)), normalize_status, odometer_unit=s.odometer_unit)
        hasta = datetime.now(); desde = hasta - timedelta(days=1)
        fmt = os.environ.get("CARTRACK_TRIPS_DATE_FORMAT", "%Y-%m-%d %H:%M:%S")
        params = {os.environ.get("CARTRACK_TRIPS_PARAM_FROM", "start_timestamp"): desde.strftime(fmt),
                  os.environ.get("CARTRACK_TRIPS_PARAM_TO", "end_timestamp"): hasta.strftime(fmt)}
        if "{registration}" not in s.path_trips:
            show("Viajes (últimas 24 h)", extract_rows(await c.get(s.path_trips, params)), normalize_trip)
        print("\nConexión correcta.")
        return 0
    except CartrackError as exc:
        print(f"\nERROR: {exc}"); return 1
    finally:
        await c.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
