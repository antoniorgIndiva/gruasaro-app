"""Nº de chasis de la máquina en portes y albaranes (columna de la factura)

Revision ID: 0006
Revises: 0005
"""
from alembic import op
import sqlalchemy as sa

revision = '0006'
down_revision = '0005'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('portes', sa.Column('chasis', sa.String(40), nullable=True))
    op.add_column('albaranes', sa.Column('chasis', sa.String(40), nullable=True))


def downgrade() -> None:
    op.drop_column('albaranes', 'chasis')
    op.drop_column('portes', 'chasis')
