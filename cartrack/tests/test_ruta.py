from app.ruta import paradas, puntos, resumen, simplificar


def ev(t, lat, lon, v, on=True, odo=None):
    return {"event_ts": t, "latitude": lat, "longitude": lon, "speed": v, "ignition": on, "odometer": odo}


def test_ruta_paradas_y_km():
    eventos = [
        ev("2026-12-01 07:00:00+01", 38.99, -1.85, 0, False, 1_000_000),
        ev("2026-12-01 07:05:00+01", 38.99, -1.85, 0, True, 1_000_000),     # 5 min parado en la nave
        ev("2026-12-01 07:06:00+01", 39.00, -1.86, 60, True, 1_001_000),
        ev("2026-12-01 07:20:00+01", 39.10, -1.95, 80, True, 1_019_000),
        ev("2026-12-01 07:21:00+01", 39.11, -1.96, 0, True, 1_020_000),     # descarga: 40 min
        ev("2026-12-01 08:01:00+01", 39.11, -1.96, 0, False, 1_020_000),
        ev("2026-12-01 08:02:00+01", 39.11, -1.96, 30, True, 1_020_200),
        ev("2026-12-01 08:02:00+01", 0, 0, 30, True, None),                  # punto sin GPS: fuera
    ]
    pts = puntos(eventos)
    assert len(pts) == 7 and pts[0]["odo"] == 1000.0
    ps = paradas(pts)
    assert [p["segundos"] for p in ps] == [300, 2400] and ps[0]["primera"] and ps[1]["motor_apagado"] is False
    r = resumen(pts)
    assert r["km"] == 20.2 and r["vel_max"] == 80
    assert simplificar(pts) == pts
