"""PDF de albarán y factura con el mismo formato que el talonario en papel de Grúas Aro."""
from __future__ import annotations

import io
from datetime import date

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen.canvas import Canvas

AZUL = colors.HexColor("#2638B0")
TINTA = colors.HexColor("#141414")
GRIS = colors.HexColor("#787878")
LINEA = colors.HexColor("#C3C8DE")
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
         "noviembre", "diciembre"]
W, H = A4
X0, X1, X2, X3 = 15 * mm, 145 * mm, 165 * mm, 195 * mm


def euros(x: float) -> str:
    s = f"{float(x):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"{s} €"


class _Doc:
    def __init__(self):
        self.hoja = 1
        self.buf = io.BytesIO()
        self.c = Canvas(self.buf, pagesize=A4)

    def y(self, mm_desde_arriba: float) -> float:
        return H - mm_desde_arriba * mm

    def texto(self, x, ymm, t, fuente="Helvetica", tam=9.5, color=TINTA, alinear="izq"):
        c = self.c
        c.setFont(fuente, tam); c.setFillColor(color)
        {"izq": c.drawString, "der": c.drawRightString, "centro": c.drawCentredString}[alinear](x, self.y(ymm), t)

    def fin(self) -> bytes:
        self.c.showPage(); self.c.save()
        return self.buf.getvalue()


def _cabecera(d: _Doc, tipo: str, numero: str | None, fecha: date, emisor: dict, cliente: dict,
              logo: bytes | None, hora: str | None = None, ma: str | None = None) -> float:
    c = d.c
    pintado = False
    if logo:
        try:
            img = ImageReader(io.BytesIO(logo)); iw, ih = img.getSize()
            w = 70 * mm; h = w * ih / iw
            if h > 34 * mm:
                h = 34 * mm; w = h * iw / ih
            c.drawImage(img, X0, d.y(12) - h, w, h, mask="auto"); pintado = True
        except Exception:
            pintado = False
    if not pintado:
        d.texto(X0, 29, "GRUAS", "Helvetica-BoldOblique", 36, AZUL)
        d.texto(39 * mm, 44, "ARO", "Helvetica-BoldOblique", 36, AZUL)
        p = c.beginPath(); p.moveTo(X0, d.y(32.2)); p.lineTo(80 * mm, d.y(30.2)); p.lineTo(22 * mm, d.y(35.2)); p.close()
        c.setFillColor(AZUL); c.drawPath(p, stroke=0, fill=1)
    d.texto(16 * mm, 51, "TRANSPORTES DE MAQUINARIA", "Helvetica-Oblique", 9.5, AZUL)
    d.texto(19 * mm, 55.5, "TRANSPORTES ESPECIALES", "Helvetica-Oblique", 9.5, AZUL)
    cx = 130 * mm
    d.texto(cx, 19, emisor.get("titular") or "Antonio Romero", "Times-Bold", 15, AZUL, "centro")
    d.texto(cx, 25.5, "A.R.O", "Times-Bold", 15, AZUL, "centro")
    y = 32.0
    for t in [emisor.get("telefono") and f"Telf.: {emisor['telefono']}", emisor.get("email") and f"E-mail: {emisor['email']}",
              emisor.get("apartado"), emisor.get("direccion"), emisor.get("nif") and f"N.I.F.: {emisor['nif']}"]:
        if not t:
            continue
        for linea in simpleSplit(t, "Helvetica", 9, 78 * mm):
            d.texto(cx, y, linea, "Helvetica", 9, AZUL, "centro"); y += 4.3
    d.texto(X3, 18, tipo, "Helvetica-Bold", 11.5, AZUL, "der")
    c.setStrokeColor(AZUL); c.setLineWidth(1.1)
    c.line(X3 - c.stringWidth(tipo, "Helvetica-Bold", 11.5), d.y(19.2), X3, d.y(19.2))
    if numero:
        d.texto(X3, 25, f"Nº {numero}", "Helvetica-Bold", 10.5, TINTA, "der")
    top = max(65.0, y + 5)
    d.texto(X0, top, "Albacete,", "Helvetica", 10.5, AZUL)
    d.texto(33 * mm, top, f"{fecha.day} de {MESES[fecha.month - 1]} de {fecha.year}", "Helvetica-Bold", 10.5)
    if hora:
        d.texto(132 * mm, top, "Hora", "Helvetica", 10.5, AZUL); d.texto(143 * mm, top, hora, "Helvetica-Bold", 10.5)

    def campo(etq, val, x, ymm, ancho):
        d.texto(x, ymm, etq, "Helvetica", 9.5, AZUL)
        lw = c.stringWidth(etq, "Helvetica", 9.5) + 2 * mm
        v = simpleSplit(str(val or ""), "Helvetica-Bold", 9.5, ancho - lw - 1 * mm)
        d.texto(x + lw, ymm - 0.3, v[0] if v else "", "Helvetica-Bold", 9.5)
        c.setStrokeColor(LINEA); c.setLineWidth(0.5); c.line(x + lw, d.y(ymm + 1.2), x + ancho, d.y(ymm + 1.2))

    top += 9
    campo("Cliente,", cliente.get("nombre"), X0, top, 112 * mm)
    campo("MA:" if ma is not None else "C.I.F.", ma if ma is not None else cliente.get("cif"), 132 * mm, top, 63 * mm)
    campo("Domicilio,", cliente.get("direccion"), X0, top + 7, 112 * mm); campo("Telf.", cliente.get("telefono"), 132 * mm, top + 7, 63 * mm)
    campo("Población,", cliente.get("poblacion"), X0, top + 14, 112 * mm); campo("C.P.", cliente.get("cp"), 132 * mm, top + 14, 63 * mm)
    if ma is not None:
        campo("E-mail,", cliente.get("email"), X0, top + 21, 112 * mm); campo("C.I.F.", cliente.get("cif"), 132 * mm, top + 21, 63 * mm)
    else:
        campo("E-mail,", cliente.get("email"), X0, top + 21, 180 * mm)
    return top + 30


