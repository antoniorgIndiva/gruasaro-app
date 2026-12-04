from __future__ import annotations

import base64
import io
import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import text

U = lambda: str(uuid.uuid4())
AHORA = lambda **kw: (datetime.now(timezone.utc) + timedelta(**kw)).isoformat()
HOY = date.today().isoformat()


def _png() -> str:
    from reportlab.graphics.shapes import Drawing, Line
    from reportlab.graphics import renderPM
    try:
        d = Drawing(120, 40); d.add(Line(5, 5, 110, 35)); b = io.BytesIO(); renderPM.drawToFile(d, b, fmt="PNG")
        raw = b.getvalue()
    except Exception:
        raw = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=")
    return "data:image/png;base64," + base64.b64encode(raw).decode()


@pytest.fixture
def escena(client, crear_usuario, login):
    s = uuid.uuid4().hex[:6]
    crear_usuario(f"enc{s}", ["encargado", "conductor"])
    cid = crear_usuario(f"con{s}", ["conductor"])
    he, hc = login(f"enc{s}"), login(f"con{s}")
    client.put("/api/empresa", headers=he, json={"nombre_comercial": "Grúas Aro", "titular": "Antonio Romero Ortega",
                                                  "nif": "12345678Z", "iva_pct": 21, "retencion_pct": 0})
    v = client.post("/api/vehiculos", headers=he, json={"nombre": f"Camión {s}", "matricula": f"0{s[:3]}GSR"}).json()
    cli = client.post("/api/clientes?forzar=true", headers=he, json={"nombre": f"TractorAlba {s}", "cif": "B02123456",
                                                                     "tarifa_servicio": 90, "tarifa_km": 1.2, "tarifa_hora": 35, "dias_pago": 30}).json()
    return {"he": he, "hc": hc, "cid": str(cid), "v": v, "cli": cli}


def test_porte_deca_y_albaran(client, escena):
    he, hc, e = escena["he"], escena["hc"], escena
    p = {"fecha": HOY, "hora": "08:00", "conductor_id": e["cid"], "vehiculo_id": e["v"]["id"], "cliente_id": e["cli"]["id"],
         "tipo": "recogida", "maquina": "JCB 536-70", "maq": "e-8485 bgx", "origen": "Finca Bellavista"}
    assert client.post("/api/portes", headers=hc, json=p).status_code == 403
    porte = client.post("/api/portes", headers=he, json=p).json()
    assert porte["maq"] == "E-8485BGX" and porte["deca_numero"] is None
    assert client.post(f"/api/portes/{porte['id']}/empezar", headers=hc).status_code == 409        # sin DeCA
    assert client.post(f"/api/portes/{porte['id']}/deca", headers=he).status_code == 422           # falta destino
    p["destino"] = "Campa TractorAlba"
    porte = client.put(f"/api/portes/{porte['id']}", headers=he, json={**p, "emitir_deca": True}).json()
    assert porte["deca_numero"].startswith("SIM-") and porte["deca_simulado"]
    assert client.post(f"/api/portes/{porte['id']}/empezar", headers=hc).json()["estado"] == "encurso"
    mios = client.get(f"/api/portes?desde={HOY}&hasta={HOY}", headers=hc).json()
    assert [x["id"] for x in mios] == [porte["id"]]

    aid = U()
    alb = {"id": aid, "creado_en": AHORA(), "hora": "09:10", "porte_id": porte["id"], "cliente_id": e["cli"]["id"],
           "vehiculo_id": e["v"]["id"], "tipo": "recogida", "maquina": "JCB 536-70", "maq": "E-8485-BGX",
           "origen": "Finca Bellavista", "km": 40, "horas_espera": 1, "receptor": "Pedro", "receptor_dni": "48260076-G",
           "firma": _png(), "fotos": [_png()]}
    r = client.post("/api/albaranes", headers=hc, json=alb)
    assert r.status_code == 201, r.text
    a = r.json()
    assert a["importe"] == 0 and a["con_firma"] and a["num_fotos"] == 1 and a["conductor_id"] == e["cid"]
    assert client.post("/api/albaranes", headers=hc, json=alb).status_code == 200          # reenvío sin duplicar
    assert client.post("/api/albaranes", headers=hc, json={**alb, "id": U()}).status_code == 409   # porte ya hecho
    assert client.get(f"/api/albaranes/{aid}/firma", headers=hc).status_code == 200
    assert client.get(f"/api/albaranes/{aid}/fotos/1", headers=hc).status_code == 200
    pdf = client.get(f"/api/albaranes/{aid}/pdf", headers=hc)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    # importe pactado a mano
    b = client.post("/api/albaranes", headers=hc, json={**alb, "id": U(), "porte_id": None, "importe": 160, "fotos": [], "firma": None}).json()
    assert b["importe"] == 160 and b["importe_manual"]
    # imagen falsa
    assert client.post("/api/albaranes", headers=hc, json={**alb, "id": U(), "porte_id": None,
                                                         "fotos": ["data:image/png;base64," + base64.b64encode(b"hola").decode()]}).status_code == 422


