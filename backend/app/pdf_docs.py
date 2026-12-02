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


def _tabla(d: _Doc, ymm: float, lineas: list[dict], alto_min: float, pie: list[tuple[str, str]] | None = None) -> float:
    c = d.c
    ly = _cab_tabla(d, ymm); seg = ly
    for l in lineas:
        txt = simpleSplit(l.get("descripcion") or "", "Helvetica", 9.5, X1 - X0 - 6 * mm)
        h = max(9.0, len(txt) * 4.4 + 4.5)
        if ly + h > 240:
            _columnas(d, seg, ly); c.line(X0, d.y(ly), X3, d.y(ly)); c.showPage()
            ly = _cab_tabla(d, 20); seg = ly
        for i, t in enumerate(txt):
            d.texto(X0 + 3 * mm, ly + 5.5 + i * 4.4, t)
        if float(l.get("km") or 0):
            d.texto(X2 - 3 * mm, ly + 5.5, f"{float(l['km']):g}", alinear="der")
        d.texto(X3 - 3 * mm, ly + 5.5, euros(l.get("importe") or 0), alinear="der")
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
    d = _Doc()
    tipo = "FACTURA RECTIFICATIVA" if f["rectificativa"] else "FACTURA"
    y = _cabecera(d, tipo, f["codigo"], f["fecha"], f["emisor"], f["cliente"], logo)
    lineas = list(f["lineas"])
    if f["rectificativa"] and f.get("motivo"):
        lineas = [{"descripcion": f"Rectifica la factura {f.get('rectifica_codigo', '')}. Motivo: {f['motivo']}", "importe": 0}] + lineas
    ly = _tabla(d, y, lineas, 60)
    filas = [("SUMA", euros(f["base"])), (f"IVA {float(f['iva_pct']):g}%", euros(f["iva"]))]
    if float(f["ret_pct"]):
        filas.append((f"RETENCIÓN IRPF {float(f['ret_pct']):g}%", euros(-float(f["ret"]))))
    filas.append(("TOTAL FACTURA", euros(f["total"])))
    _totales(d, ly, filas)
    venc = f["vencimiento"]
    d.texto(X0, ly + 5.5, "Vencimiento:", "Helvetica", 9.5, AZUL)
    d.texto(37 * mm, ly + 5.5, f"{venc.day} de {MESES[venc.month - 1]} de {venc.year}", "Helvetica-Bold")
    c = d.c
    c.setStrokeColor(GRIS); c.setLineWidth(0.5); c.setDash(2, 2); c.rect(X0, d.y(282), 22 * mm, 22 * mm); c.setDash()
    d.texto(26 * mm, 270, "QR", "Helvetica", 6.5, GRIS, "centro"); d.texto(26 * mm, 273, "Verifactu", "Helvetica", 6.5, GRIS, "centro")
    for i, t in enumerate(simpleSplit("Factura emitida sin el sistema Verifactu (pendiente de integración): no tiene "
                                      "código QR de verificación de la AEAT.", "Helvetica", 7.5, 150 * mm)):
        d.texto(41 * mm, 268 + i * 3.6, t, "Helvetica", 7.5, GRIS)
    return d.fin()
