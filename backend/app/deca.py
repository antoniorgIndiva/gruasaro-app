"""Emisión del DeCA (documento electrónico de control administrativo).

Hoy solo existe el modo «simulado», para pruebas: genera un número y una URL ficticios.
Cuando Saycu Soft facilite su API, se implementa `_emitir_saycu` y se activa con DECA_MODO=saycu.
Un DeCA simulado NO es válido ante la inspección.
"""
from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import HTTPException

from .config import get_settings
from .models import Porte


@dataclass
class DecaEmitido:
    numero: str
    url: str
    simulado: bool


def emitir(porte: Porte) -> DecaEmitido:
    falta = [n for n, v in (("origen", porte.origen), ("destino", porte.destino), ("camión", porte.vehiculo_id)) if not v]
    if falta:
        raise HTTPException(422, f"Para emitir el DeCA falta: {', '.join(falta)}")
    modo = get_settings().deca_modo
    if modo == "simulado":
        ahora = datetime.now(timezone.utc)
        return DecaEmitido(numero=f"SIM-{ahora:%Y%m%d}-{secrets.token_hex(3).upper()}",
                           url=f"https://deca.simulado.invalid/{secrets.token_urlsafe(12)}", simulado=True)
    if modo == "saycu":
        return _emitir_saycu(porte)
    raise HTTPException(500, f"DECA_MODO desconocido: {modo}")


def _emitir_saycu(porte: Porte) -> DecaEmitido:  # pragma: no cover - pendiente de la API de Saycu Soft
    raise HTTPException(501, "La emisión real del DeCA con Saycu Soft aún no está conectada")
