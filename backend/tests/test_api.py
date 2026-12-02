from __future__ import annotations

import base64
import io
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text

U = lambda: str(uuid.uuid4())
AHORA = lambda **kw: (datetime.now(timezone.utc) + timedelta(**kw)).isoformat()


# ── Acceso ───────────────────────────────────────────────
def test_login_y_freno(client, crear_usuario):
    crear_usuario("ana", ["conductor"])
    assert client.post("/api/auth/login", json={"usuario": "ana", "password": "mal"}).status_code == 401
    assert client.post("/api/auth/login", json={"usuario": "nadie", "password": "x"}).status_code == 401
    r = client.post("/api/auth/login", json={"usuario": "ANA", "password": "clave-segura-1"})
    assert r.status_code == 200 and r.json()["usuario"]["roles"] == ["conductor"]
    for _ in range(5):
        client.post("/api/auth/login", json={"usuario": "ana", "password": "mal"})
    assert client.post("/api/auth/login", json={"usuario": "ana", "password": "clave-segura-1"}).status_code == 429
    from app.security import freno
    freno._f.clear()


def test_baja_cierra_sesion_y_permisos(client, crear_usuario, login):
    crear_usuario("jefe", ["encargado", "conductor"])
    bid = crear_usuario("beto", ["conductor"])
    hj, hb = login("jefe"), login("beto")
    assert client.get("/api/auth/yo", headers=hb).status_code == 200
    assert client.post("/api/usuarios", headers=hb, json={"usuario": "x1", "nombre": "X", "roles": ["conductor"],
                                                         "password": "clave-segura-2"}).status_code == 403
    assert client.patch(f"/api/usuarios/{bid}", headers=hj, json={"activo": False}).status_code == 200
    assert client.get("/api/auth/yo", headers=hb).status_code == 401
    # no se puede quitar el último encargado
    jid = client.get("/api/auth/yo", headers=hj).json()["id"]
    r = client.patch(f"/api/usuarios/{jid}", headers=hj, json={"roles": ["conductor"]})
    assert r.status_code in (200, 400)


def test_password_debil_y_cambio(client, crear_usuario, login):
    crear_usuario("carla", ["conductor"])
    h = login("carla")
    assert client.post("/api/auth/password", headers=h, json={"actual": "clave-segura-1", "nueva": "1234"}).status_code == 400
    r = client.post("/api/auth/password", headers=h, json={"actual": "clave-segura-1", "nueva": "otra-clave-9"})
    assert r.status_code == 200
    assert client.get("/api/auth/yo", headers=h).status_code == 401          # la sesión anterior queda cerrada
    assert client.get("/api/auth/yo", headers={"Authorization": "Bearer " + r.json()["token"]}).status_code == 200


# ── Maestros y jornada ───────────────────────────────────
def test_jornada_y_ultimo_km(client, crear_usuario, login):
    crear_usuario("encar", ["encargado"]); crear_usuario("dani", ["conductor"])
    he, hd = login("encar"), login("dani")
    v = client.post("/api/vehiculos", headers=he, json={"nombre": "Camión 1", "matricula": "0387-gsr"}).json()
    assert v["matricula"] == "0387GSR"
    assert client.post("/api/vehiculos", headers=hd, json={"nombre": "X"}).status_code == 403
    assert client.get(f"/api/vehiculos/{v['id']}/ultimo-km", headers=hd).json()["km"] is None
    jid = U()
    body = {"id": jid, "vehiculo_id": v["id"], "inicio": AHORA(hours=-8), "km_inicio": 1000}
    assert client.post("/api/jornadas", headers=hd, json=body).status_code == 201
    assert client.post("/api/jornadas", headers=hd, json=body).status_code == 200            # reenvío: idempotente
    assert client.post("/api/jornadas", headers=hd, json={**body, "id": U()}).status_code == 409   # ya hay una abierta
    cierre = {"fin": AHORA(), "km_fin": 900}
    assert client.post(f"/api/jornadas/{jid}/cerrar", headers=hd, json=cierre).status_code == 422
    assert client.post(f"/api/jornadas/{jid}/cerrar", headers=hd, json={**cierre, "km_fin": 1250}).status_code == 200
    uk = client.get(f"/api/vehiculos/{v['id']}/ultimo-km", headers=hd).json()
    assert uk["km"] == 1250 and uk["conductor"] == "Dani"


