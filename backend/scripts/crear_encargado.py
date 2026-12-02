"""Crea el primer usuario encargado. Uso (en el servidor):

    docker compose exec backend python -m scripts.crear_encargado

Pide los datos por teclado; la contraseña no se muestra ni queda en el historial.
"""
from __future__ import annotations

import getpass
import sys

from sqlalchemy import select

from app.db import engine, get_db
from app.models import Usuario
from app.security import hash_password, password_valida


def main() -> int:
    engine()
    db = next(get_db())
    usuario = input("Nombre de acceso (ej. antonio): ").strip().lower()
    nombre = input("Nombre completo: ").strip()
    if not usuario or not nombre:
        print("Faltan datos"); return 1
    if db.scalar(select(Usuario).where(Usuario.usuario == usuario)):
        print("Ese usuario ya existe"); return 1
    pw = getpass.getpass("Contraseña: ")
    if motivo := password_valida(pw):
        print(motivo); return 1
    if getpass.getpass("Repite la contraseña: ") != pw:
        print("No coinciden"); return 1
    db.add(Usuario(usuario=usuario, nombre=nombre, roles=["encargado", "conductor"],
                   password_hash=hash_password(pw), debe_cambiar_password=False))
    db.commit()
    print(f"Encargado «{usuario}» creado. Ya puede entrar en la app.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
