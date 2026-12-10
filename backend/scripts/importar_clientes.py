"""Importa clientes reales desde un JSON (lista de {nombre, cif, direccion, poblacion, cp, ncli}).

    python -m scripts.importar_clientes /ruta/clientes.json

Si ya existe un cliente con el mismo CIF lo actualiza; si no, lo crea. No toca portes ni facturas.
"""
import json
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import engine
from app.models import Cliente


def main(ruta: str) -> None:
    datos = json.load(open(ruta, encoding="utf-8"))
    nuevos = actualizados = 0
    with Session(engine()) as db:
        for d in datos:
            cif = (d.get("cif") or "").strip().upper() or None
            c = db.scalar(select(Cliente).where(Cliente.cif == cif)) if cif else None
            if c is None:
                c = Cliente(dias_pago=30); db.add(c); nuevos += 1
            else:
                actualizados += 1
            c.nombre = d["nombre"].strip()
            c.cif = cif
            c.direccion = d.get("direccion")
            c.poblacion = d.get("poblacion")
            c.cp = d.get("cp")
            c.activo = True
            if d.get("ncli"):
                c.notas = f"Nº de cliente: {d['ncli']}"
        db.commit()
    print(f"Clientes: {nuevos} nuevos, {actualizados} actualizados")


if __name__ == "__main__":
    main(sys.argv[1])