def _cab_tabla(d: _Doc, ymm: float) -> float:
    c = d.c
    c.setStrokeColor(AZUL); c.setLineWidth(1.4)
    c.rect(X0, d.y(ymm + 9), X3 - X0, 9 * mm)
    c.line(X1, d.y(ymm), X1, d.y(ymm + 9)); c.line(X2, d.y(ymm), X2, d.y(ymm + 9))
    d.texto((X0 + X1) / 2, ymm + 6, "CONCEPTO", "Helvetica", 10, AZUL, "centro")
    d.texto((X1 + X2) / 2, ymm + 6, "KM  x", "Helvetica", 10, AZUL, "centro")
    d.texto((X2 + X3) / 2, ymm + 6, "IMPORTE", "Helvetica", 10, AZUL, "centro")
    return ymm + 9


def _columnas(d: _Doc, y0: float, y1: float) -> None:
    d.c.setStrokeColor(AZUL); d.c.setLineWidth(1.4)
    for x in (X0, X1, X2, X3):
        d.c.line(x, d.y(y0), x, d.y(y1))


def _tabla(d: _Doc, ymm: float, lineas: list[dict], alto_min: float, pie: list[tuple[str, str]] | None = None,
           nueva_hoja=None) -> float:
    """Tabla CONCEPTO / KM / IMPORTE del talonario. Si no cabe en la hoja, cierra con «Suma y sigue»,
    abre una hoja nueva (con la cabecera completa si se pasa nueva_hoja) y empieza con «Suma anterior»."""
    c = d.c
    ly = _cab_tabla(d, ymm); seg = ly
    acumulado = 0.0
    for l in lineas:
        txt = simpleSplit(l.get("descripcion") or "", "Helvetica", 9.5, X1 - X0 - 6 * mm)
        h = max(9.0, len(txt) * 4.4 + 4.5)
        if ly + h > (252 if nueva_hoja else 238):
            d.texto(X1 - 3 * mm, ly + 5.5, "Suma y sigue", "Helvetica-Oblique", 9.5, AZUL, "der")
            d.texto(X3 - 3 * mm, ly + 5.5, euros(acumulado), "Helvetica-Bold", alinear="der")
            ly += 9
            _columnas(d, seg, ly); c.setStrokeColor(AZUL); c.setLineWidth(1.4); c.line(X0, d.y(ly), X3, d.y(ly))
            d.hoja += 1
            c.showPage()
            ly = _cab_tabla(d, nueva_hoja() if nueva_hoja else 20); seg = ly
            d.texto(X1 - 3 * mm, ly + 5.5, "Suma anterior", "Helvetica-Oblique", 9.5, AZUL, "der")
            d.texto(X3 - 3 * mm, ly + 5.5, euros(acumulado), "Helvetica-Bold", alinear="der")
            c.setStrokeColor(colors.HexColor("#D7DBEC")); c.setLineWidth(0.4); c.line(X0, d.y(ly + 9), X3, d.y(ly + 9))
            ly += 9
        for i, t in enumerate(txt):
            d.texto(X0 + 3 * mm, ly + 5.5 + i * 4.4, t)
        if float(l.get("km") or 0):
            d.texto(X2 - 3 * mm, ly + 5.5, f"{float(l['km']):g}", alinear="der")
        d.texto(X3 - 3 * mm, ly + 5.5, euros(l.get("importe") or 0), alinear="der")
        acumulado += float(l.get("importe") or 0)
        c.setStrokeColor(colors.HexColor("#D7DBEC")); c.setLineWidth(0.4); c.line(X0, d.y(ly + h), X3, d.y(ly + h))
        ly += h
    pie_h = len(pie) * 5.5 + 4 if pie else 0
    ly = max(ly + pie_h, seg + alto_min)
    for i, (k, v) in enumerate(pie or []):
        yp = ly - pie_h + 5 + i * 5.5
        d.texto(X0 + 3 * mm, yp, k, "Helvetica", 9, AZUL); d.texto(X0 + 24 * mm, yp, str(v or ""), "Helvetica-Bold", 9)
    _columnas(d, seg, ly)
    c.setStrokeColor(AZUL); c.setLineWidth(1.4); c.line(X0, d.y(ly), X3, d.y(ly))
    return ly


