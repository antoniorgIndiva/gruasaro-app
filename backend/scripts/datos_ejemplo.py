"""Datos de ejemplo para enseñar y probar la app, y su borrado completo.

    python -m scripts.datos_ejemplo cargar     # crea conductores, clientes, portes, jornadas, fichajes,
                                               # albaranes (con firma y fotos), gastos y facturas del último mes
    python -m scripts.datos_ejemplo borrar     # quita todo lo que creó «cargar» y deja la base como estaba

Todo lo creado se apunta en DATOS_DIR/datos-ejemplo.json, así el borrado solo toca datos de ejemplo
(lo que se haya metido a mano mientras tanto se queda). Los fichajes y las facturas son inalterables por
diseño: el borrado desactiva un momento esas protecciones solo para quitar las filas de ejemplo.
Los conductores de ejemplo entran con la contraseña «gruasaro-prueba».
"""
from __future__ import annotations

import io
import json
import math
import random
import shutil
import sys
import uuid
from datetime import date, datetime, time, timedelta
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import delete, func, select, text, update

from app.config import get_settings
from app.db import engine, get_db
from app.models import (Albaran, Cliente, Empresa, Factura, Fichaje, Gasto, Jornada, Porte, SerieFactura, Usuario,
                        Vehiculo)
from app.routers.albaranes import concepto
from app.security import hash_password

R = random.Random(2026)
S = get_settings()
TZ = S.zona
REGISTRO = Path(S.datos_dir) / "datos-ejemplo.json"
NOTA = "[EJEMPLO] Dato ficticio para pruebas: se borra con «datos_ejemplo borrar»."

CONDUCTORES = [  # usuario, nombre, matrícula del camión habitual (el 5212DGN es del encargado)
    ("daniel", "Daniel", "0387GSR"),
    ("juan", "Juan", "7635KTJ"),
    ("alvaro", "Álvaro", "6851JKB"),   # Renault, sin Cartrack
]
CAMION_ENCARGADO = "5212DGN"
# Clientes reales (si ya están dados de alta se reutilizan y no se borran al limpiar los datos de ejemplo)
CLIENTES = [  # nombre, cif, dirección, población, cp, contacto, teléfono, email, servicio, km, hora, días
    ("LOXAM ALQUILER DE MAQUINARIA, S.L.U", "B84736354", "C/AGUACATE, Nº56 4ªPLANTA", "Madrid", "28054", None,
     None, None, 0, 0, 0, 30),
    ("TRACTOR ALBA, S.L.", "B02479608", "POL. IND. ROMICA, C/2 PARCELA 31 NAVE 31", "Albacete", "02007", None, None,
     None, 0, 0, 0, 30),
    ("MALCOP, S.L.", "B03693645", "CTRA. VALENCIA, Nº332 KM-116", "San Juan de Alicante", "03550", None, None, None,
     0, 0, 0, 30),
    ("RECAMASA RUTI, SL", "B02149276", None, "Albacete", None, None, None, None, 0, 0, 0, 30),
    ("AGROTRAC, S.L.", "B02243459", None, "Albacete", None, None, None, None, 0, 0, 0, 30),
]
CIF_LOXAM = "B84736354"
CIF_AGRICOLAS = {"B02479608", "B02243459"}   # Tractor Alba y Agrotrac: tractores y aperos
LUGARES = {  # nombre: km aproximados desde la nave de Campollano
    "Loxam Campollano, Albacete": 2, "Pol. Ind. Romica, Albacete": 9, "Obra Hospital General, Albacete": 5,
    "Chinchilla de Montearagón": 16, "La Roda": 38, "Villarrobledo": 82, "Hellín": 60, "Almansa": 75,
    "Tarazona de la Mancha": 40, "Madrigueras": 32, "Casas-Ibáñez": 62, "La Gineta": 18, "Pozo Cañada": 22,
    "Tobarra": 52, "Munera": 62, "Balazote": 30, "Mahora": 30, "Caudete": 100, "Campa TractorAlba, Albacete": 4,
    "Finca Bellavista, Chinchilla": 20,
}
def chasis_de(maquina: str, matricula: str | None) -> str:
    """Nº de máquina ficticio pero fijo para las máquinas sin matrícula (la misma máquina, el mismo número)."""
    import hashlib
    marcas = {"JCB": "JCB", "Volvo": "VCE", "Haulotte": "HAU", "Manitou": "MAN", "Bomag": "BOM", "Kubota": "KUB", "Ausa": "AUS",
              "Krone": "KRO", "John Deere": "1JD", "Fendt": "FEN", "Caterpillar": "CAT", "Genie": "GEN", "New Holland": "NHH", "Claas": "CLA"}
    marca = next((v for k, v in marcas.items() if k.lower() in (maquina or "").lower()), "MAQ")
    n = int(hashlib.sha1(f"{maquina}{matricula}".encode()).hexdigest(), 16)
    return f"{marca}{n % 10**10:010d}"