def test_facturas_inalterables_y_rectificativa(client, escena):
    he, hc, e = escena["he"], escena["hc"], escena
    base = {"creado_en": AHORA(), "cliente_id": e["cli"]["id"], "tipo": "entrega", "maquina": "Plataforma"}
    a1 = client.post("/api/albaranes", headers=hc, json={**base, "id": U(), "importe": 160}).json()
    a2 = client.post("/api/albaranes", headers=hc, json={**base, "id": U(), "km": 10, "importe": 102}).json()
    lineas = [{"albaran_id": a1["id"], "importe": 160}, {"albaran_id": a2["id"], "importe": 102}]
    assert client.post("/api/facturas", headers=hc, json={"cliente_id": e["cli"]["id"], "lineas": lineas}).status_code == 403
    f = client.post("/api/facturas", headers=he, json={"cliente_id": e["cli"]["id"], "lineas": lineas})
    assert f.status_code == 201, f.text
    f = f.json()
    assert f["base"] == 262 and f["iva"] == 55.02 and f["total"] == 317.02 and f["cliente"]["cif"] == "B02123456"
    assert client.post("/api/facturas", headers=he, json={"cliente_id": e["cli"]["id"], "lineas": lineas[:1]}).status_code == 409
    from app.db import engine
    with engine().connect() as c:
        with pytest.raises(Exception, match="no se pueden modificar"):
            c.execute(text("UPDATE facturas SET total = 1 WHERE id = :i"), {"i": f["id"]})
        c.rollback()
        with pytest.raises(Exception, match="no se pueden borrar"):
            c.execute(text("DELETE FROM facturas WHERE id = :i"), {"i": f["id"]})
        c.rollback()
    assert client.post(f"/api/facturas/{f['id']}/cobro", headers=he, json={}).json()["estado"] == "cobrada"
    assert client.delete(f"/api/facturas/{f['id']}/cobro", headers=he).json()["estado"] == "emitida"
    assert client.delete(f"/api/albaranes/{a1['id']}", headers=he).status_code == 409       # facturado
    r = client.post(f"/api/facturas/{f['id']}/rectificar", headers=he, json={"motivo": "Precio mal aplicado"}).json()
    assert r["codigo"].startswith("R") and r["total"] == -317.02 and r["rectificativa"]
    assert client.get(f"/api/facturas/{f['id']}", headers=he).json()["estado"] == "rectificada"
    libres = client.get(f"/api/albaranes?cliente_id={e['cli']['id']}&sin_facturar=true", headers=he).json()
    assert {x["id"] for x in libres} >= {a1["id"], a2["id"]}
    for fid in (f["id"], r["id"]):
        p = client.get(f"/api/facturas/{fid}/pdf", headers=he)
        assert p.status_code == 200 and p.content.startswith(b"%PDF")