def _totales(d: _Doc, ly: float, filas: list[tuple[str, str]]) -> float:
    c = d.c
    if ly + len(filas) * 8 > 268:
        c.showPage(); ly = 20
    for i, (k, v) in enumerate(filas):
        yb = ly + i * 8; ultima = i == len(filas) - 1
        c.setStrokeColor(AZUL); c.setLineWidth(2 if ultima else 1.4)
        c.rect(X2, d.y(yb + 8), X3 - X2, 8 * mm)
        d.texto(X2 - 3 * mm, yb + 5.4, k, "Helvetica", 9.5, AZUL, "der")
        d.texto(X3 - 3 * mm, yb + 5.5, v, "Helvetica-Bold" if ultima else "Helvetica", 11 if ultima else 10, alinear="der")
    return ly + len(filas) * 8


def pdf_albaran(a: dict, emisor: dict, cliente: dict, logo: bytes | None, firma: bytes | None) -> bytes:
    d = _Doc()
    y = _cabecera(d, "ALBARÁN", str(a["numero"]), a["fecha"], emisor, cliente, logo, hora=a.get("hora"), ma=a.get("ma") or "")
    ly = _tabla(d, y, [{"descripcion": a["concepto"], "km": a.get("km"), "importe": a["importe"]}], 70,
                [("C.T.R.", a.get("ctr")), ("MAQ.", a.get("maq")), ("Carga", a.get("origen")), ("Descarga", a.get("destino"))])
    _totales(d, ly, [("SUMA", euros(a["importe"]))])
    yb = ly + 16
    d.texto(X0, yb, "D.N.I./N.I.F.", "Helvetica", 9.5, AZUL); d.texto(38 * mm, yb, a.get("receptor_dni") or "", "Helvetica-Bold")
    d.texto(X0, yb + 7, "Recibido por", "Helvetica", 9.5, AZUL); d.texto(38 * mm, yb + 7, a.get("receptor") or "", "Helvetica-Bold")
    if firma:
        try:
            d.c.drawImage(ImageReader(io.BytesIO(firma)), X0, d.y(yb + 30), 62 * mm, 18 * mm, mask="auto")
        except Exception:
            pass
    else:
        d.texto(X0, yb + 18, "Sin firma", "Helvetica-Oblique", 9.5, GRIS)
    d.texto(X3, yb, f"Conductor: {a.get('conductor') or '—'}", "Helvetica", 8.5, GRIS, "der")
    return d.fin()


