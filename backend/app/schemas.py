from __future__ import annotations

import re
import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Rol = Literal["encargado", "oficina", "conductor"]


class Base_(BaseModel):
    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True)


# ── Acceso ───────────────────────────────────────────────
class LoginIn(Base_):
    usuario: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=1, max_length=200)


class CambioPasswordIn(Base_):
    actual: str
    nueva: str = Field(max_length=200)


# ── Usuarios ─────────────────────────────────────────────
class UsuarioOut(Base_):
    id: uuid.UUID
    usuario: str
    nombre: str
    roles: list[str]
    activo: bool
    debe_cambiar_password: bool
    vehiculo_id: uuid.UUID | None
    telefono: str | None
    carnet: date | None
    cap: date | None
    tarjeta_tacografo: date | None


class LoginOut(Base_):
    token: str
    usuario: UsuarioOut


class UsuarioIn(Base_):
    usuario: str = Field(min_length=3, max_length=60)
    nombre: str = Field(min_length=1, max_length=120)
    roles: list[Rol] = Field(min_length=1)
    password: str = Field(max_length=200)
    vehiculo_id: uuid.UUID | None = None
    telefono: str | None = None
    carnet: date | None = None
    cap: date | None = None
    tarjeta_tacografo: date | None = None

    @field_validator("usuario")
    @classmethod
    def _u(cls, v: str) -> str:
        v = v.lower()
        if not re.fullmatch(r"[a-z0-9._-]+", v):
            raise ValueError("Solo letras sin tilde, números, punto, guion y guion bajo")
        return v


class UsuarioPatch(Base_):
    nombre: str | None = Field(None, min_length=1, max_length=120)
    roles: list[Rol] | None = Field(None, min_length=1)
    activo: bool | None = None
    vehiculo_id: uuid.UUID | None = None
    telefono: str | None = None
    carnet: date | None = None
    cap: date | None = None
    tarjeta_tacografo: date | None = None


class ResetPasswordIn(Base_):
    password: str = Field(max_length=200)


# ── Vehículos ────────────────────────────────────────────
class VehiculoIn(Base_):
    nombre: str = Field(min_length=1, max_length=80)
    matricula: str | None = Field(None, max_length=20)
    tipo: str | None = Field(None, max_length=40)
    itv: date | None = None
    seguro: date | None = None
    tacografo: date | None = None
    notas: str | None = None
    activo: bool = True

    @field_validator("matricula")
    @classmethod
    def _m(cls, v: str | None) -> str | None:
        return re.sub(r"[\s-]", "", v).upper() or None if v else None


class VehiculoOut(VehiculoIn):
    id: uuid.UUID


# ── Clientes ─────────────────────────────────────────────
class ClienteIn(Base_):
    nombre: str = Field(min_length=1, max_length=160)
    cif: str | None = Field(None, max_length=12)
    direccion: str | None = Field(None, max_length=200)
    poblacion: str | None = Field(None, max_length=80)
    cp: str | None = Field(None, max_length=5)
    telefono: str | None = Field(None, max_length=30)
    email: str | None = Field(None, max_length=160)
    contacto: str | None = Field(None, max_length=120)
    tarifa_servicio: float = Field(0, ge=0)
    tarifa_km: float = Field(0, ge=0)
    tarifa_hora: float = Field(0, ge=0)
    dias_pago: int = Field(30, ge=0, le=365)
    notas: str | None = None
    activo: bool = True

    @field_validator("cif")
    @classmethod
    def _cif(cls, v: str | None) -> str | None:
        if not v:
            return None
        v = re.sub(r"[\s-]", "", v).upper()
        if not re.fullmatch(r"[A-Z0-9]{8,9}", v):
            raise ValueError("CIF/NIF con formato no válido")
        return v

    @field_validator("cp")
    @classmethod
    def _cp(cls, v: str | None) -> str | None:
        if v and not re.fullmatch(r"\d{5}", v):
            raise ValueError("El código postal tiene 5 cifras")
        return v or None


class ClienteOut(ClienteIn):
    id: uuid.UUID


# ── Jornadas ─────────────────────────────────────────────
class JornadaIn(Base_):
    id: uuid.UUID                    # lo genera el móvil
    vehiculo_id: uuid.UUID
    inicio: datetime
    km_inicio: int = Field(ge=0)


class JornadaCierreIn(Base_):
    fin: datetime
    km_fin: int = Field(ge=0)
    gasoil: float = Field(0, ge=0)
    peajes: float = Field(0, ge=0)
    observaciones: str | None = None


class JornadaOut(Base_):
    id: uuid.UUID
    usuario_id: uuid.UUID
    vehiculo_id: uuid.UUID
    fecha: date
    inicio: datetime
    km_inicio: int
    fin: datetime | None
    km_fin: int | None
    gasoil: float
    peajes: float
    observaciones: str | None


class UltimoKmOut(Base_):
    vehiculo_id: uuid.UUID
    km: int | None
    fecha: date | None
    conductor: str | None


# ── Fichajes ─────────────────────────────────────────────
TipoFichaje = Literal["entrada", "pausa", "reanudar", "salida"]


class FichajeIn(Base_):
    id: uuid.UUID                    # lo genera el móvil: reenviar el mismo fichaje no lo duplica
    tipo: TipoFichaje
    ts: datetime                     # hora del móvil


class CorreccionIn(Base_):
    id: uuid.UUID
    usuario_id: uuid.UUID
    tipo: TipoFichaje
    ts: datetime
    motivo: str = Field(min_length=5, max_length=500)


class AnulacionIn(Base_):
    id: uuid.UUID
    motivo: str = Field(min_length=5, max_length=500)


class FichajeOut(Base_):
    id: uuid.UUID
    usuario_id: uuid.UUID
    tipo: str
    fecha: date
    ts: datetime
    recibido_en: datetime
    origen: str
    creado_por: uuid.UUID
    motivo: str | None
    anula_id: uuid.UUID | None
    anulado: bool = False


class EstadoFichajeOut(Base_):
    estado: Literal["fuera", "trabajando", "pausa"]
    desde: datetime | None
    minutos_hoy: int


class DiaOut(Base_):
    fecha: date
    entrada: datetime | None
    salida: datetime | None
    minutos_trabajo: int
    minutos_pausa: int
    minutos_extra: int
    incompleto: bool
    fichajes: list[FichajeOut]


class MesOut(Base_):
    usuario_id: uuid.UUID
    mes: str
    dias: list[DiaOut]
    minutos_trabajo: int
    minutos_ordinarios: int
    minutos_extra: int
    firmado_en: datetime | None


class FirmaIn(Base_):
    mes: str = Field(pattern=r"^\d{4}-\d{2}$")
    firma_png_base64: str = Field(max_length=400_000)