def test_factura_exige_nif_y_cif(client, crear_usuario, login):
    crear_usuario("solo_enc", ["encargado"])
    h = login("solo_enc")
    cli = client.post("/api/clientes?forzar=true", headers=h, json={"nombre": "Sin CIF"}).json()
    client.put("/api/empresa", headers=h, json={"nombre_comercial": "Grúas Aro", "nif": "12345678Z"})
    a = client.post("/api/albaranes", headers=h, json={"id": U(), "creado_en": AHORA(), "cliente_id": cli["id"], "importe": 50}).json()
    r = client.post("/api/facturas", headers=h, json={"cliente_id": cli["id"], "lineas": [{"albaran_id": a["id"], "importe": 50}]})
    assert r.status_code == 422 and "CIF" in r.json()["detail"]


def test_gastos_resumen_y_csv(client, escena):
    he, hc, e = escena["he"], escena["hc"], escena
    mes = date.today().strftime("%Y-%m")
    g = {"id": U(), "fecha": HOY, "categoria": "Taller y reparaciones", "total": 484, "iva_pct": 21,
         "vehiculo_id": e["v"]["id"], "proveedor": "Talleres El Cruce", "foto": _png()}
    assert client.post("/api/gastos", headers=he, json=g).status_code == 201
    assert client.post("/api/gastos", headers=he, json={**g, "categoria": "Inventada", "id": U()}).status_code == 422
    assert client.get(f"/api/gastos/{g['id']}/foto", headers=he).status_code == 200
    jid = U()
    client.post("/api/jornadas", headers=hc, json={"id": jid, "vehiculo_id": e["v"]["id"], "inicio": AHORA(hours=-3), "km_inicio": 100})
    client.post(f"/api/jornadas/{jid}/cerrar", headers=hc, json={"fin": AHORA(), "km_fin": 250, "gasoil": 120})
    gs = client.get(f"/api/gastos?mes={mes}", headers=he).json()
    assert any(x["origen"] == "jornada" and x["total"] == 120 for x in gs)
    propios = client.get(f"/api/gastos?mes={mes}", headers=hc).json()        # el conductor solo ve los suyos
    assert all(g["conductor_id"] == escena["cid"] for g in propios) and len(propios) < len(gs)
    csv = client.get(f"/api/gastos/exportar/csv?mes={mes}", headers=he)
    assert "Talleres El Cruce" in csv.text and "484,00" in csv.text
    r = client.get("/api/resumen", headers=he).json()
    assert r["gastos_mes"] >= 604 and any(p["conductor_id"] == e["cid"] for p in r["por_conductor"])
    assert client.get("/api/resumen", headers=hc).status_code == 403


def test_empresa_y_logo(client, escena):
    he = escena["he"]
    assert client.put("/api/empresa/logo", headers=he, json={"imagen": _png()}).json()["tiene_logo"]
    assert client.get("/api/empresa/logo").headers["content-type"].startswith("image/png")
    assert client.get("/api/cartrack/vehiculos", headers=he).json() == {"configurado": False, "vehiculos": []}


