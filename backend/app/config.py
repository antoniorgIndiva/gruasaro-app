"""Configuración leída de variables de entorno."""
from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from zoneinfo import ZoneInfo


@dataclass(frozen=True)
class Settings:
    database_url: str
    jwt_secret: str
    sesion_dias: int
    zona: ZoneInfo
    # Fichajes: margen admitido entre la hora del móvil y la del servidor
    jornada_diaria_horas: float = 8.0
    fichaje_futuro_max_min: int = 5
    fichaje_atraso_max_dias: int = 7
    datos_dir: str = "/srv/datos"
    cartrack_url: str = ""          # servicio interno de sincronización (p. ej. http://cartrack:8080)
    cartrack_token: str = ""
    anthropic_api_key: str = ""     # opcional: lectura automática de tickets
    deca_modo: str = "simulado"     # simulado | saycu (cuando haya API)
    google_maps_key: str = ""       # opcional: fondo de satélite de Google (Map Tiles API)


@lru_cache
def get_settings() -> Settings:
    secret = os.environ.get("JWT_SECRET", "")
    if len(secret) < 32:
        raise RuntimeError("JWT_SECRET debe tener al menos 32 caracteres")
    return Settings(
        database_url=os.environ["DATABASE_URL"],
        jwt_secret=secret,
        sesion_dias=int(os.environ.get("SESION_DIAS", "30")),
        zona=ZoneInfo(os.environ.get("ZONA_HORARIA", "Europe/Madrid")),
        jornada_diaria_horas=float(os.environ.get("JORNADA_DIARIA_HORAS", "8")),
        datos_dir=os.environ.get("DATOS_DIR", "/srv/datos"),
        cartrack_url=os.environ.get("CARTRACK_URL", "").rstrip("/"),
        cartrack_token=os.environ.get("CARTRACK_APP_TOKEN", ""),
        anthropic_api_key=os.environ.get("ANTHROPIC_API_KEY", ""),
        deca_modo=os.environ.get("DECA_MODO", "simulado"),
        google_maps_key=os.environ.get("GOOGLE_MAPS_KEY", ""),
    )
