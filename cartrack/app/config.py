"""Configuración leída de variables de entorno (o de un fichero .env)."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _load_dotenv(path: str = ".env") -> None:
    """Carga un .env sencillo (CLAVE=valor) sin sobrescribir variables ya definidas."""
    p = Path(path)
    if not p.exists():
        return
    for line in p.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


@dataclass(frozen=True)
class Settings:
    base_url: str
    username: str
    api_key: str
    path_vehicles: str
    path_status: str
    path_trips: str
    odometer_unit: str
    sync_status_seconds: int
    sync_trips_seconds: int
    trips_lookback_days: int
    positions_keep_days: int
    app_token: str
    cors_origins: list[str]
    db_path: str
    log_level: str

    @property
    def cartrack_configured(self) -> bool:
        return bool(self.base_url and self.username and self.api_key)


def get_settings() -> Settings:
    _load_dotenv(os.environ.get("ENV_FILE", ".env"))
    e = os.environ.get
    return Settings(
        base_url=e("CARTRACK_BASE_URL", "").rstrip("/"),
        username=e("CARTRACK_USERNAME", ""),
        api_key=e("CARTRACK_API_KEY", ""),
        path_vehicles=e("CARTRACK_PATH_VEHICLES", "/vehicles"),
        path_status=e("CARTRACK_PATH_STATUS", "/vehicles/status"),
        path_trips=e("CARTRACK_PATH_TRIPS", "/trips"),
        odometer_unit=e("CARTRACK_ODOMETER_UNIT", "m").lower(),
        sync_status_seconds=int(e("SYNC_STATUS_SECONDS", "120")),
        sync_trips_seconds=int(e("SYNC_TRIPS_SECONDS", "900")),
        trips_lookback_days=int(e("TRIPS_LOOKBACK_DAYS", "2")),
        positions_keep_days=int(e("POSITIONS_KEEP_DAYS", "30")),
        app_token=e("APP_TOKEN", ""),
        cors_origins=[o.strip() for o in e("CORS_ORIGINS", "").split(",") if o.strip()],
        db_path=e("DB_PATH", "./data/cartrack.sqlite3"),
        log_level=e("LOG_LEVEL", "INFO").upper(),
    )
