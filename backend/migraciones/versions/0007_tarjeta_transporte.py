"""Caducidad de la tarjeta de transporte de cada vehículo

Revision ID: 0007
Revises: 0006
"""
from alembic import op
import sqlalchemy as sa

revision = '0007'
down_revision = '0006'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('vehiculos', sa.Column('tarjeta_transporte', sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column('vehiculos', 'tarjeta_transporte')
