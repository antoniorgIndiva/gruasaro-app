"""PDF del registro de jornada mensual."""
from __future__ import annotations

import io
import uuid

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .config import get_settings
from .schemas import MesOut

AZUL = colors.HexColor("#2638B0")
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
         "noviembre", "diciembre"]
TIPOS = {"entrada": "Entrada", "pausa": "Pausa", "reanudar": "Vuelta", "salida": "Salida"}
DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]


def hm(m: int) -> str:
    return f"{m // 60} h {m % 60:02d} min"


def pdf_registro(nombre: str, d: MesOut, nombres: dict[uuid.UUID, str], firma_png: bytes | None) -> bytes:
    z = get_settings().zona
    hora = lambda ts: ts.astimezone(z).strftime("%H:%M") if ts else "—"
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=15 * mm,
                            bottomMargin=15 * mm, title=f"Registro de jornada {nombre} {d.mes}")
    t = ParagraphStyle("t", fontName="Helvetica-Bold", fontSize=16, textColor=AZUL)
    n = ParagraphStyle("n", fontName="Helvetica", fontSize=8.5, leading=11)
    p = ParagraphStyle("p", fontName="Helvetica", fontSize=7.5, leading=9.5, textColor=colors.HexColor("#555555"))
    y, m = (int(x) for x in d.mes.split("-"))
    story = [Paragraph("GRÚAS ARO · Registro de jornada", t), Spacer(1, 3 * mm),
             Paragraph(f"<b>{nombre}</b> · {MESES[m - 1].capitalize()} de {y}", n), Spacer(1, 5 * mm)]

    filas = [["Día", "Entrada", "Salida", "Pausas", "Fichajes", "Trabajado", "Extra"]]
    correcciones = []
    for dia in d.dias:
        marcas = []
        for f in dia.fichajes:
            txt = f"{TIPOS[f.tipo]} {hora(f.ts)}"
            if f.origen == "correccion":
                txt += "*"
                correcciones.append(f"{dia.fecha:%d/%m} {TIPOS[f.tipo]} {hora(f.ts)}: añadido por "
                                    f"{nombres.get(f.creado_por, '?')} el {f.recibido_en.astimezone(z):%d/%m/%Y}. {f.motivo}")
            if f.anulado:
                txt = f"<strike>{txt}</strike>"
                correcciones.append(f"{dia.fecha:%d/%m} {TIPOS[f.tipo]} {hora(f.ts)}: anulado")
            marcas.append(txt)
        filas.append([f"{DIAS[dia.fecha.weekday()]} {dia.fecha.day}", hora(dia.entrada),
                      hora(dia.salida) if dia.salida else ("sin salida" if dia.incompleto else "—"),
                      hm(dia.minutos_pausa) if dia.minutos_pausa else "—", Paragraph(", ".join(marcas), n),
                      hm(dia.minutos_trabajo), hm(dia.minutos_extra) if dia.minutos_extra else "—"])
    if len(filas) == 1:
        filas.append(["Sin fichajes este mes", "", "", "", "", "", ""])
    tabla = Table(filas, colWidths=[16 * mm, 15 * mm, 17 * mm, 20 * mm, 62 * mm, 25 * mm, 25 * mm], repeatRows=1)
    tabla.setStyle(TableStyle([
        ("FONT", (0, 0), (-1, -1), "Helvetica", 8.5), ("TEXTCOLOR", (0, 0), (-1, 0), AZUL),
        ("LINEBELOW", (0, 0), (-1, 0), 1, AZUL), ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#D7DBEC")),
        ("FONT", (5, 1), (6, -1), "Helvetica-Bold", 8.5), ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    story += [tabla, Spacer(1, 6 * mm)]
    tot = Table([["Horas ordinarias", hm(d.minutos_ordinarios)], ["Horas extra", hm(d.minutos_extra)],
                 ["Total trabajado", hm(d.minutos_trabajo)]], colWidths=[45 * mm, 35 * mm], hAlign="RIGHT")
    tot.setStyle(TableStyle([("FONT", (0, 0), (-1, -1), "Helvetica", 9), ("FONT", (1, 0), (1, -1), "Helvetica-Bold", 9),
                             ("TEXTCOLOR", (0, 0), (0, -1), AZUL), ("BOX", (0, 0), (-1, -1), 0.8, AZUL),
                             ("ALIGN", (1, 0), (1, -1), "RIGHT")]))
    story += [tot, Spacer(1, 4 * mm),
              Paragraph(f"Jornada ordinaria diaria considerada: {get_settings().jornada_diaria_horas:g} h. Los fichajes "
                        "con * son correcciones del encargado y los tachados están anulados (no cuentan). Cada fichaje "
                        "guarda la hora indicada y la hora de recepción en el servidor. Registro conforme al art. 34.9 "
                        "del Estatuto de los Trabajadores; se conserva cuatro años.", p)]
    if correcciones:
        story += [Spacer(1, 4 * mm), Paragraph("<b>Correcciones y anulaciones</b>", n)]
        story += [Paragraph(c, p) for c in correcciones]
    story.append(Spacer(1, 10 * mm))
    firma = Image(ImageReader(io.BytesIO(firma_png)), width=55 * mm, height=18 * mm) if firma_png else ""
    pie = Table([[firma, ""], ["Firma del trabajador" + (f" (en la app, {d.firmado_en.astimezone(z):%d/%m/%Y})" if d.firmado_en else ""),
                               "Firma de la empresa"]], colWidths=[90 * mm, 90 * mm], rowHeights=[22 * mm, None])
    pie.setStyle(TableStyle([("FONT", (0, 1), (-1, 1), "Helvetica", 8), ("TEXTCOLOR", (0, 1), (-1, 1), AZUL),
                             ("LINEABOVE", (0, 1), (0, 1), 0.3, colors.grey), ("LINEABOVE", (1, 1), (1, 1), 0.3, colors.grey),
                             ("VALIGN", (0, 0), (-1, 0), "BOTTOM")]))
    story.append(pie)
    doc.build(story)
    return buf.getvalue()