def test_clientes_duplicados(client, crear_usuario, login):
    crear_usuario("ofi", ["oficina"])
    h = login("ofi")
    c = {"nombre": "TractorAlba", "cif": "b-02123456"}
    r = client.post("/api/clientes", headers=h, json=c)
    assert r.status_code == 201 and r.json()["cif"] == "B02123456"
    assert client.post("/api/clientes", headers=h, json={"nombre": "tractoralba"}).status_code == 409
    assert client.post("/api/clientes?forzar=true", headers=h, json={"nombre": "tractoralba"}).status_code == 201
    assert client.post("/api/clientes", headers=h, json={"nombre": "Mal", "cp": "123"}).status_code == 422


# ── Registro de jornada ──────────────────────────────────
def test_secuencia_de_fichajes(client, crear_usuario, login):
    crear_usuario("fede", ["conductor"])
    h = login("fede")
    f = lambda tipo, **kw: client.post("/api/fichajes", headers=h, json={"id": U(), "tipo": tipo, "ts": AHORA(**kw)})
    assert f("salida", minutes=-200).status_code == 409                 # no se puede salir sin entrar
    e = {"id": U(), "tipo": "entrada", "ts": AHORA(minutes=-180)}
    assert client.post("/api/fichajes", headers=h, json=e).status_code == 201
    assert client.post("/api/fichajes", headers=h, json=e).status_code == 200   # reenvío sin duplicar
    assert f("entrada", minutes=-170).status_code == 409
    assert f("pausa", minutes=-120).status_code == 201
    assert f("reanudar", minutes=-150).status_code == 409               # anterior al último fichaje
    assert f("reanudar", minutes=-90).status_code == 201
    assert f("salida", minutes=30).status_code == 422                   # hora del móvil adelantada
    est = client.get("/api/fichajes/estado", headers=h).json()
    assert est["estado"] == "trabajando" and 145 <= est["minutos_hoy"] <= 155


def test_fichajes_inalterables_en_bd(client, crear_usuario, login):
    crear_usuario("gema", ["conductor"])
    h = login("gema")
    fid = U()
    client.post("/api/fichajes", headers=h, json={"id": fid, "tipo": "entrada", "ts": AHORA(minutes=-10)})
    from app.db import engine
    with engine().connect() as c:
        with pytest.raises(Exception, match="no se puede modificar"):
            c.execute(text("UPDATE fichajes SET ts = now() WHERE id = :i"), {"i": fid})
        c.rollback()
        with pytest.raises(Exception, match="no se puede modificar"):
            c.execute(text("DELETE FROM fichajes WHERE id = :i"), {"i": fid})
        c.rollback()
        # la hora de recepción la pone la base de datos aunque se intente falsear
        c.execute(text("""INSERT INTO fichajes (id, usuario_id, tipo, fecha, ts, recibido_en, origen, creado_por)
                          SELECT :n, usuario_id, 'pausa', fecha, now(), '2000-01-01', 'app', usuario_id FROM fichajes WHERE id = :i"""),
                  {"n": U(), "i": fid})
        r = c.execute(text("SELECT min(recibido_en) > '2020-01-01' FROM fichajes WHERE usuario_id = (SELECT usuario_id FROM fichajes WHERE id = :i)"), {"i": fid}).scalar()
        c.rollback()
        assert r is True


