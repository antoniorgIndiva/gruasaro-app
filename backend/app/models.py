"""Modelo de datos. Las tablas se crean con las migraciones de Alembic."""
from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (ARRAY, Boolean, CheckConstraint, Date, DateTime, ForeignKey, Integer, LargeBinary, Numeric,
                        String, Text, func, text)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base

ROLES = ("encargado", "oficina", "conductor")
TIPOS_FICHAJE = ("entrada", "pausa", "reanudar", "salida")


def _uuid() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class Usuario(Base):
    __tablename__ = "usuarios"
    id: Mapped[uuid.UUID] = _uuid()
    usuario: Mapped[str] = mapped_column(String(60), unique=True)          # nombre de acceso, en minúsculas
    nombre: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(Text)
    roles: Mapped[list[str]] = mapped_column(ARRAY(String(20)))
    activo: Mapped[bool] = mapped_column(Boolean, default=True)
    debe_cambiar_password: Mapped[bool] = mapped_column(Boolean, default=True)
    token_version: Mapped[int] = mapped_column(Integer, default=0)          # se incrementa para cerrar sesiones
    vehiculo_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("vehiculos.id"))
    telefono: Mapped[str | None] = mapped_column(String(30))
    carnet: Mapped[date | None] = mapped_column(Date)
    cap: Mapped[date | None] = mapped_column(Date)
    tarjeta_tacografo: Mapped[date | None] = mapped_column(Date)
    apto_medico: Mapped[date | None] = mapped_column(Date)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Vehiculo(Base):
    __tablename__ = "vehiculos"
    id: Mapped[uuid.UUID] = _uuid()
    nombre: Mapped[str] = mapped_column(String(80))
    matricula: Mapped[str | None] = mapped_column(String(20), unique=True)
    tipo: Mapped[str | None] = mapped_column(String(40))
    marca: Mapped[str | None] = mapped_column(String(40))
    modelo: Mapped[str | None] = mapped_column(String(60))
    anio: Mapped[int | None] = mapped_column(Integer)
    color: Mapped[str | None] = mapped_column(String(30))
    bastidor: Mapped[str | None] = mapped_column(String(40))
    cartrack_id: Mapped[str | None] = mapped_column(String(40))
    itv: Mapped[date | None] = mapped_column(Date)
    seguro: Mapped[date | None] = mapped_column(Date)
    tacografo: Mapped[date | None] = mapped_column(Date)
    tarjeta_transporte: Mapped[date | None] = mapped_column(Date)
    remolque_de_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("vehiculos.id", ondelete="SET NULL"))   # góndola: cabeza tractora a la que va enganchada
    notas: Mapped[str | None] = mapped_column(Text)
    activo: Mapped[bool] = mapped_column(Boolean, default=True)


class Cliente(Base):
    __tablename__ = "clientes"
    id: Mapped[uuid.UUID] = _uuid()
    nombre: Mapped[str] = mapped_column(String(160))
    cif: Mapped[str | None] = mapped_column(String(12))
    direccion: Mapped[str | None] = mapped_column(String(200))
    poblacion: Mapped[str | None] = mapped_column(String(80))
    cp: Mapped[str | None] = mapped_column(String(5))
    telefono: Mapped[str | None] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(160))
    contacto: Mapped[str | None] = mapped_column(String(120))
    tarifa_servicio: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    tarifa_km: Mapped[float] = mapped_column(Numeric(10, 3), default=0)
    tarifa_hora: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    dias_pago: Mapped[int] = mapped_column(Integer, default=30)
    notas: Mapped[str | None] = mapped_column(Text)
    activo: Mapped[bool] = mapped_column(Boolean, default=True)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Jornada(Base):
    """Jornada de un conductor con un camión. El id lo genera el móvil para poder crearla sin cobertura."""
    __tablename__ = "jornadas"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    usuario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id"))
    vehiculo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("vehiculos.id"))
    fecha: Mapped[date] = mapped_column(Date)
    inicio: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    km_inicio: Mapped[int] = mapped_column(Integer)
    fin: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    km_fin: Mapped[int | None] = mapped_column(Integer)
    gasoil: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    peajes: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    observaciones: Mapped[str | None] = mapped_column(Text)
    recibido_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (CheckConstraint("km_fin IS NULL OR km_fin >= km_inicio", name="km_fin_mayor"),)