def test_cartrack_todos_e_importar(client, escena, monkeypatch):
    from app.routers import cartrack as ct
    he, v = escena["he"], escena["v"]
    s = uuid.uuid4().hex[:4].upper()
    nueva = f"9{s[:3]}XYZ"
    def falso(ruta, timeout=5):
        if ruta == "/api/km-hoy":
            return {v["matricula"]: 57.3}
        if ruta.startswith("/api/resumen-dia"):
            return [{"matricula": v["matricula"], "km": 42.5, "segundos_marcha": 3600, "viajes": 2}]
        if ruta == "/api/catalogo":
            return [{"matricula": v["matricula"], "marca": "Iveco", "modelo": "Stralis", "anio": 2009, "color": "White", "bastidor": "X1"},
                    {"matricula": nueva, "marca": "Isuzu", "modelo": "N Series", "anio": 2019, "color": "White", "bastidor": "JAL1", "cartrack_id": "455"}]
        if ruta == "/api/vehiculos":
            return [{"matricula": v["matricula"], "lat": 39.0, "lon": -1.8, "velocidad": 70, "contacto": 1, "odometro_km": 1000},
                    {"matricula": nueva, "lat": 38.9, "lon": -1.9, "velocidad": 0, "contacto": 0, "odometro_km": 5}]
        return None
    monkeypatch.setattr(ct, "_consultar", falso)
    r = client.get("/api/cartrack/vehiculos", headers=he).json()
    por = {x["matricula"]: x for x in r["vehiculos"]}
    assert por[v["matricula"]]["vehiculo_id"] == v["id"] and por[v["matricula"]]["km_hoy"] == 57.3
    assert por[nueva]["vehiculo_id"] is None and por[nueva]["contacto"] is False
    r = client.post("/api/cartrack/importar", headers=he).json()
    creados = r["creados"]
    assert [c["matricula"] for c in creados] == [nueva] and creados[0]["nombre"] == nueva
    assert [a["matricula"] for a in r["actualizados"]] == [v["matricula"]]
    flota = {x["matricula"]: x for x in client.get("/api/vehiculos", headers=he).json()}
    assert flota[nueva]["marca"] == "Isuzu" and flota[nueva]["anio"] == 2019 and flota[nueva]["color"] == "Blanco"
    assert flota[v["matricula"]]["modelo"] == "Stralis"
    assert client.post("/api/cartrack/importar", headers=he).json() == {"creados": [], "actualizados": []}
    assert client.get("/api/mapa/config", headers=he).json() == {"proveedor": "pnoa"}
    assert client.post("/api/cartrack/importar", headers=escena["hc"]).status_code == 403


def test_rutas(client, escena, monkeypatch):
    from app.routers import cartrack as ct
    from app.config import get_settings
    he, hc, v = escena["he"], escena["hc"], escena["v"]
    pedido = {}
    def falso(ruta, timeout=5):
        pedido["ruta"] = ruta
        return {"matricula": v["matricula"], "resumen": {"km": 12.3}, "puntos": [[1, 39.0, -1.8, 50]],
                "paradas": [{"desde": 0, "hasta": 4_000_000_000, "segundos": 600, "lat": 39.0, "lon": -1.8}]}
    monkeypatch.setattr(ct, "_consultar", falso)
    import dataclasses
    monkeypatch.setattr(ct, "get_settings", lambda: dataclasses.replace(get_settings(), cartrack_url="http://cartrack"))
    r = client.get(f"/api/cartrack/ruta?vehiculo_id={v['id']}&fecha=2026-11-30", headers=he)
    assert r.status_code == 200 and r.json()["resumen"]["km"] == 12.3 and "/api/ruta?matricula=" in pedido["ruta"]
    assert client.get(f"/api/cartrack/ruta?vehiculo_id={v['id']}&fecha=2026-11-30", headers=hc).status_code == 403


def test_oficina_solo_factura(client, escena, crear_usuario, login):
    nombre = "ofi" + uuid.uuid4().hex[:6]
    crear_usuario(nombre, ["oficina"])
    ho = login(nombre)
    hoy = date.today().isoformat()
    # lo suyo: albaranes, facturas, clientes y resumen
    for url in ("/api/albaranes", "/api/facturas", "/api/clientes", "/api/resumen"):
        assert client.get(url, headers=ho).status_code == 200, url
    # lo del encargado: agenda, gastos, camiones (Cartrack), jornadas, equipo en directo y ajustes
    assert client.post("/api/portes", headers=ho, json={}).status_code in (403, 422)
    assert client.get(f"/api/portes?desde={hoy}&hasta={hoy}", headers=ho).json() == []
    assert client.get(f"/api/gastos?mes={hoy[:7]}", headers=ho).json() == []
    assert client.get("/api/cartrack/vehiculos", headers=ho).status_code == 403
    assert client.get("/api/fichajes/equipo", headers=ho).status_code == 403
    assert client.put("/api/empresa", headers=ho, json={"nombre_comercial": "X"}).status_code == 403
    assert client.post("/api/vehiculos", headers=ho, json={"nombre": "X"}).status_code == 403


