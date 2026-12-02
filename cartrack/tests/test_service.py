"""Pruebas con un Cartrack simulado (no hace falta conexión ni credenciales reales)."""
import os
os.environ.setdefault("DB_PATH", ":memory:")
os.environ["ENV_FILE"] = "/nonexistent"

import dataclasses
import httpx
from fastapi.testclient import TestClient

from app.cartrack import normalize_status, normalize_trip, normalize_vehicle, norm_plate, to_ts
from app.config import get_settings
from app.main import build_app

ESTADO = {"data": [
    {"registration": "0387-GSR", "vehicle_id": 11, "latitude": 38.97, "longitude": -1.85, "speed": 0,
     "ignition": "OFF", "odometer": 416804000, "fuel_level": 62, "event_ts": "2026-11-30 07:20:00"},
    {"registration": "4821 LBM", "vehicle_id": 12, "location": {"latitude": 38.99, "longitude": -1.86},
     "speed": 54, "ignition": True, "odometer": 292851500, "event_ts": 1796020800000},
]}
VIAJES = {"data": [
    {"trip_id": "t1", "registration": "0387-GSR", "start_timestamp": "2026-11-30 07:30:00",
     "end_timestamp": "2026-11-30 08:10:00", "distance": 38200, "duration": 2400, "idle_time": 180,
     "start_location": "Campollano", "end_location": "Finca La Torrecica"},
]}
llamadas = []


def fake_cartrack(request: httpx.Request) -> httpx.Response:
    llamadas.append(request)
    if request.headers.get("Authorization", "") != httpx.BasicAuth("usuario", "clave")._auth_header:
        return httpx.Response(401)
    if request.url.path.endswith("/vehicles/status"):
        return httpx.Response(200, json=ESTADO)
    if request.url.path.endswith("/trips"):
        return httpx.Response(200, json=VIAJES)
    return httpx.Response(404)


def make_app(**over):
    s = dataclasses.replace(get_settings(), base_url="https://fleetapi-es.example/rest", username="usuario",
                            api_key="clave", app_token="secreto", db_path=":memory:", **over)
    return build_app(s, transport=httpx.MockTransport(fake_cartrack), start_sync=False)


def test_normalizacion():
    assert norm_plate("0387-gsr") == "0387GSR"
    e = normalize_status(ESTADO["data"][0], odometer_unit="m")
    assert e.matricula == "0387GSR" and e.odometro_km == 416804.0 and e.contacto is False and e.combustible == 62
    e2 = normalize_status(ESTADO["data"][1])
    assert e2.lat == 38.99 and e2.contacto is True and e2.evento_ts == 1796020800
    t = normalize_trip(VIAJES["data"][0])
    assert t.distancia_km == 38.2 and t.matricula == "0387GSR" and t.inicio_ts == to_ts("2026-11-30 07:30:00")
    # Formato real de la API de España: viaje corto en metros y duraciones en *_seconds
    corto = normalize_trip({"registration": "7635KTJ", "start_timestamp": "2026-12-01 09:40:41+01",
                            "trip_distance": 3200, "trip_duration": "00:09:10", "trip_duration_seconds": 550,
                            "idle_time": "00:01:00", "idle_time_seconds": 60})
    assert corto.distancia_km == 3.2 and corto.duracion_s == 550 and corto.ralenti_s == 60


def test_sincroniza_y_sirve_api():
    app = make_app()
    with TestClient(app) as tc:
        assert tc.portal.call(app.state.syncer.sync_status) == 2
        assert tc.portal.call(app.state.syncer.sync_trips) == 1
        assert tc.get("/api/vehiculos").status_code == 401
        h = {"Authorization": "Bearer secreto"}
        vs = tc.get("/api/vehiculos", headers=h).json()
        assert [v["matricula"] for v in vs] == ["0387GSR", "4821LBM"]
        odo = tc.get("/api/vehiculos/0387-GSR/odometro", headers=h).json()
        assert odo["odometro_km"] == 416804.0
        vj = tc.get("/api/viajes", params={"matricula": "0387 GSR", "desde": "2026-11-30", "hasta": "2026-11-30"}, headers=h).json()
        assert len(vj) == 1 and vj[0]["destino"] == "Finca La Torrecica"
        rd = tc.get("/api/resumen-dia", params={"fecha": "2026-11-30"}, headers=h).json()
        assert rd[0]["km"] == 38.2
        assert tc.get("/salud").json()["sincronizacion"]["estado"]["ok_ts"]


def test_credenciales_malas_se_registran():
    app = make_app()
    app2 = build_app(dataclasses.replace(get_settings(), base_url="https://x/rest", username="otro", api_key="mal",
                                         app_token="t", db_path=":memory:"),
                     transport=httpx.MockTransport(fake_cartrack), start_sync=False)
    with TestClient(app2) as tc:
        assert tc.portal.call(app2.state.syncer.sync_status) == 0
        err = tc.get("/salud").json()["sincronizacion"]["estado"]["error"]
        assert "rechazadas" in err


def test_reintenta_ante_429():
    from app.cartrack import CartrackClient
    import asyncio
    n = {"c": 0}
    def handler(req):
        n["c"] += 1
        return httpx.Response(429, headers={"Retry-After": "0"}) if n["c"] < 3 else httpx.Response(200, json={"data": []})
    async def run():
        c = CartrackClient("https://x/rest", "u", "k", transport=httpx.MockTransport(handler), backoff=0)
        r = await c.get("/vehicles/status"); await c.close(); return r
    assert asyncio.run(run()) == {"data": []} and n["c"] == 3


def test_ficha_vehiculo():
    v = normalize_vehicle({"vehicle_id": 455219944, "registration": "7635KTJ", "manufacturer": "Isuzu", "model": "N Series",
                           "model_year": 2019, "colour": "White", "chassis_number": "JALFRR90MF7000612", "vehicle_name": None})
    assert v == {"matricula": "7635KTJ", "cartrack_id": "455219944", "marca": "Isuzu", "modelo": "N Series", "anio": 2019,
                 "color": "White", "bastidor": "JALFRR90MF7000612", "nombre": None}
