"""Fondo del mapa. Con GOOGLE_MAPS_KEY la app usa el satélite de Google mediante la Maps JavaScript API
(la Map Tiles API no da satélite a cuentas del Espacio Económico Europeo). Sin clave, la ortofoto del PNOA (IGN).

La clave llega al navegador: restríngela en Google Cloud al dominio de la app y a la «Maps JavaScript API»."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from ..config import get_settings
from ..deps import usuario_actual
from ..models import Usuario

router = APIRouter(prefix="/api/mapa", tags=["mapa"])


@router.get("/config")
def config(_: Usuario = Depends(usuario_actual)):
    key = get_settings().google_maps_key
    return {"proveedor": "google", "clave": key} if key else {"proveedor": "pnoa"}