class Fichaje(Base):
    """Registro de jornada (art. 34.9 ET). Solo inserciones: un trigger impide modificar o borrar filas.
    Las anulaciones son filas nuevas de tipo 'anulacion' que apuntan a la fila anulada."""
    __tablename__ = "fichajes"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    usuario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id"))
    tipo: Mapped[str] = mapped_column(String(12))
    fecha: Mapped[date] = mapped_column(Date)                                 # día local del fichaje
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True))             # hora del fichaje (móvil o corrección)
    recibido_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())  # hora del servidor
    origen: Mapped[str] = mapped_column(String(12))                           # app | correccion | anulacion
    creado_por: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id"))
    motivo: Mapped[str | None] = mapped_column(Text)
    anula_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("fichajes.id"))
    __table_args__ = (
        CheckConstraint("tipo IN ('entrada','pausa','reanudar','salida','anulacion')", name="tipo_valido"),
        CheckConstraint("origen IN ('app','correccion','anulacion')", name="origen_valido"),
        CheckConstraint("(tipo = 'anulacion') = (anula_id IS NOT NULL)", name="anulacion_coherente"),
        CheckConstraint("origen = 'app' OR motivo IS NOT NULL", name="motivo_obligatorio"),
    )


class FirmaRegistro(Base):
    """Conformidad del trabajador con su registro de jornada mensual."""
    __tablename__ = "firmas_registro"
    usuario_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id"), primary_key=True)
    mes: Mapped[str] = mapped_column(String(7), primary_key=True)             # AAAA-MM
    firma_png: Mapped[bytes] = mapped_column(LargeBinary)
    firmado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ── Fase 2 ───────────────────────────────────────────────────────────────
TIPOS_SERVICIO = ("entrega", "recogida", "traslado")


class Empresa(Base):
    """Datos fiscales y de contacto (una sola fila, id = 1)."""
    __tablename__ = "empresa"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    nombre_comercial: Mapped[str] = mapped_column(String(120), default="Grúas Aro")
    titular: Mapped[str | None] = mapped_column(String(160))
    nif: Mapped[str | None] = mapped_column(String(12))
    direccion: Mapped[str | None] = mapped_column(String(200))
    apartado: Mapped[str | None] = mapped_column(String(120))
    telefono: Mapped[str | None] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(160))
    iva_pct: Mapped[float] = mapped_column(Numeric(5, 2), default=21)
    retencion_pct: Mapped[float] = mapped_column(Numeric(5, 2), default=0)
    fichajes_activo: Mapped[bool] = mapped_column(Boolean, default=False)   # registro de jornada encendido o apagado
    logo: Mapped[bytes | None] = mapped_column(LargeBinary)
    logo_tipo: Mapped[str | None] = mapped_column(String(40))
    __table_args__ = (CheckConstraint("id = 1", name="una_sola_empresa"),)


class Porte(Base):
    """Trabajo asignado por el encargado en la agenda."""
    __tablename__ = "portes"
    id: Mapped[uuid.UUID] = _uuid()
    fecha: Mapped[date] = mapped_column(Date)
    hora: Mapped[str | None] = mapped_column(String(5))
    conductor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id"))
    vehiculo_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("vehiculos.id"))
    cliente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clientes.id"))
    tipo: Mapped[str] = mapped_column(String(12))
    maquina: Mapped[str | None] = mapped_column(String(160))
    ctr: Mapped[str | None] = mapped_column(String(20))
    maq: Mapped[str | None] = mapped_column(String(20))
    origen: Mapped[str | None] = mapped_column(String(200))
    destino: Mapped[str | None] = mapped_column(String(200))
    importe: Mapped[float | None] = mapped_column(Numeric(10, 2))
    concepto: Mapped[str | None] = mapped_column(Text)                         # texto para el albarán; vacío = automático
    chasis: Mapped[str | None] = mapped_column(String(40))                     # nº de chasis / serie de la máquina
    notas: Mapped[str | None] = mapped_column(Text)
    estado: Mapped[str] = mapped_column(String(12), default="pendiente")
    inicio: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    albaran_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    deca_numero: Mapped[str | None] = mapped_column(String(60))
    deca_url: Mapped[str | None] = mapped_column(String(300))
    deca_emitido_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deca_simulado: Mapped[bool] = mapped_column(Boolean, default=False)
    creado_por: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id"))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (
        CheckConstraint("tipo IN ('entrega','recogida','traslado')", name="porte_tipo"),
        CheckConstraint("estado IN ('pendiente','encurso','hecho','anulado')", name="porte_estado"),
    )


