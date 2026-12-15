"""Góndola o semirremolque: a qué cabeza tractora va enganchado

Revision ID: 0009
Revises: 0008
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0009'
down_revision = '0008'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('vehiculos', sa.Column('remolque_de_id', postgresql.UUID(as_uuid=True),
                                         sa.ForeignKey('vehiculos.id', ondelete='SET NULL'), nullable=True))


def downgrade() -> None:
    op.drop_column('vehiculos', 'remolque_de_id')
