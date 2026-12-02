"""Recorrido de un camión entre dos horas, a partir de los eventos GPS de Cartrack
(GET /vehicles/{matrícula}/events: un punto cada ~30 s con hora, posición, velocidad, contacto y cuentakilómetros).

Devuelve la línea del recorrido (simplificada), las paradas con su hora y duración y los km reales."""
from __future__ import annotations

import math
import time
from typing import Any

from .cartrack import pick, to_ts

PARADA_MIN_S = 180        # parado al menos 3 minutos = parada
VEL_PARADO = 3            # km/h


def _f(v: Any) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _dist_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def puntos(eventos: list[dict], unidad_odometro: str = "m") -> list[dict]:
    out = []
    for e in eventos:
        lat, lon = _f(pick(e, "latitude", "lat")), _f(pick(e, "longitude", "lon", "lng"))
        t = to_ts(pick(e, "event_ts", "timestamp"))
        if lat is None or lon is None or t is None or (abs(lat) < 0.01 and abs(lon) < 0.01):
            continue
        odo = _f(pick(e, "odometer"))
        if odo is not None and unidad_odometro == "m":
            odo /= 1000
        out.append({"t": t, "lat": round(lat, 6), "lon": round(lon, 6), "v": round(_f(pick(e, "speed")) or 0),
                    "on": bool(pick(e, "ignition")), "odo": round(odo, 2) if odo is not None else None})
    out.sort(key=lambda p: p["t"])
    # sin duplicados de la misma hora
    return [p for i, p in enumerate(out) if i == 0 or p["t"] != out[i - 1]["t"]]


def paradas(pts: list[dict]) -> list[dict]:
    """Tramos parados (velocidad casi cero) de al menos PARADA_MIN_S, con su hora de llegada y salida."""
    out, ini = [], None
    for i, p in enumerate(pts):
        parado = p["v"] <= VEL_PARADO
        if parado and ini is None:
            ini = i
        if (not parado or i == len(pts) - 1) and ini is not None:
            fin = i if parado else i - 1
            a, b = pts[ini], pts[fin]
            dur = b["t"] - a["t"]
            if dur >= PARADA_MIN_S:
                out.append({"desde": a["t"], "hasta": b["t"], "segundos": dur, "lat": a["lat"], "lon": a["lon"],
                            "motor_apagado": not any(x["on"] for x in pts[ini:fin + 1]),
                            "primera": ini == 0, "ultima": fin == len(pts) - 1})
            ini = None
    return out


def simplificar(pts: list[dict], max_puntos: int = 1500) -> list[dict]:
    """Quita puntos casi alineados o repetidos para que el mapa vaya ligero, sin perder curvas ni paradas."""
    if len(pts) <= max_puntos:
        return pts
    out = [pts[0]]
    for p in pts[1:-1]:
        q = out[-1]
        if _dist_km((q["lat"], q["lon"]), (p["lat"], p["lon"])) > 0.08 or abs(p["v"] - q["v"]) > 15:
            out.append(p)
    out.append(pts[-1])
    if len(out) > max_puntos:
        paso = math.ceil(len(out) / max_puntos)
        out = out[::paso] + [out[-1]]
    return out


def resumen(pts: list[dict]) -> dict:
    if not pts:
        return {"km": 0, "inicio": None, "fin": None, "vel_max": 0, "marcha_s": 0}
    odos = [p["odo"] for p in pts if p["odo"] is not None]
    if len(odos) >= 2:
        km = max(odos) - min(odos)
    else:
        km = sum(_dist_km((a["lat"], a["lon"]), (b["lat"], b["lon"])) for a, b in zip(pts, pts[1:]))
    marcha = sum(b["t"] - a["t"] for a, b in zip(pts, pts[1:]) if a["v"] > VEL_PARADO and b["t"] - a["t"] < 600)
    return {"km": round(km, 1), "inicio": pts[0]["t"], "fin": pts[-1]["t"], "vel_max": max(p["v"] for p in pts), "marcha_s": marcha}


class CacheRutas:
    """Los días ya pasados no cambian: se guardan en memoria para no volver a pedirlos a Cartrack."""
    def __init__(self, maximo: int = 60):
        self.maximo, self.datos = maximo, {}

    def leer(self, clave: str):
        return self.datos.get(clave)

    def guardar(self, clave: str, valor: dict, hasta_ts: int):
        if hasta_ts < time.time() - 3600:
            if len(self.datos) >= self.maximo:
                self.datos.pop(next(iter(self.datos)))
            self.datos[clave] = valor
