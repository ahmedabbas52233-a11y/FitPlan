"""daily reminders, confirmed emails and one table for emailed links"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("email_verified", sa.Boolean(), server_default=sa.text("false"), nullable=False))
    op.add_column("users", sa.Column("reminder_hour", sa.SmallInteger(), nullable=True))
    op.add_column("users", sa.Column("timezone", sa.String(64), server_default="UTC", nullable=False))
    op.add_column("users", sa.Column("reminded_on", sa.Date(), nullable=True))
    op.create_check_constraint("ck_users_reminder_hour", "users", "reminder_hour BETWEEN 0 AND 23")

    # Reset links live for an hour, so they are dropped rather than moved.
    op.drop_table("password_resets")
    op.create_table(
        "email_tokens",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("purpose", sa.String(10), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("purpose IN ('reset', 'confirm')", name="ck_email_tokens_purpose"),
    )


def downgrade() -> None:
    op.drop_table("email_tokens")
    op.create_table(
        "password_resets",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.drop_constraint("ck_users_reminder_hour", "users")
    for column in ("reminded_on", "timezone", "reminder_hour", "email_verified"):
        op.drop_column("users", column)
