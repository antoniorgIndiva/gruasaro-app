"""Lógica del registro de jornada: estado, transiciones válidas y cálculo de horas."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .models import Fichaje

# Qué fichaje puede venir después de cada estado
SIGUIENTE = {"fuera": {"entrada"}, "trabajando": {"pausa", "salida"}, "pausa": {"reanudar", "salida"}}
ESTADO_TRAS = {"entrada": "trabajando", "reanudar": "trabajando", "pausa": "pausa", "salida": "fuera"}


def fecha_local(ts: datetime) -> date:
    return ts.astimezone(get_settings().zona).date()


def marcas_del_dia(db: Session, usuario_id: uuid.UUID, fecha: date) -> tuple[list[Fichaje], set[uuid.UUID]]:
    """Fichajes del día ordenados por hora y conjunto de ids anulados."""
    filas = db.scalars(select(Fichaje).where(Fichaje.usuario_id == usuario_id, Fichaje.fecha == fecha)
                       .order_by(Fichaje.ts, Fichaje.recibido_en)).all()
    anulados = {f.anula_id for f in filas if f.tipo == "anulacion"}
    return [f for f in filas if f.tipo != "anulacion"], anulados


def validas(marcas: list[Fichaje], anulados: set[uuid.UUID]) -> list[Fichaje]:
    return [m for m in marcas if m.id not in anulados]


def secuencia_valida(tipos: list[str]) -> bool:
    estado = "fuera"
    for t in tipos:
        if t not in SIGUIENTE[estado]:
            return False
        estado = ESTADO_TRAS[t]
    return True


def estado(marcas: list[Fichaje]) -> tuple[str, datetime | None]:
    if not marcas:
        return "fuera", None
    ultimo = marcas[-1]
    return ESTADO_TRAS[ultimo.tipo], ultimo.ts


@dataclass
class CalculoDia:
    minutos_trabajo: int = 0
    minutos_pausa: int = 0
    minutos_extra: int = 0
    entrada: datetime | None = None
    salida: datetime | None = None
    incompleto: bool = False
    ordinarios: int = 0


def calcular_dia(marcas: list[Fichaje], fecha: date, ahora: datetime | None = None) -> CalculoDia:
    ahora = ahora or datetime.now(timezone.utc)
    trab = pausa = 0.0
    abierto = en_pausa = None
    c = CalculoDia()
    for m in marcas:
        t = m.ts
        if m.tipo == "entrada":
            c.entrada = c.entrada or t
            abierto, en_pausa = t, None
        elif m.tipo == "pausa":
            if abierto:
                trab += (t - abierto).total_seconds(); abierto = None
            en_pausa = t
        elif m.tipo == "reanudar":
            if en_pausa:
                pausa += (t - en_pausa).total_seconds(); en_pausa = None
            abierto = t
        elif m.tipo == "salida":
            if abierto:
                trab += (t - abierto).total_seconds(); abierto = None
            if en_pausa:
                pausa += (t - en_pausa).total_seconds(); en_pausa = None
            c.salida = t
    if abierto or en_pausa:
        if fecha == fecha_local(ahora):
            if abierto:
                trab += (ahora - abierto).total_seconds()
            if en_pausa:
                pausa += (ahora - en_pausa).total_seconds()
        else:
            c.incompleto = True
    ordinaria = int(get_settings().jornada_diaria_horas * 60)
    c.minutos_trabajo = int(trab // 60)
    c.minutos_pausa = int(pausa // 60)
    c.ordinarios = min(c.minutos_trabajo, ordinaria)
    c.minutos_extra = max(0, c.minutos_trabajo - ordinaria)
    return c
