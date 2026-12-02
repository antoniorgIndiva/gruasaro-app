from __future__ import annotations

from fastapi import FastAPI
from sqlalchemy import text

from .db import engine
from .routers import auth, fichajes, jornadas, maestros, usuarios

app = FastAPI(title="Grúas Aro", version="0.1.0", docs_url=None, redoc_url=None, openapi_url=None)

for r in (auth.router, usuarios.router, maestros.router, jornadas.router, fichajes.router):
    app.include_router(r)


@app.get("/api/salud")
def salud():
    with engine().connect() as c:
        c.execute(text("SELECT 1"))
    return {"ok": True}