def test_pdf_control_cobros(client, escena):
    r = client.get(f"/api/facturas/resumen-pdf?mes={date.today():%Y-%m}", headers=escena["he"])
    assert r.status_code == 200 and r.content[:4] == b"%PDF"
    assert client.get("/api/facturas/resumen-pdf?mes=2026-13", headers=escena["he"]).status_code == 400
    assert client.get(f"/api/facturas/resumen-pdf?mes={date.today():%Y-%m}", headers=escena["hc"]).status_code == 403


def test_beneficios(client, escena):
    r = client.get(f"/api/resumen/beneficios?mes={date.today():%Y-%m}", headers=escena["he"])
    assert r.status_code == 200
    d = r.json()
    assert len(d["serie"]) == 12 and d["serie"][0]["mes"].endswith("-01") and d["actual"]["mes"] == f"{date.today():%Y-%m}"
    assert "margen" not in d["actual"]
    assert d["actual"]["beneficio"] == round(d["actual"]["ingresos"] - d["actual"]["gastos"], 2)
    assert client.get("/api/resumen/beneficios", headers=escena["hc"]).status_code == 403
    an = client.get(f"/api/resumen/beneficios?mes={date.today():%Y}", headers=escena["he"]).json()
    assert an["actual"]["mes"] == f"{date.today():%Y}" and an["actual"]["ingresos"] == round(sum(x["ingresos"] or 0 for x in an["serie"]), 2)
    assert client.get(f"/api/resumen?mes={date.today():%Y}", headers=escena["he"]).status_code == 200


def test_editar_albaran(client, escena, crear_usuario, login):
    he, hc, e = escena["he"], escena["hc"], escena
    a = client.post("/api/albaranes", headers=hc, json={"id": U(), "creado_en": AHORA(), "cliente_id": e["cli"]["id"],
                                                        "maquina": "JCB", "importe": 90, "fotos": [_png(), _png()]}).json()
    assert a["importe"] == 90 and a["num_fotos"] == 2 and not a["con_firma"]
    cambio = {"cliente_id": e["cli"]["id"], "tipo": "recogida", "maquina": "JCB 536-70", "km": 10, "receptor": "Pepe",
              "fotos_conservar": [2], "fotos_nuevas": [_png()], "firma": _png(), "fecha": "2020-01-01"}
    r = client.put(f"/api/albaranes/{a['id']}", headers=hc, json=cambio)
    assert r.status_code == 200, r.text
    r = r.json()
    assert r["maquina"] == "JCB 536-70" and r["tipo"] == "recogida" and r["importe"] == 90 and r["num_fotos"] == 2 and r["con_firma"]
    assert r["fecha"] == a["fecha"]                     # el conductor no cambia la fecha
    assert client.get(f"/api/albaranes/{a['id']}/fotos/2", headers=hc).status_code == 200
    assert client.put(f"/api/albaranes/{a['id']}", headers=hc, json={**cambio, "fotos_nuevas": [_png()] * 3}).status_code == 422
    r = client.put(f"/api/albaranes/{a['id']}", headers=he, json={**cambio, "importe": 150, "fotos_conservar": [1, 2], "fotos_nuevas": []}).json()
    assert r["importe"] == 150 and r["importe_manual"] and r["fecha"] == "2020-01-01"
    f = client.post("/api/facturas", headers=he, json={"cliente_id": e["cli"]["id"], "lineas": [{"albaran_id": a["id"], "importe": 150}]})
    assert f.status_code == 201, f.text
    assert client.put(f"/api/albaranes/{a['id']}", headers=he, json=cambio).status_code == 409
