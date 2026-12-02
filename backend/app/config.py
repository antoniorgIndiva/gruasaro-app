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
    )
