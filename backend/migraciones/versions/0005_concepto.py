"""Concepto escrito a mano en el porte y en el albarán (si está vacío se compone solo)

Revision ID: 0005
Revises: 0004
"""
from alembic import op
import sqlalchemy as sa

revision = '0005'
down_revision = '0004'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('portes', sa.Column('concepto', sa.Text(), nullable=True))
    op.add_column('albaranes', sa.Column('concepto', sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column('albaranes', 'concepto')
    op.drop_column('portes', 'concepto')
