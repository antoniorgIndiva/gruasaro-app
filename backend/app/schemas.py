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
    apto_medico: date | None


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
    apto_medico: date | None = None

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
    apto_medico: date | None = None


class ResetPasswordIn(Base_):
    password: str = Field(max_length=200)


# ── Vehículos ────────────────────────────────────────────
class VehiculoIn(Base_):
    nombre: str = Field(min_length=1, max_length=80)
    matricula: str | None = Field(None, max_length=20)
    tipo: str | None = Field(None, max_length=40)
    marca: str | None = Field(None, max_length=40)
    modelo: str | None = Field(None, max_length=60)
    anio: int | None = Field(None, ge=1950, le=2100)
    color: str | None = Field(None, max_length=30)
    bastidor: str | None = Field(None, max_length=40)
    itv: date | None = None
    seguro: date | None = None
    tacografo: date | None = None
    tarjeta_transporte: date | None = None
    remolque_de_id: uuid.UUID | None = None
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
    fuente: Literal['cartrack', 'cierre'] | None = None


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


# ── Fase 2 ───────────────────────────────────────────────
TipoServicio = Literal["entrega", "recogida", "traslado"]
_MAT = lambda v: re.sub(r"[\s]", "", v).upper() or None if v else None


class EmpresaIO(Base_):
    nombre_comercial: str = Field("Grúas Aro", min_length=1, max_length=120)
    titular: str | None = Field(None, max_length=160)
    nif: str | None = Field(None, max_length=12)
    direccion: str | None = Field(None, max_length=200)
    apartado: str | None = Field(None, max_length=120)
    telefono: str | None = Field(None, max_length=30)
    email: str | None = Field(None, max_length=160)
    iva_pct: float = Field(21, ge=0, le=100)
    retencion_pct: float = Field(0, ge=0, le=100)
    fichajes_activo: bool = False


class EmpresaOut(EmpresaIO):
    tiene_logo: bool = False
    jornada_diaria_horas: float = 8


class ImagenIn(Base_):
    imagen: str = Field(max_length=5_000_000)       # data URL