def pdf_factura(f: dict, logo: bytes | None) -> bytes:
    """Factura con el mismo talonario que el albarán: cabecera con logo y datos, tabla CONCEPTO / KM / IMPORTE
    (una línea por albarán) y totales en las casillas de la derecha. Si ocupa varias hojas, cada una lleva cabecera."""
    d = _Doc()
    tipo = "FACTURA RECTIFICATIVA" if f["rectificativa"] else "FACTURA"
    cab = lambda: _cabecera(d, tipo, f["codigo"] + (f"  ·  Hoja {d.hoja}" if d.hoja > 1 else ""), f["fecha"], f["emisor"], f["cliente"], logo)
    y = cab()
    lineas = [{**l, "descripcion": (f"Albarán nº {l['albaran_numero']}. " if l.get("albaran_numero") else "") + (l.get("descripcion") or "")}
              for l in f["lineas"]]
    if f["rectificativa"] and f.get("motivo"):
        lineas = [{"descripcion": f"Rectifica la factura {f.get('rectifica_codigo', '')}. Motivo: {f['motivo']}", "importe": 0}] + lineas
    ly = _tabla(d, y, lineas, 70, nueva_hoja=cab)
    filas = [("SUMA", euros(f["base"])), (f"IVA {float(f['iva_pct']):g}%", euros(f["iva"]))]
    if float(f["ret_pct"]):
        filas.append((f"RETENCIÓN IRPF {float(f['ret_pct']):g}%", euros(-float(f["ret"]))))
    filas.append(("TOTAL FACTURA", euros(f["total"])))
    if ly + len(filas) * 8 + 40 > 268:
        d.hoja += 1; d.c.showPage(); ly = cab()
    _totales(d, ly, filas)
    venc = f["vencimiento"]
    d.texto(X0, ly + 5.5, "Vencimiento", "Helvetica", 9.5, AZUL)
    d.texto(38 * mm, ly + 5.5, f"{venc.day} de {MESES[venc.month - 1]} de {venc.year}", "Helvetica-Bold")
    d.texto(X0, ly + 12.5, "Forma de pago", "Helvetica", 9.5, AZUL)
    d.texto(38 * mm, ly + 12.5, f["emisor"].get("forma_pago") or "Transferencia bancaria", "Helvetica-Bold")
    c = d.c
    c.setStrokeColor(GRIS); c.setLineWidth(0.5); c.setDash(2, 2); c.rect(X0, d.y(282), 22 * mm, 22 * mm); c.setDash()
    d.texto(26 * mm, 270, "QR", "Helvetica", 6.5, GRIS, "centro"); d.texto(26 * mm, 273, "Verifactu", "Helvetica", 6.5, GRIS, "centro")
    for i, t in enumerate(simpleSplit("Factura emitida sin el sistema Verifactu (pendiente de integración): no tiene "
                                      "código QR de verificación de la AEAT.", "Helvetica", 7.5, 150 * mm)):
        d.texto(41 * mm, 268 + i * 3.6, t, "Helvetica", 7.5, GRIS)
    return d.fin()


# ---------- Hoja de control de cobros del mes ----------