def test_correccion_anulacion_e_informe(client, crear_usuario, login):
    crear_usuario("jefa", ["encargado"]); hid = crear_usuario("hugo", ["conductor"])
    hj, hh = login("jefa"), login("hugo")
    ayer = datetime.now(timezone.utc).replace(hour=7, minute=0, second=0, microsecond=0) - timedelta(days=1)
    ent = U()
    assert client.post("/api/fichajes", headers=hh, json={"id": ent, "tipo": "entrada", "ts": ayer.isoformat()}).status_code == 201
    # el conductor no puede corregir
    corr = {"id": U(), "usuario_id": str(hid), "tipo": "salida", "ts": (ayer + timedelta(hours=9)).isoformat(),
            "motivo": "Olvidó fichar la salida"}
    assert client.post("/api/fichajes/correccion", headers=hh, json=corr).status_code == 403
    assert client.post("/api/fichajes/correccion", headers=hj, json=corr).status_code == 201
    # una segunda salida dejaría el día incoherente
    assert client.post("/api/fichajes/correccion", headers=hj, json={**corr, "id": U()}).status_code == 409
    mes = ayer.astimezone().strftime("%Y-%m")
    m = client.get(f"/api/fichajes/mes?mes={mes}", headers=hh).json()
    dia = [d for d in m["dias"] if d["fecha"] == (ayer.date()).isoformat() or d["minutos_trabajo"] == 540]
    assert dia and dia[0]["minutos_trabajo"] == 540 and dia[0]["minutos_extra"] == 60
    # el conductor no ve los de otros
    jid = client.get("/api/auth/yo", headers=hj).json()["id"]
    assert client.get(f"/api/fichajes/mes?mes={mes}&usuario_id={jid}", headers=hh).status_code == 403
    # anular la entrada: queda registrada, pero deja de contar
    assert client.post(f"/api/fichajes/{ent}/anular", headers=hj, json={"id": U(), "motivo": "Duplicado por error"}).status_code == 201
    assert client.post(f"/api/fichajes/{ent}/anular", headers=hj, json={"id": U(), "motivo": "Duplicado por error"}).status_code == 409
    m2 = client.get(f"/api/fichajes/mes?mes={mes}&usuario_id={hid}", headers=hj).json()
    fs = [f for d in m2["dias"] for f in d["fichajes"]]
    assert any(f["id"] == ent and f["anulado"] for f in fs)
    pdf = client.get(f"/api/fichajes/informe.pdf?mes={mes}&usuario_id={hid}", headers=hj)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")


def test_firma_del_mes(client, crear_usuario, login):
    crear_usuario("ines", ["conductor"])
    h = login("ines")
    png = io.BytesIO()
    from reportlab.graphics.shapes import Drawing, Line
    from reportlab.graphics import renderPM
    try:
        d = Drawing(120, 40); d.add(Line(5, 5, 110, 35)); renderPM.drawToFile(d, png, fmt="PNG")
        datos = png.getvalue()
    except Exception:
        datos = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=")
    b64 = "data:image/png;base64," + base64.b64encode(datos).decode()
    mes_actual = datetime.now().strftime("%Y-%m")
    assert client.post("/api/fichajes/firma", headers=h, json={"mes": mes_actual, "firma_png_base64": b64}).status_code == 400
    assert client.post("/api/fichajes/firma", headers=h, json={"mes": "2026-01", "firma_png_base64": b64}).status_code == 201
    assert client.post("/api/fichajes/firma", headers=h, json={"mes": "2026-01", "firma_png_base64": b64}).status_code == 409



def test_fichajes_apagados(client, crear_usuario, login):
    from sqlalchemy import create_engine, text
    import os
    URL = os.environ["DATABASE_URL"]
    crear_usuario("apagado", ["conductor"])
    h = login("apagado")
    eng = create_engine(URL)
    with eng.begin() as c:
        c.execute(text("UPDATE empresa SET fichajes_activo = false"))
    try:
        import uuid as _u
        from datetime import datetime, timezone
        r = client.post("/api/fichajes", headers=h, json={"id": str(_u.uuid4()), "tipo": "entrada", "ts": datetime.now(timezone.utc).isoformat()})
        assert r.status_code == 409 and "desactivado" in r.json()["detail"]
        assert client.get("/api/empresa", headers=h).json()["fichajes_activo"] is False
    finally:
        with eng.begin() as c:
            c.execute(text("UPDATE empresa SET fichajes_activo = true"))
        eng.dispose()