class PorteIn(Base_):
    fecha: date
    hora: str | None = Field(None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    conductor_id: uuid.UUID
    vehiculo_id: uuid.UUID | None = None
    cliente_id: uuid.UUID
    tipo: TipoServicio = "entrega"
    maquina: str | None = Field(None, max_length=160)
    ctr: str | None = Field(None, max_length=20)
    maq: str | None = Field(None, max_length=20)
    origen: str | None = Field(None, max_length=200)
    destino: str | None = Field(None, max_length=200)
    importe: float | None = Field(None, ge=0)
    concepto: str | None = Field(None, max_length=600)
    chasis: str | None = Field(None, max_length=40)
    notas: str | None = None
    emitir_deca: bool = False

    _m = field_validator("ctr", "maq")(classmethod(lambda cls, v: _MAT(v)))


class PorteOut(Base_):
    id: uuid.UUID
    fecha: date
    hora: str | None
    conductor_id: uuid.UUID
    vehiculo_id: uuid.UUID | None
    cliente_id: uuid.UUID
    tipo: str
    maquina: str | None
    ctr: str | None
    maq: str | None
    origen: str | None
    destino: str | None
    importe: float | None
    concepto: str | None = None
    chasis: str | None = None
    notas: str | None
    estado: str
    inicio: datetime | None
    albaran_id: uuid.UUID | None
    deca_numero: str | None
    deca_url: str | None
    deca_emitido_en: datetime | None
    deca_simulado: bool


class AlbaranIn(Base_):
    id: uuid.UUID                                     # lo genera el móvil
    creado_en: datetime                               # hora del móvil
    hora: str | None = Field(None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    fecha: date | None = None                         # solo gestión puede registrar otra fecha
    conductor_id: uuid.UUID | None = None             # solo gestión puede asignarlo a otro
    vehiculo_id: uuid.UUID | None = None
    jornada_id: uuid.UUID | None = None
    porte_id: uuid.UUID | None = None
    cliente_id: uuid.UUID
    tipo: TipoServicio = "entrega"
    maquina: str | None = Field(None, max_length=160)
    ctr: str | None = Field(None, max_length=20)
    maq: str | None = Field(None, max_length=20)
    origen: str | None = Field(None, max_length=200)
    destino: str | None = Field(None, max_length=200)
    concepto: str | None = Field(None, max_length=600)
    chasis: str | None = Field(None, max_length=40)
    km: float = Field(0, ge=0, le=5000)
    horas_espera: float = Field(0, ge=0, le=48)
    importe: float | None = Field(None, ge=0)         # lo pone el conductor
    receptor: str | None = Field(None, max_length=120)
    receptor_dni: str | None = Field(None, max_length=15)
    observaciones: str | None = None
    firma: str | None = Field(None, max_length=2_000_000)
    fotos: list[str] = Field(default_factory=list, max_length=3)

    _m = field_validator("ctr", "maq", "receptor_dni")(classmethod(lambda cls, v: _MAT(v)))


class AlbaranEdit(Base_):
    """Corrección de un albarán aún sin facturar. Las fotos que no se nombren en fotos_conservar se quitan."""
    hora: str | None = Field(None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    fecha: date | None = None                         # solo gestión
    conductor_id: uuid.UUID | None = None             # solo gestión
    vehiculo_id: uuid.UUID | None = None
    cliente_id: uuid.UUID
    tipo: TipoServicio = "entrega"
    maquina: str | None = Field(None, max_length=160)
    ctr: str | None = Field(None, max_length=20)
    maq: str | None = Field(None, max_length=20)
    origen: str | None = Field(None, max_length=200)
    destino: str | None = Field(None, max_length=200)
    concepto: str | None = Field(None, max_length=600)
    chasis: str | None = Field(None, max_length=40)
    km: float = Field(0, ge=0, le=5000)
    horas_espera: float = Field(0, ge=0, le=48)
    importe: float | None = Field(None, ge=0)
    receptor: str | None = Field(None, max_length=120)
    receptor_dni: str | None = Field(None, max_length=15)
    observaciones: str | None = None
    firma: str | None = Field(None, max_length=2_000_000)   # nueva firma; vacío = se deja la que había
    fotos_conservar: list[int] = Field(default_factory=list)  # números (1, 2, 3) de las fotos que se quedan
    fotos_nuevas: list[str] = Field(default_factory=list, max_length=3)

    _m = field_validator("ctr", "maq", "receptor_dni")(classmethod(lambda cls, v: _MAT(v)))


class AlbaranOut(Base_):
    id: uuid.UUID
    numero: int
    fecha: date
    hora: str | None
    conductor_id: uuid.UUID
    vehiculo_id: uuid.UUID | None
    jornada_id: uuid.UUID | None
    porte_id: uuid.UUID | None
    cliente_id: uuid.UUID
    tipo: str
    maquina: str | None
    ctr: str | None
    maq: str | None
    origen: str | None
    destino: str | None
    concepto: str | None = None
    chasis: str | None = None
    km: float
    horas_espera: float
    importe: float
    importe_manual: bool
    receptor: str | None
    receptor_dni: str | None
    observaciones: str | None
    con_firma: bool
    num_fotos: int
    factura_id: uuid.UUID | None
    creado_en: datetime


class LineaFacturaIn(Base_):
    albaran_id: uuid.UUID
    importe: float = Field(ge=0)


class FacturaIn(Base_):
    cliente_id: uuid.UUID
    lineas: list[LineaFacturaIn] = Field(min_length=1, max_length=500)


class FacturaOut(Base_):
    id: uuid.UUID
    codigo: str
    rectificativa: bool
    rectifica_id: uuid.UUID | None
    motivo: str | None
    fecha: date
    cliente_id: uuid.UUID
    cliente: dict
    emisor: dict
    lineas: list
    base: float
    iva_pct: float
    iva: float
    ret_pct: float
    ret: float
    total: float
    vencimiento: date
    estado: str
    fecha_cobro: date | None


class CobroIn(Base_):
    fecha: date | None = None


class RectificarIn(Base_):
    motivo: str = Field(min_length=5, max_length=500)


class GastoIn(Base_):
    id: uuid.UUID
    fecha: date
    categoria: str = Field(min_length=1, max_length=40)
    total: float = Field(gt=0, le=1_000_000)
    iva_pct: float = Field(21, ge=0, le=100)
    vehiculo_id: uuid.UUID | None = None
    conductor_id: uuid.UUID | None = None
    proveedor: str | None = Field(None, max_length=160)
    num_factura: str | None = Field(None, max_length=60)
    pago: str | None = Field(None, max_length=20)
    notas: str | None = None
    foto: str | None = Field(None, max_length=5_000_000)   # data URL; en PUT, vacío = conservar


class GastoOut(Base_):
    id: uuid.UUID
    fecha: date
    categoria: str
    total: float
    iva_pct: float
    vehiculo_id: uuid.UUID | None
    conductor_id: uuid.UUID | None
    proveedor: str | None
    num_factura: str | None
    pago: str | None
    notas: str | None
    con_foto: bool
    origen: str = "oficina"          # oficina | jornada
