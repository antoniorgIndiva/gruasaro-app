"""Almacenamiento local en SQLite (un único fichero, sin servidor de base de datos)."""
from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS vehiculos_estado (
  matricula TEXT PRIMARY KEY,
  cartrack_id TEXT, lat REAL, lon REAL, velocidad REAL, contacto INTEGER,
  odometro_km REAL, combustible REAL, evento_ts INTEGER, actualizado_ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS posiciones (
  matricula TEXT NOT NULL, ts INTEGER NOT NULL, lat REAL, lon REAL, velocidad REAL, contacto INTEGER,
  PRIMARY KEY (matricula, ts)
);
CREATE TABLE IF NOT EXISTS viajes (
  id TEXT PRIMARY KEY, matricula TEXT NOT NULL, inicio_ts INTEGER, fin_ts INTEGER,
  distancia_km REAL, duracion_s REAL, ralenti_s REAL, origen TEXT, destino TEXT, actualizado_ts INTEGER
);
CREATE INDEX IF NOT EXISTS viajes_matricula_inicio ON viajes(matricula, inicio_ts);
CREATE TABLE IF NOT EXISTS sync_log (
  tipo TEXT PRIMARY KEY, ok_ts INTEGER, error_ts INTEGER, error TEXT
);
"""


class DB:
    def __init__(self, path: str):
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self._con = sqlite3.connect(path, check_same_thread=False)
        self._con.row_factory = sqlite3.Row
        self._lock = threading.Lock()
        with self._lock:
            self._con.executescript(SCHEMA)
            self._con.execute("PRAGMA journal_mode=WAL")

    def upsert_estados(self, estados: list[dict]) -> None:
        now = int(time.time())
        with self._lock, self._con:
            for e in estados:
                contacto = None if e.get("contacto") is None else int(e["contacto"])
                self._con.execute(
                    """INSERT INTO vehiculos_estado VALUES (:matricula,:cartrack_id,:lat,:lon,:velocidad,:contacto,
                       :odometro_km,:combustible,:evento_ts,:now)
                       ON CONFLICT(matricula) DO UPDATE SET cartrack_id=excluded.cartrack_id, lat=excluded.lat,
                       lon=excluded.lon, velocidad=excluded.velocidad, contacto=excluded.contacto,
                       odometro_km=COALESCE(excluded.odometro_km, odometro_km),
                       combustible=COALESCE(excluded.combustible, combustible),
                       evento_ts=excluded.evento_ts, actualizado_ts=excluded.actualizado_ts""",
                    {**e, "contacto": contacto, "now": now})
                if e.get("lat") is not None and e.get("lon") is not None:
                    self._con.execute(
                        "INSERT OR IGNORE INTO posiciones VALUES (?,?,?,?,?,?)",
                        (e["matricula"], e.get("evento_ts") or now, e["lat"], e["lon"], e.get("velocidad"), contacto))

    def upsert_viajes(self, viajes: list[dict]) -> int:
        now = int(time.time())
        with self._lock, self._con:
            for v in viajes:
                self._con.execute(
                    """INSERT INTO viajes VALUES (:id,:matricula,:inicio_ts,:fin_ts,:distancia_km,:duracion_s,
                       :ralenti_s,:origen,:destino,:now)
                       ON CONFLICT(id) DO UPDATE SET fin_ts=excluded.fin_ts, distancia_km=excluded.distancia_km,
                       duracion_s=excluded.duracion_s, ralenti_s=excluded.ralenti_s, origen=excluded.origen,
                       destino=excluded.destino, actualizado_ts=excluded.actualizado_ts""",
                    {**v, "origen": _txt(v.get("origen")), "destino": _txt(v.get("destino")), "now": now})
        return len(viajes)

    def purge_posiciones(self, keep_days: int) -> None:
        limite = int(time.time()) - keep_days * 86400
        with self._lock, self._con:
            self._con.execute("DELETE FROM posiciones WHERE ts < ?", (limite,))

    def log_sync(self, tipo: str, error: str | None = None) -> None:
        now = int(time.time())
        with self._lock, self._con:
            if error:
                self._con.execute("""INSERT INTO sync_log(tipo,error_ts,error) VALUES (?,?,?)
                    ON CONFLICT(tipo) DO UPDATE SET error_ts=excluded.error_ts, error=excluded.error""", (tipo, now, error[:500]))
            else:
                self._con.execute("""INSERT INTO sync_log(tipo,ok_ts) VALUES (?,?)
                    ON CONFLICT(tipo) DO UPDATE SET ok_ts=excluded.ok_ts""", (tipo, now))

    def query(self, sql: str, params: tuple = ()) -> list[dict]:
        with self._lock:
            return [dict(r) for r in self._con.execute(sql, params).fetchall()]


def _txt(v) -> str | None:
    if v is None:
        return None
    return v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)
