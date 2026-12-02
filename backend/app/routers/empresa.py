from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from ..archivos import decodificar
from ..config import get_settings
from ..db import get_db
from ..deps import GESTION, con_rol, usuario_actual
from ..models import Empresa, Usuario
from ..schemas import EmpresaIO, EmpresaOut, ImagenIn

router = APIRouter(prefix="/api/empresa", tags=["empresa"])
gestion = con_rol("encargado")   # datos fiscales, logo y fichajes: solo el encargado


def empresa(db: Session) -> Empresa:
    e = db.get(Empresa, 1)
    if not e:
        e = Empresa(id=1)
        db.add(e); db.flush()
    return e


def _out(e: Empresa) -> EmpresaOut:
    o = EmpresaOut.model_validate(e)
    o.tiene_logo = bool(e.logo)
    o.jornada_diaria_horas = get_settings().jornada_diaria_horas
    return o


@router.get("", response_model=EmpresaOut)
def ver(_: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    return _out(empresa(db))


@router.put("", response_model=EmpresaOut)
def guardar(d: EmpresaIO, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    e = empresa(db)
    for k, v in d.model_dump().items():
        setattr(e, k, v.upper().replace(" ", "") if k == "nif" and v else v)
    db.commit()
    return _out(e)


@router.put("/logo", response_model=EmpresaOut)
def subir_logo(d: ImagenIn, _: Usuario = Depends(gestion), db: Session = Depends(get_db)):
    datos, mime, _ext = decodificar(d.imagen, max_bytes=1024 * 1024)
    e = empresa(db)
    e.logo, e.logo_tipo = datos, mime
    db.commit()
    return _out(e)


@router.get("/logo")
def logo(db: Session = Depends(get_db)):
    """Sin sesión: lo usa la pantalla de acceso. Es la imagen de marca, no un dato privado."""
    e = db.get(Empresa, 1)
    if not e or not e.logo:
        return Response(status_code=404)
    return Response(e.logo, media_type=e.logo_tipo or "image/png", headers={"Cache-Control": "public, max-age=3600"})