MAQUINAS = [
    ("Miniexcavadora Kubota KX019", None), ("Retroexcavadora JCB 3CX", "E4521BFK"),
    ("Plataforma de tijera Haulotte Compact 12", None), ("Plataforma articulada Genie Z-45", None),
    ("Carretilla telescópica Manitou MT 1440", "E7712BDS"), ("Dumper Ausa D600", None),
    ("Rodillo Bomag BW 120", None), ("Excavadora Volvo EC140", "E3390BHR"),
    ("Manipuladora JCB 535-95", "E6021BCN"),
]
TRACTORES = [("Tractor John Deere 6155R", "E2290BGT"), ("Tractor Fendt 724 Vario", "E8841BFM"),
             ("Tractor New Holland T7.270", "E1157BJW"), ("Empacadora Krone BiG Pack", None)]
RECEPTORES = ["Pedro Martínez", "José Antonio López", "Rubén Sánchez", "Carmen Ruiz", "Miguel Ángel Gil",
              "Antonio Navarro", "Lucía Fernández", "Francisco Moreno", "Sergio Jiménez", "Raúl Ortega"]


def dni() -> str:
    n = R.randint(10_000_000, 79_999_999)
    return f"{n}{'TRWAGMYFPDXBNJZSQVHLCKE'[n % 23]}"


def dataurl(img: Image.Image, fmt: str) -> str:
    import base64
    b = io.BytesIO(); img.save(b, fmt, quality=72) if fmt == "JPEG" else img.save(b, fmt)
    return f"data:image/{fmt.lower()};base64," + base64.b64encode(b.getvalue()).decode()


