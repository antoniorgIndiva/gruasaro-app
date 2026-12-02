"""Ficha del camión: marca, modelo, año, color, bastidor e id de Cartrack

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa

revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('vehiculos', sa.Column('marca', sa.String(40), nullable=True))
    op.add_column('vehiculos', sa.Column('modelo', sa.String(60), nullable=True))
    op.add_column('vehiculos', sa.Column('anio', sa.Integer(), nullable=True))
    op.add_column('vehiculos', sa.Column('color', sa.String(30), nullable=True))
    op.add_column('vehiculos', sa.Column('bastidor', sa.String(40), nullable=True))
    op.add_column('vehiculos', sa.Column('cartrack_id', sa.String(40), nullable=True))


def downgrade() -> None:
    for c in ('cartrack_id', 'bastidor', 'color', 'anio', 'modelo', 'marca'):
        op.drop_column('vehiculos', c)
