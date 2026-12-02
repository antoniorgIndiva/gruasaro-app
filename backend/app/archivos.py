"""Fotos, firmas y logos: se guardan en disco (DATOS_DIR), nunca dentro de la base de datos."""
from __future__ import annotations

import base64
import binascii
import os
import uuid
from pathlib import Path

from fastapi import HTTPException
from fastapi.responses import FileResponse

from .config import get_settings

TIPOS = {b"\xff\xd8\xff": ("image/jpeg", "jpg"), b"\x89PNG": ("image/png", "png"), b"RIFF": ("image/webp", "webp")}
MAX_BYTES = 3 * 1024 * 1024


def decodificar(data_url: str, max_bytes: int = MAX_BYTES) -> tuple[bytes, str, str]:
    """Data URL o base64 de una imagen -> (bytes, tipo MIME, extensión). Comprueba el contenido real."""
    try:
        datos = base64.b64decode(data_url.split(",", 1)[-1], validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "Imagen no válida")
    if len(datos) > max_bytes:
        raise HTTPException(413, "Imagen demasiado grande")
    for firma, (mime, ext) in TIPOS.items():
        if datos.startswith(firma) and (firma != b"RIFF" or datos[8:12] == b"WEBP"):
            return datos, mime, ext
    raise HTTPException(422, "Solo se admiten imágenes JPG, PNG o WebP")


def guardar(carpeta: str, nombre: str, data_url: str) -> str:
    """Guarda la imagen y devuelve su ruta relativa a DATOS_DIR."""
    datos, _, ext = decodificar(data_url)
    rel = Path(carpeta) / f"{nombre}.{ext}"
    destino = Path(get_settings().datos_dir) / rel
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_suffix(f".{uuid.uuid4().hex}.tmp")
    tmp.write_bytes(datos)
    os.replace(tmp, destino)
    return str(rel)


def servir(rel: str | None) -> FileResponse:
    if not rel:
        raise HTTPException(404, "No hay archivo")
    base = Path(get_settings().datos_dir).resolve()
    ruta = (base / rel).resolve()
    if base not in ruta.parents or not ruta.is_file():
        raise HTTPException(404, "No hay archivo")
    return FileResponse(ruta, headers={"Cache-Control": "private, max-age=86400"})


def leer(rel: str | None) -> bytes | None:
    if not rel:
        return None
    ruta = Path(get_settings().datos_dir) / rel
    return ruta.read_bytes() if ruta.is_file() else None
