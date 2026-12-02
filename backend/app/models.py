"""Modelo de datos. Las tablas se crean con las migraciones de Alembic."""
from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import (ARRAY, Boolean, CheckConstraint, Date, DateTime, ForeignKey, Integer, LargeBinary, Numeric,
                        String, Text, func)
from sqlalchemy.dialects.postgresql import UUID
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
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Vehiculo(Base):
    __tablename__ = "vehiculos"
    id: Mapped[uuid.UUID] = _uuid()
    nombre: Mapped[str] = mapped_column(String(80))
    matricula: Mapped[str | None] = mapped_column(String(20), unique=True)
    tipo: Mapped[str | None] = mapped_column(String(40))
    itv: Mapped[date | None] = mapped_column(Date)
    seguro: Mapped[date | None] = mapped_column(Date)
    tacografo: Mapped[date | None] = mapped_column(Date)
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
