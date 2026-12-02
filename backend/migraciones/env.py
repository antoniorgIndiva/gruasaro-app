import os

from alembic import context
from sqlalchemy import create_engine

from app.db import Base
from app import models  # noqa: F401  (registra las tablas)

target_metadata = Base.metadata


def run_migrations_online() -> None:
    eng = create_engine(os.environ["DATABASE_URL"])
    with eng.connect() as conn:
        context.configure(connection=conn, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


run_migrations_online()