class Albaran(Base):
    """Albarán digital de un servicio. El id lo genera el móvil para poder crearlo sin cobertura."""
    __tablename__ = "albaranes"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    numero: Mapped[int] = mapped_column(Integer, unique=True, server_default=text("nextval('albaran_numero_seq')"))  # correlativo
    fecha: Mapped[date] = mapped_column(Date)
    hora: Mapped[str | None] = mapped_column(String(5))
    conductor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id"))
    vehiculo_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("vehiculos.id"))
    jornada_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("jornadas.id"))
    porte_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("portes.id"))
    cliente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clientes.id"))
    tipo: Mapped[str] = mapped_column(String(12))
    maquina: Mapped[str | None] = mapped_column(String(160))
    ctr: Mapped[str | None] = mapped_column(String(20))
    maq: Mapped[str | None] = mapped_column(String(20))
    origen: Mapped[str | None] = mapped_column(String(200))
    destino: Mapped[str | None] = mapped_column(String(200))
    concepto: Mapped[str | None] = mapped_column(Text)                         # lo que pone en el albarán; vacío = automático
    chasis: Mapped[str | None] = mapped_column(String(40))                     # nº de chasis / serie de la máquina
    km: Mapped[float] = mapped_column(Numeric(8, 1), default=0)
    horas_espera: Mapped[float] = mapped_column(Numeric(6, 2), default=0)
    importe: Mapped[float] = mapped_column(Numeric(10, 2))                    # fijado al crear el albarán
    importe_manual: Mapped[bool] = mapped_column(Boolean, default=False)
    receptor: Mapped[str | None] = mapped_column(String(120))
    receptor_dni: Mapped[str | None] = mapped_column(String(15))
    observaciones: Mapped[str | None] = mapped_column(Text)
    firma: Mapped[str | None] = mapped_column(String(200))                    # ruta del PNG en disco
    fotos: Mapped[list[str]] = mapped_column(ARRAY(String(200)), default=list)
    factura_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("facturas.id"))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))      # hora del móvil
    recibido_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (CheckConstraint("tipo IN ('entrega','recogida','traslado')", name="albaran_tipo"),)


class SerieFactura(Base):
    __tablename__ = "series_factura"
    anio: Mapped[int] = mapped_column(Integer, primary_key=True)
    ultimo: Mapped[int] = mapped_column(Integer, default=0)


class Factura(Base):
    """Factura emitida. Inalterable salvo el estado de cobro (trigger en la BD)."""
    __tablename__ = "facturas"
    id: Mapped[uuid.UUID] = _uuid()
    anio: Mapped[int] = mapped_column(Integer)
    numero: Mapped[int] = mapped_column(Integer)
    codigo: Mapped[str] = mapped_column(String(20), unique=True)              # 2026-0001 / R2026-0001
    rectificativa: Mapped[bool] = mapped_column(Boolean, default=False)
    rectifica_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("facturas.id"))
    motivo: Mapped[str | None] = mapped_column(Text)
    fecha: Mapped[date] = mapped_column(Date)
    cliente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("clientes.id"))
    cliente: Mapped[dict] = mapped_column(JSONB)                              # copia de los datos al emitir
    emisor: Mapped[dict] = mapped_column(JSONB)
    lineas: Mapped[list] = mapped_column(JSONB)
    base: Mapped[float] = mapped_column(Numeric(12, 2))
    iva_pct: Mapped[float] = mapped_column(Numeric(5, 2))
    iva: Mapped[float] = mapped_column(Numeric(12, 2))
    ret_pct: Mapped[float] = mapped_column(Numeric(5, 2))
    ret: Mapped[float] = mapped_column(Numeric(12, 2))
    total: Mapped[float] = mapped_column(Numeric(12, 2))
    vencimiento: Mapped[date] = mapped_column(Date)
    estado: Mapped[str] = mapped_column(String(12), default="emitida")
    fecha_cobro: Mapped[date | None] = mapped_column(Date)
    creado_por: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id"))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    __table_args__ = (CheckConstraint("estado IN ('emitida','cobrada','rectificada')", name="factura_estado"),)


CATEGORIAS_GASTO = ("Gasoil", "AdBlue", "Taller y reparaciones", "Neumáticos", "Recambios", "Peajes", "ITV", "Seguro",
                    "Tacógrafo", "Lavado", "Dietas", "Impuestos y tasas", "Otros")


class Gasto(Base):
    __tablename__ = "gastos"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    fecha: Mapped[date] = mapped_column(Date)
    categoria: Mapped[str] = mapped_column(String(40))
    total: Mapped[float] = mapped_column(Numeric(10, 2))
    iva_pct: Mapped[float] = mapped_column(Numeric(5, 2), default=21)
    vehiculo_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("vehiculos.id"))
    conductor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuarios.id"))
    proveedor: Mapped[str | None] = mapped_column(String(160))
    num_factura: Mapped[str | None] = mapped_column(String(60))
    pago: Mapped[str | None] = mapped_column(String(20))
    notas: Mapped[str | None] = mapped_column(Text)
    foto: Mapped[str | None] = mapped_column(String(200))
    creado_por: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuarios.id"))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
