"""Las pruebas usan un PostgreSQL real (los triggers del registro de jornada son de PostgreSQL).

    TEST_DATABASE_ADMIN_URL=postgresql+psycopg://postgres@localhost:5432/postgres pytest -q

Se crea una base de datos temporal, se aplican las migraciones y se borra al terminar.
"""
from __future__ import annotations

import os
import subprocess
import sys
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, make_url, text

ADMIN = os.environ.get("TEST_DATABASE_ADMIN_URL", "postgresql+psycopg://postgres@localhost:5432/postgres")
NOMBRE = f"gruasaro_test_{uuid.uuid4().hex[:8]}"
URL = make_url(ADMIN).set(database=NOMBRE).render_as_string(hide_password=False)

os.environ["DATABASE_URL"] = URL
os.environ.setdefault("JWT_SECRET", "prueba-" + "x" * 40)
import tempfile
os.environ["DATOS_DIR"] = tempfile.mkdtemp(prefix="gruasaro-datos-")

RAIZ = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session", autouse=True)
def base_de_datos():
    admin = create_engine(ADMIN, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'CREATE DATABASE "{NOMBRE}"'))
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=RAIZ, check=True,
                   env={**os.environ, "DATABASE_URL": URL})
    # En los tests, el registro de jornada está encendido (en la empresa viene apagado por defecto)
    with create_engine(URL.replace("postgresql+psycopg", "postgresql+psycopg")).begin() as c:
        c.execute(text("UPDATE empresa SET fichajes_activo = true"))
    yield
    from app import db as appdb
    if appdb._engine is not None:
        appdb._engine.dispose()
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{NOMBRE}" WITH (FORCE)'))


@pytest.fixture
def client():
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c


def _crear_usuario(usuario: str, roles: list[str], pw: str = "clave-segura-1") -> uuid.UUID:
    from app.db import engine, get_db
    from app.models import Usuario
    from app.security import hash_password
    engine()
    db = next(get_db())
    u = Usuario(usuario=usuario, nombre=usuario.capitalize(), roles=roles, password_hash=hash_password(pw),
                debe_cambiar_password=False)
    db.add(u); db.commit()
    return u.id


@pytest.fixture
def crear_usuario():
    return _crear_usuario


@pytest.fixture
def login(client):
    def _login(usuario: str, pw: str = "clave-segura-1") -> dict:
        r = client.post("/api/auth/login", json={"usuario": usuario, "password": pw})
        assert r.status_code == 200, r.text
        return {"Authorization": "Bearer " + r.json()["token"]}
    return _login
