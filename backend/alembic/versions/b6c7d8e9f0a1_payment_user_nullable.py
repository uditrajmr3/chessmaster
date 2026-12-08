"""payment_user_nullable

Allow payments.user_id to be NULL so payment records survive account deletion
(anonymised) for tax / refund purposes.

Revision ID: b6c7d8e9f0a1
Revises: a5b6c7d8e9f0
Create Date: 2026-12-08 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import fastapi_users_db_sqlalchemy

revision: str = 'b6c7d8e9f0a1'
down_revision: Union[str, Sequence[str], None] = 'a5b6c7d8e9f0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('payments') as batch:
        batch.alter_column(
            'user_id',
            existing_type=fastapi_users_db_sqlalchemy.generics.GUID(),
            nullable=True,
        )


def downgrade() -> None:
    with op.batch_alter_table('payments') as batch:
        batch.alter_column(
            'user_id',
            existing_type=fastapi_users_db_sqlalchemy.generics.GUID(),
            nullable=False,
        )