def firma_png(nombre: str) -> str:
    """Firma manuscrita simulada: trazo cursivo con bucles (como «lll» enlazadas) y una rúbrica debajo."""
    im = Image.new("RGBA", (440, 170), (255, 255, 255, 0)); d = ImageDraw.Draw(im)
    tinta = (22, 32, 96, 255)
    pts, x0 = [], 40.0
    bucles = R.randint(5, 8)
    alturas = [R.uniform(.85, 1.15) * (34 if k == 0 or R.random() < .3 else 18) for k in range(bucles)]
    for i in range(bucles * 40):
        t = i / 40 * 2 * math.pi
        r = alturas[i // 40]
        x = x0 + i * (300 / (bucles * 40)) - 12 * math.sin(t)
        y = 92 - r * (1 - math.cos(t)) / 2
        pts.append((x + (92 - y) * .35, y))   # inclinada, como la letra a mano
    d.line(pts, fill=tinta, width=3, joint="curve")
    x1 = pts[-1][0]
    cola = [(x1 + k * 2.2, 92 + 10 * math.sin(k / 6)) for k in range(30)]
    d.line(cola, fill=tinta, width=3, joint="curve")
    rub = [(60 + k * 3.4, 128 - 14 * math.sin(k / 9) - k * .25) for k in range(95)]
    d.line(rub, fill=tinta, width=2, joint="curve")
    return dataurl(im, "PNG")


def foto_jpg(maquina: str, cuando: datetime, lugar: str) -> str:
    """Foto simulada de la máquina cargada: cielo, campo, góndola y máquina, con fecha y lugar."""
    w, h = 960, 720
    im = Image.new("RGB", (w, h)); d = ImageDraw.Draw(im)
    for yy in range(h // 2):
        t = yy / (h / 2); d.line([(0, yy), (w, yy)], fill=(int(120 + 80 * t), int(170 + 50 * t), int(225 + 20 * t)))
    for yy in range(h // 2, h):
        t = (yy - h / 2) / (h / 2); d.line([(0, yy), (w, yy)], fill=(int(170 - 40 * t), int(150 - 40 * t), int(105 - 30 * t)))
    d.rectangle([60, 470, 900, 520], fill=(55, 58, 62)); d.rectangle([60, 520, 900, 540], fill=(30, 30, 32))
    for cx in (140, 230, 700, 790, 860):
        d.ellipse([cx - 32, 520, cx + 32, 584], fill=(25, 25, 25)); d.ellipse([cx - 12, 540, cx + 12, 564], fill=(120, 120, 120))
    col = R.choice([(242, 183, 5), (230, 120, 20), (240, 200, 30), (60, 140, 60)])
    d.rounded_rectangle([300, 330, 620, 470], 14, fill=col)
    d.rectangle([330, 250, 470, 340], fill=col); d.rectangle([345, 265, 455, 325], fill=(150, 190, 215))
    d.line([(560, 340), (720, 240), (800, 330)], fill=col, width=26)
    d.polygon([(780, 320), (850, 330), (830, 395), (770, 380)], fill=(80, 80, 80))
    d.rectangle([290, 460, 640, 478], fill=(40, 40, 40))
    try:
        f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 26)
    except OSError:
        f = ImageFont.load_default()
    texto = f"{cuando:%d/%m/%Y %H:%M}  {lugar}"
    d.rectangle([0, h - 56, w, h], fill=(0, 0, 0)); d.text((18, h - 44), texto, fill=(255, 220, 0), font=f)
    d.text((18, 18), maquina, fill=(255, 255, 255), font=f)
    return dataurl(im, "JPEG")


def dias_laborables(desde: date, hasta: date) -> list[date]:
    out, d = [], desde
    while d <= hasta:
        if d.weekday() < 5:
            out.append(d)
        d += timedelta(days=1)
    return out


def ts(dia: date, hh: int, mm: int) -> datetime:
    return datetime.combine(dia, time(hh, mm), TZ)


def guardar_archivo(carpeta: str, nombre: str, durl: str) -> str:
    from app import archivos
    return archivos.guardar(carpeta, nombre, durl)


def cargar():
    if REGISTRO.exists():
        sys.exit("Ya hay datos de ejemplo cargados. Bórralos antes con «borrar».")
    engine(); db = next(get_db())
    reg: dict = {k: [] for k in ("usuarios", "clientes", "portes", "albaranes", "jornadas", "fichajes", "facturas", "gastos", "carpetas")}
    encargado = db.scalars(select(Usuario).where(Usuario.roles.any("encargado"))).first()
    if not encargado:
        sys.exit("Crea antes el usuario encargado (scripts.crear_encargado).")
    vehiculos = {v.matricula: v for v in db.scalars(select(Vehiculo)).all() if v.matricula}
    faltan = [m for m in [c[2] for c in CONDUCTORES if c[2]] + [CAMION_ENCARGADO] if m not in vehiculos]
    if faltan:
        sys.exit(f"Faltan en la flota los camiones {', '.join(faltan)} (usa «Traer de Cartrack»).")

    # Empresa: datos reales de contacto si faltan; el NIF es ficticio y se quita al borrar
    e = db.get(Empresa, 1)
    reg["empresa_antes"] = {k: getattr(e, k) for k in ("titular", "nif", "direccion", "apartado", "telefono", "email")}
    e.titular = e.titular or "GRÚAS ARO 2027, SL"
    e.direccion = e.direccion or "P.E. Campollano, C/C nº 61, nave 5, 02007 Albacete"
    e.telefono = e.telefono or "677 291 587 · 690 130 789"
    e.email = e.email or "gruasaro@gmail.com"
    if not e.nif:
        e.nif = "00000000T"; reg["nif_ficticio"] = True
    anio = datetime.now(TZ).year
    s = db.scalars(select(SerieFactura).where(SerieFactura.anio == anio)).first()
    reg["serie_antes"] = {"anio": anio, "ultimo": s.ultimo if s else None}

    # Conductores
    conductores = []
    for usuario, nombre, mat in CONDUCTORES:
        mat = mat if mat in vehiculos else None     # camión aún no dado de alta: conductor sin camión
        if db.scalars(select(Usuario).where(Usuario.usuario == usuario)).first():
            sys.exit(f"Ya existe el usuario «{usuario}»: no se cargan datos de ejemplo para no mezclarlos.")
        u = Usuario(usuario=usuario, nombre=nombre, roles=["conductor"], password_hash=hash_password("gruasaro-prueba"),
                    debe_cambiar_password=False, vehiculo_id=vehiculos[mat].id if mat else None, telefono=f"600 00{R.randint(1000, 9999)}",
                    carnet=date(2029, R.randint(1, 12), 15), cap=date(2027, R.randint(1, 12), 10),
                    tarjeta_tacografo=date(2027, R.randint(1, 6), 1))
        db.add(u); db.flush(); reg["usuarios"].append(str(u.id))
        if mat:
            conductores.append((u, vehiculos[mat]))
    # El encargado también conduce: el 5212DGN es su camión habitual
    if "conductor" not in (encargado.roles or []):
        encargado.roles = [*encargado.roles, "conductor"]
    if not encargado.vehiculo_id:
        encargado.vehiculo_id = vehiculos[CAMION_ENCARGADO].id
    conductores.append((encargado, vehiculos[CAMION_ENCARGADO]))

    clientes = []
    for (n, cif, dirc, pob, cp, con, tel, mail, ts_, tk, th, dp) in CLIENTES:
        existente = db.scalar(select(Cliente).where(Cliente.cif == cif))
        if existente:   # cliente real ya dado de alta: se usa tal cual
            clientes.append(existente); continue
        c = Cliente(nombre=n, cif=cif, direccion=dirc, poblacion=pob, cp=cp, contacto=con, telefono=tel, email=mail,
                    tarifa_servicio=ts_, tarifa_km=tk, tarifa_hora=th, dias_pago=dp, notas=NOTA)
        db.add(c); db.flush(); reg["clientes"].append(str(c.id)); clientes.append(c)
    pesos = [5, 3, 2, 2, 1]

    hoy = datetime.now(TZ).date()
    ahora = datetime.now(TZ)
    inicio = hoy - timedelta(days=30)
    dias = dias_laborables(inicio, hoy)
    futuros = [d for d in dias_laborables(hoy + timedelta(days=1), hoy + timedelta(days=9))][:5]

    # Km: hacia atrás desde el cuentakilómetros actual (Cartrack) para que cuadren
    odometro = {"0387GSR": 1_436_106, "5212DGN": 1_030_378, "7635KTJ": 377_939, "6851JKB": 612_450}   # 6851JKB sin Cartrack: cifra de ejemplo
    plan: list[tuple] = []   # (dia, conductor, vehiculo, [servicios])
    for d in dias:
        for u, v in conductores:
            if R.random() < .08 and d != hoy:
                continue   # algún día libre
            n = R.choice([1, 2, 2, 2, 3])
            servicios = []
            for i in range(n):
                c = R.choices(clientes, pesos)[0]
                if c.cif in CIF_AGRICOLAS:
                    maq, maqm = R.choice(TRACTORES)
                    o, de = R.choice([("Campa TractorAlba, Albacete", "Finca Bellavista, Chinchilla"),
                                      ("Campa TractorAlba, Albacete", "Tarazona de la Mancha"),
                                      ("Munera", "Campa TractorAlba, Albacete"), ("Madrigueras", "Campa TractorAlba, Albacete")])
                else:
                    maq, maqm = R.choice(MAQUINAS)
                    lejos = R.choice([k for k in LUGARES if "Campollano" not in k and "TractorAlba" not in k and "Bellavista" not in k])
                    o, de = ("Loxam Campollano, Albacete", lejos) if R.random() < .55 else (lejos, "Loxam Campollano, Albacete")
                km = max(LUGARES[o], LUGARES[de]) + R.randint(0, 6)
                servicios.append((c, maq, maqm, o, de, km))
            plan.append((d, u, v, servicios))

    total_km = {m: 0 for m in odometro}
    for d, u, v, sv in plan:
        total_km[v.matricula] += sum(x[5] * 2 for x in sv) + 6
    km_actual = {m: odometro[m] - total_km[m] for m in odometro}

    def deca(d: date) -> str:
        return f"SIM-{d:%Y%m%d}-{uuid.uuid4().hex[:6].upper()}"

    def fichar(u: Usuario, tipo: str, cuando: datetime):
        f = Fichaje(id=uuid.uuid4(), usuario_id=u.id, tipo=tipo, fecha=cuando.date(), ts=cuando, origen="app", creado_por=u.id)
        db.add(f); reg["fichajes"].append(str(f.id))

    albaranes_creados: list[Albaran] = []
    for d, u, v, servicios in plan:
        es_hoy = d == hoy
        h0 = R.randint(6, 7); m0 = R.choice([0, 10, 15, 20, 30, 40, 45])
        ini = ts(d, h0, m0)
        fichar(u, "entrada", ini - timedelta(minutes=R.randint(2, 8)))
        j = Jornada(id=uuid.uuid4(), usuario_id=u.id, vehiculo_id=v.id, fecha=d, inicio=ini, km_inicio=km_actual[v.matricula],
                    peajes=R.choice([0, 0, 0, 0, 4.35, 8.70]), gasoil=0, observaciones=None)
        db.add(j); db.flush(); reg["jornadas"].append(str(j.id))
        reloj = ini + timedelta(minutes=R.randint(20, 50))
        km_dia = 0
        for idx, (c, maq, maqm, o, de, km) in enumerate(servicios):
            hora = f"{reloj:%H:%M}"
            estado = "hecho"
            if es_hoy:
                fin_estimado = reloj + timedelta(minutes=km * 2 + 40)
                estado = "hecho" if fin_estimado < ahora else ("encurso" if reloj < ahora else "pendiente")
            p = Porte(fecha=d, hora=hora, conductor_id=u.id, vehiculo_id=v.id, cliente_id=c.id,
                      tipo="recogida" if de.startswith("Loxam") or de.startswith("Campa") else "entrega",
                      maquina=maq, maq=maqm or chasis_de(maq, maqm), origen=o, destino=de, creado_por=encargado.id, estado=estado,
                      inicio=reloj if estado in ("hecho", "encurso") else None,
                      deca_numero=deca(d), deca_emitido_en=reloj - timedelta(minutes=15), deca_simulado=True,
                      notas=R.choice([None, None, None, "Llamar al llegar", "Acceso por la puerta 2", "Llevar cadenas extra"]))
            if es_hoy and estado == "pendiente" and R.random() < .5:
                p.deca_numero = p.deca_emitido_en = None; p.deca_simulado = False
            db.add(p); db.flush(); reg["portes"].append(str(p.id))
            if estado == "hecho":
                reloj += timedelta(minutes=km * 2 + R.randint(30, 70))
                espera = R.choice([0, 0, 0, 0, .5, 1])
                precio = R.choice([120, 140, 160, 160, 180, 210, 250]) + round(km * 0.8)
                aid = uuid.uuid4()
                a = Albaran(id=aid, fecha=d, hora=f"{reloj:%H:%M}", conductor_id=u.id, vehiculo_id=v.id, jornada_id=j.id,
                            porte_id=p.id, cliente_id=c.id, tipo=p.tipo, maquina=maq, maq=p.maq, origen=o, destino=de,
                            km=km, horas_espera=espera, importe=precio,
                            importe_manual=True, receptor=R.choice(RECEPTORES), receptor_dni=dni(),
                            observaciones=R.choice([None, None, None, "Máquina con golpe previo en el cazo (foto)",
                                                    "Entregada con el depósito lleno", "Esperamos a que llegara el encargado de obra"]),
                            creado_en=reloj, fotos=[])
                carpeta = f"albaranes/{d:%Y/%m}/{aid}"
                if R.random() < .9:
                    a.firma = guardar_archivo(carpeta, "firma", firma_png(a.receptor))
                if (hoy - d).days <= 10 or R.random() < .25:
                    a.fotos = [guardar_archivo(carpeta, "foto-1", foto_jpg(maq, reloj, de))]
                reg["carpetas"].append(carpeta)
                db.add(a); db.flush(); reg["albaranes"].append(str(aid)); albaranes_creados.append(a)
                p.estado, p.albaran_id = "hecho", aid
                km_dia += km * 2
                reloj += timedelta(minutes=R.randint(20, 60))
        # Pausa de comida y fin de jornada (hoy: uno ya ha vuelto de comer, otro está en la pausa y otro aún no ha parado)
        if not es_hoy:
            pausa = ts(d, 14, R.randint(0, 20))
            fichar(u, "pausa", pausa); fichar(u, "reanudar", pausa + timedelta(minutes=R.randint(35, 55)))
        elif u.usuario == "daniel" and ahora - timedelta(minutes=100) > ini:
            fichar(u, "pausa", ahora - timedelta(minutes=95)); fichar(u, "reanudar", ahora - timedelta(minutes=55))
        elif u.id == encargado.id and ahora - timedelta(minutes=20) > ini:
            fichar(u, "pausa", ahora - timedelta(minutes=18))
        km_dia += 6
        km_actual[v.matricula] += km_dia
        if not es_hoy:
            fin = max(reloj, ts(d, 16, 0)) + timedelta(minutes=R.randint(10, 80))
            j.fin, j.km_fin = fin, km_actual[v.matricula]
            fichar(u, "salida", fin + timedelta(minutes=R.randint(3, 10)))

    # Portes de los próximos días (planificados)
    for d in futuros:
        for u, v in conductores:
            for hora in R.sample(["07:30", "08:00", "09:30", "11:00", "12:30", "16:00"], R.choice([1, 2, 2, 3])):
                c = R.choices(clientes, pesos)[0]
                maq, maqm = R.choice(TRACTORES if c.cif in CIF_AGRICOLAS else MAQUINAS)
                de = R.choice(list(LUGARES))
                p = Porte(fecha=d, hora=hora, conductor_id=u.id, vehiculo_id=v.id, cliente_id=c.id, tipo="entrega",
                          maquina=maq, maq=maqm or chasis_de(maq, maqm), origen="Loxam Campollano, Albacete" if c.cif == CIF_LOXAM else "Campa TractorAlba, Albacete",
                          destino=de, creado_por=encargado.id, estado="pendiente")
                if d <= hoy + timedelta(days=2) and R.random() < .6:
                    p.deca_numero, p.deca_emitido_en, p.deca_simulado = deca(d), ahora, True
                db.add(p); db.flush(); reg["portes"].append(str(p.id))
    db.commit()

    # Facturas del mes pasado (con fecha de fin de mes), por cliente; algunas ya cobradas
    fin_mes = hoy.replace(day=1) - timedelta(days=1)
    emisor = {"nombre": e.nombre_comercial, "titular": e.titular, "nif": e.nif, "direccion": e.direccion,
              "apartado": e.apartado, "telefono": e.telefono, "email": e.email}
    for c in clientes:
        albs = sorted([a for a in albaranes_creados if a.cliente_id == c.id and a.fecha <= fin_mes], key=lambda a: a.numero)
        if not albs:
            continue
        lineas = [{"albaran_id": str(a.id), "albaran_numero": a.numero, "descripcion": concepto(a), "km": float(a.km or 0), "chasis": a.maq or a.ctr or "",
                   "importe": round(float(a.importe), 2)} for a in albs]
        base = round(sum(l["importe"] for l in lineas), 2)
        iva = round(base * float(e.iva_pct) / 100, 2); ret = round(base * float(e.retencion_pct) / 100, 2)
        s = db.scalars(select(SerieFactura).where(SerieFactura.anio == fin_mes.year).with_for_update()).first()
        if not s:
            s = SerieFactura(anio=fin_mes.year, ultimo=0); db.add(s); db.flush()
        s.ultimo += 1
        cobrada = c.dias_pago <= 30 and R.random() < .7
        f = Factura(anio=fin_mes.year, numero=s.ultimo, codigo=f"{fin_mes.year}-{s.ultimo:04d}", fecha=fin_mes, cliente_id=c.id,
                    cliente={k: getattr(c, k) for k in ("nombre", "cif", "direccion", "poblacion", "cp", "telefono", "email")},
                    emisor=emisor, lineas=lineas, base=base, iva_pct=float(e.iva_pct), iva=iva, ret_pct=float(e.retencion_pct),
                    ret=ret, total=round(base + iva - ret, 2), vencimiento=fin_mes + timedelta(days=c.dias_pago),
                    estado="cobrada" if cobrada else "emitida", fecha_cobro=hoy - timedelta(days=R.randint(0, 2)) if cobrada else None,
                    creado_por=encargado.id)
        db.add(f); db.flush(); reg["facturas"].append(str(f.id))
        db.execute(update(Albaran).where(Albaran.id.in_([a.id for a in albs])).values(factura_id=f.id))
    db.commit()

    # Gastos
    gastos = []
    for d in dias:
        for u, v in conductores:
            if d.weekday() in (0, 3) and R.random() < .85:
                litros = R.randint(180, 330)
                gastos.append((d, "Gasoil", round(litros * R.uniform(1.38, 1.47), 2), v, u,
                               R.choice(["Repsol Campollano", "Cepsa A-31 La Gineta", "Petroprix Albacete"]), "Tarjeta", f"{litros} l"))
            if R.random() < .07:
                gastos.append((d, "AdBlue", round(R.uniform(28, 55), 2), v, u, "Repsol Campollano", "Tarjeta", None))
    extra = [("Taller y reparaciones", 684.20, "0387GSR", "Talleres Campollano (ejemplo)", "Transferencia", "Cambio de embrague y revisión de frenos"),
             ("Neumáticos", 846.00, "5212DGN", "Neumáticos La Mancha (ejemplo)", "Transferencia", "2 ruedas de tracción"),
             ("Seguro", 1180.50, "7635KTJ", "Aseguradora (ejemplo)", "Domiciliación", "Recibo trimestral"),
             ("ITV", 84.90, "7635KTJ", "ITV Albacete", "Tarjeta", None),
             ("Tacógrafo", 125.00, "0387GSR", "Taller de tacógrafos (ejemplo)", "Tarjeta", "Revisión bienal"),
             ("Lavado", 24.00, "5212DGN", "Lavadero de camiones Romica", "Efectivo", None),
             ("Lavado", 24.00, "0387GSR", "Lavadero de camiones Romica", "Efectivo", None),
             ("Recambios", 213.45, "5212DGN", "Recambios industriales (ejemplo)", "Tarjeta", "Latiguillos y grasa"),
             ("Dietas", 38.50, "0387GSR", "Restaurante (ejemplo)", "Efectivo", "Comida en ruta Caudete")]
    for (cat, total, mat, prov, pago, nota) in extra:
        v = vehiculos[mat]; u = next(x for x, vv in conductores if vv.id == v.id)
        gastos.append((R.choice(dias[:-1]), cat, total, v, u, prov, pago, nota))
    for (d, cat, total, v, u, prov, pago, nota) in gastos:
        g = Gasto(id=uuid.uuid4(), fecha=d, categoria=cat, total=total, iva_pct=21 if cat not in ("Seguro", "Dietas") else (0 if cat == "Seguro" else 10),
                  vehiculo_id=v.id, conductor_id=u.id, proveedor=prov, num_factura=f"T{R.randint(10000, 99999)}", pago=pago,
                  notas=(nota + ". " if nota else "") + "[EJEMPLO]", creado_por=encargado.id)
        db.add(g); reg["gastos"].append(str(g.id))
    db.commit()

    REGISTRO.write_text(json.dumps(reg, default=str, ensure_ascii=False, indent=1))
    print(f"Cargado: {len(reg['usuarios'])} conductores, {len(reg['clientes'])} clientes, {len(reg['portes'])} portes, "
          f"{len(reg['albaranes'])} albaranes, {len(reg['jornadas'])} jornadas, {len(reg['fichajes'])} fichajes, "
          f"{len(reg['facturas'])} facturas, {len(reg['gastos'])} gastos.")


def borrar():
    if not REGISTRO.exists():
        sys.exit("No hay datos de ejemplo cargados.")
    reg = json.loads(REGISTRO.read_text())
    engine(); db = next(get_db())
    ids = lambda k: [uuid.UUID(x) for x in reg.get(k, [])]
    db.execute(text("ALTER TABLE fichajes DISABLE TRIGGER USER"))
    db.execute(text("ALTER TABLE facturas DISABLE TRIGGER USER"))
    try:
        usuarios = ids("usuarios")
        # Lo que hayan creado a mano los conductores de ejemplo mientras se probaba la app también es de ejemplo
        albs_extra = select(Albaran.id).where(Albaran.conductor_id.in_(usuarios))
        db.execute(update(Porte).where((Porte.id.in_(ids("portes"))) | (Porte.albaran_id.in_(albs_extra))).values(albaran_id=None))
        db.execute(delete(Albaran).where(Albaran.id.in_(ids("albaranes")) | Albaran.conductor_id.in_(usuarios)))
        db.execute(update(Factura).where(Factura.id.in_(ids("facturas"))).values(rectifica_id=None))
        db.execute(delete(Factura).where(Factura.id.in_(ids("facturas"))))
        db.execute(delete(Porte).where(Porte.id.in_(ids("portes")) | Porte.conductor_id.in_(usuarios)))
        db.execute(update(Fichaje).where(Fichaje.id.in_(ids("fichajes")) | Fichaje.usuario_id.in_(usuarios)).values(anula_id=None))
        db.execute(delete(Fichaje).where(Fichaje.id.in_(ids("fichajes")) | Fichaje.usuario_id.in_(usuarios)))
        db.execute(delete(Jornada).where(Jornada.id.in_(ids("jornadas")) | Jornada.usuario_id.in_(usuarios)))
        db.execute(delete(Gasto).where(Gasto.id.in_(ids("gastos")) | Gasto.conductor_id.in_(usuarios) | Gasto.creado_por.in_(usuarios)))
        db.execute(delete(Usuario).where(Usuario.id.in_(usuarios)))
        db.execute(delete(Cliente).where(Cliente.id.in_(ids("clientes"))))
        if reg.get("nif_ficticio"):
            db.execute(update(Empresa).where(Empresa.id == 1).values(nif=reg["empresa_antes"].get("nif")))
        sa = reg.get("serie_antes") or {}
        if sa.get("anio"):
            quedan = db.scalar(select(func.max(Factura.numero)).where(Factura.anio == sa["anio"], Factura.rectificativa.is_(False)))
            if sa.get("ultimo") is None and not quedan:
                db.execute(delete(SerieFactura).where(SerieFactura.anio == sa["anio"]))
            else:
                db.execute(update(SerieFactura).where(SerieFactura.anio == sa["anio"]).values(ultimo=max(quedan or 0, sa.get("ultimo") or 0)))
        maxn = db.scalar(select(func.max(Albaran.numero)))
        db.execute(text("SELECT setval('albaran_numero_seq', :n, :llamado)"), {"n": maxn or 1, "llamado": bool(maxn)})
    except Exception:
        db.rollback()
        raise
    finally:
        db.execute(text("ALTER TABLE fichajes ENABLE TRIGGER USER"))
        db.execute(text("ALTER TABLE facturas ENABLE TRIGGER USER"))
    db.commit()
    base = Path(S.datos_dir)
    for c in reg.get("carpetas", []):
        shutil.rmtree(base / c, ignore_errors=True)
    REGISTRO.unlink()
    print("Datos de ejemplo borrados.")


if __name__ == "__main__":
    orden = sys.argv[1] if len(sys.argv) > 1 else ""
    {"cargar": cargar, "borrar": borrar}.get(orden, lambda: sys.exit(__doc__))()