def pdf_resumen_facturas(mes: date, del_mes: list[dict], anteriores: list[dict], emisor: dict, logo: bytes | None, hoy: date) -> bytes:
    """Listado de las facturas emitidas en el mes y de las que siguen sin cobrar de meses anteriores,
    con una casilla para ir marcando a mano quién ha pagado."""
    from reportlab.lib.pagesizes import landscape
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import Image as RLImage, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buf = io.BytesIO()
    titulo = f"Control de cobros · {MESES[mes.month - 1].capitalize()} {mes.year}"
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=12 * mm, rightMargin=12 * mm, topMargin=12 * mm, bottomMargin=14 * mm,
                            title=titulo, author=emisor.get("nombre") or "Grúas Aro")
    st = lambda **k: ParagraphStyle("x", fontName=k.pop("f", "Helvetica"), fontSize=k.pop("s", 8.5), leading=k.pop("l", 10.5), textColor=k.pop("c", TINTA), **k)
    P = lambda t, **k: Paragraph(t, st(**k))
    VERDE, ROJO, AMBAR = colors.HexColor("#2B8A3E"), colors.HexColor("#C92A2A"), colors.HexColor("#B26A00")
    fmt = lambda d: d.strftime("%d/%m/%Y") if d else ""

    def estado(f: dict) -> tuple[str, colors.Color]:
        if f["rectificativa"]:
            return "Rectificativa", GRIS
        if f["estado"] == "rectificada":
            return "Anulada (rectificada)", GRIS
        if f["estado"] == "cobrada":
            return f"Cobrada {fmt(f['fecha_cobro'])}", VERDE
        dias = (f["vencimiento"] - hoy).days
        if dias < 0:
            return f"VENCIDA hace {-dias} d", ROJO
        return ("Vence hoy" if dias == 0 else f"Pendiente · vence {fmt(f['vencimiento'])}"), AMBAR

    def tabla(filas: list[dict]) -> Table:
        cab = ["Pagada", "Factura", "Fecha", "Cliente", "CIF", "Base", "IVA", "Total", "Vence", "Estado"]
        datos = [[P(f"<b>{h}</b>", c=colors.white, s=8, alignment=2 if i in (5, 6, 7) else 1 if i == 0 else 0) for i, h in enumerate(cab)]]
        for f in filas:
            txt, col = estado(f)
            marcada = f["estado"] == "cobrada" or f["rectificativa"] or f["estado"] == "rectificada"
            datos.append([
                P(("☑" if marcada else "☐") if _dejavu() else ("[X]" if marcada else "[  ]"), f="DejaVuSans" if _dejavu() else "Helvetica-Bold", s=12 if _dejavu() else 9, alignment=1),
                P(f"<b>{f['codigo']}</b>"), P(fmt(f["fecha"])), P(f["cliente"]), P(f.get("cif") or ""),
                P(euros(f["base"]), alignment=2), P(euros(f["iva"]), alignment=2), P(f"<b>{euros(f['total'])}</b>", alignment=2),
                P(fmt(f["vencimiento"])), P(f"<b>{txt}</b>", c=col),
            ])
        t = Table(datos, colWidths=[15 * mm, 24 * mm, 20 * mm, 55 * mm, 22 * mm, 24 * mm, 20 * mm, 25 * mm, 20 * mm, 48 * mm], repeatRows=1)
        estilo = [("BACKGROUND", (0, 0), (-1, 0), AZUL), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                  ("LINEBELOW", (0, 1), (-1, -1), 0.4, LINEA), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]
        for i in range(1, len(datos)):
            if i % 2 == 0:
                estilo.append(("BACKGROUND", (0, i), (-1, i), colors.HexColor("#F5F7FC")))
        t.setStyle(TableStyle(estilo))
        return t

    def suma(fs, cond=lambda f: True):
        return round(sum(float(f["total"]) for f in fs if cond(f)), 2)

    validas = [f for f in del_mes if not f["rectificativa"] and f["estado"] != "rectificada"]
    pend = lambda f: not f["rectificativa"] and f["estado"] == "emitida"
    venc = lambda f: pend(f) and f["vencimiento"] < hoy
    todas_pend = [f for f in del_mes + anteriores if pend(f)]

    story: list = []
    # Cabecera: logo y título
    izq = []
    if logo:
        try:
            img = ImageReader(io.BytesIO(logo)); iw, ih = img.getSize(); w = 46 * mm
            izq = [RLImage(io.BytesIO(logo), width=w, height=w * ih / iw)]
        except Exception:
            izq = []
    if not izq:
        izq = [P("<b>GRUAS ARO</b>", f="Helvetica-BoldOblique", s=20, l=22, c=AZUL)]
    der = [P(f"<b>{titulo}</b>", s=16, l=19, c=AZUL, alignment=2),
           P(f"{emisor.get('titular') or ''}{(' · NIF ' + emisor['nif']) if emisor.get('nif') else ''}", s=8.5, c=GRIS, alignment=2),
           P(f"Situación a {fmt(hoy)}", s=8.5, c=GRIS, alignment=2)]
    cab = Table([[izq, der]], colWidths=[90 * mm, 183 * mm])
    cab.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    story += [cab, Spacer(1, 5 * mm)]

    # Cifras
    cifras = [("Facturado en el mes", suma(validas), AZUL), ("Cobrado", suma(validas, lambda f: f["estado"] == "cobrada"), VERDE),
              ("Pendiente del mes", suma(validas, pend), AMBAR), ("Vencido (todos los meses)", suma(todas_pend, venc), ROJO),
              ("Pendiente total", suma(todas_pend), TINTA)]
    celdas = [[P(f"<b>{euros(v)}</b>", s=13, l=16, c=c) for _, v, c in cifras], [P(t, s=8, c=GRIS) for t, _, _ in cifras]]
    kp = Table(celdas, colWidths=[273 * mm / 5] * 5)
    kp.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.6, LINEA), ("INNERGRID", (0, 0), (-1, -1), 0.6, LINEA),
                            ("LINEBELOW", (0, 0), (-1, 0), 0, colors.white), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                            ("LEFTPADDING", (0, 0), (-1, -1), 7)]))
    story += [kp, Spacer(1, 6 * mm)]

    # Por cliente
    clientes: dict[str, list[float]] = {}
    for f in validas + [f for f in anteriores if pend(f)]:
        fila = clientes.setdefault(f["cliente"], [0.0, 0.0, 0.0, 0.0])
        if f in validas:
            fila[0] += float(f["total"])
            if f["estado"] == "cobrada":
                fila[1] += float(f["total"])
        if pend(f):
            fila[2] += float(f["total"])
            if venc(f):
                fila[3] += float(f["total"])
    if clientes:
        story.append(P("<b>Por cliente</b>", s=11, l=14, c=AZUL)); story.append(Spacer(1, 2 * mm))
        filas = [[P(f"<b>{h}</b>", c=colors.white, s=8, alignment=0 if i == 0 else 2) for i, h in enumerate(["Cliente", "Facturado en el mes", "Cobrado del mes", "Debe (total)", "De ello, vencido"])]]
        for n, (fa, co, de, ve) in sorted(clientes.items(), key=lambda x: -x[1][2]):
            filas.append([P(n), P(euros(fa), alignment=2), P(euros(co), alignment=2, c=VERDE),
                          P(f"<b>{euros(de)}</b>", alignment=2), P(euros(ve), alignment=2, c=ROJO if ve else GRIS)])
        tc = Table(filas, colWidths=[113 * mm, 40 * mm, 40 * mm, 40 * mm, 40 * mm], repeatRows=1)
        tc.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), AZUL), ("LINEBELOW", (0, 1), (-1, -1), 0.4, LINEA),
                                ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
        story += [tc, Spacer(1, 6 * mm)]

    story.append(P(f"<b>Facturas de {MESES[mes.month - 1]} de {mes.year}</b> ({len(del_mes)})", s=11, l=14, c=AZUL)); story.append(Spacer(1, 2 * mm))
    story.append(tabla(del_mes) if del_mes else P("No se emitieron facturas este mes.", c=GRIS))
    if anteriores:
        story += [Spacer(1, 6 * mm), P(f"<b>Sin cobrar de meses anteriores</b> ({len(anteriores)})", s=11, l=14, c=AZUL), Spacer(1, 2 * mm), tabla(anteriores)]
    story += [Spacer(1, 5 * mm), P("Marca la casilla «Pagada» al comprobar el cobro en el banco y después márcala como cobrada en la app.", s=8, c=GRIS)]

    def pie(c: Canvas, d):
        c.saveState(); c.setFont("Helvetica", 7.5); c.setFillColor(GRIS)
        c.drawString(12 * mm, 8 * mm, f"{emisor.get('nombre') or 'Grúas Aro'} · {titulo} · generado el {fmt(hoy)}")
        c.drawRightString(landscape(A4)[0] - 12 * mm, 8 * mm, f"Página {d.page}")
        c.restoreState()

    doc.build(story, onFirstPage=pie, onLaterPages=pie)
    return buf.getvalue()


_DEJAVU: bool | None = None


def _dejavu() -> bool:
    """Fuente con las casillas ☐ ☑ (DejaVu, si está instalada en el servidor)."""
    global _DEJAVU
    if _DEJAVU is None:
        try:
            from reportlab.pdfbase import pdfmetrics
            from reportlab.pdfbase.ttfonts import TTFont
            pdfmetrics.registerFont(TTFont("DejaVuSans", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
            _DEJAVU = True
        except Exception:
            _DEJAVU = False
    return _DEJAVU
