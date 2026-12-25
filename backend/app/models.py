from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .catalog import DISCIPLINES, INTENSITIES, MOVEMENTS, STATUSES
from .db import Base


def one_of(column: str, values) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        # A guest has no email; a member always has one, unique whatever the letter case.
        CheckConstraint("is_guest OR (email IS NOT NULL AND password_hash IS NOT NULL)", name="ck_users_member_has_login"),
        CheckConstraint("weekly_goal BETWEEN 10 AND 2000", name="ck_users_goal"),
        CheckConstraint("role IN ('member', 'admin')", name="ck_users_role"),
        CheckConstraint("reminder_hour BETWEEN 0 AND 23", name="ck_users_reminder_hour"),
        Index("uq_users_email_lower", text("lower(email)"), unique=True),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    email: Mapped[str | None] = mapped_column(String(254))
    name: Mapped[str] = mapped_column(String(80), default="Guest")
    password_hash: Mapped[str | None] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(10), default="member")
    is_guest: Mapped[bool] = mapped_column(Boolean, default=True)
    is_disabled: Mapped[bool] = mapped_column(Boolean, default=False)
    weekly_goal: Mapped[int] = mapped_column(Integer, default=150)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    # Local hour of the daily reminder; NULL means no reminders.
    reminder_hour: Mapped[int | None] = mapped_column(SmallInteger)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC", server_default="UTC")
    reminded_on: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LoginSession(Base):
    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)

    user: Mapped[User] = relationship()


class EmailToken(Base):
    """A single-use link sent by email: to choose a new password, or to confirm the address."""

    __tablename__ = "email_tokens"
    __table_args__ = (CheckConstraint("purpose IN ('reset', 'confirm')", name="ck_email_tokens_purpose"),)

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    purpose: Mapped[str] = mapped_column(String(10))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Attempt(Base):
    """One counted try at a throttled action. `bucket` is a hash, never an address."""

    __tablename__ = "attempts"
    __table_args__ = (Index("ix_attempts_bucket_at", "bucket", "at"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    bucket: Mapped[str] = mapped_column(String(64))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Activity(Base):
    __tablename__ = "activities"
    __table_args__ = (
        CheckConstraint(one_of("discipline", DISCIPLINES), name="ck_activities_discipline"),
        CheckConstraint(one_of("movement", MOVEMENTS), name="ck_activities_movement"),
        CheckConstraint(one_of("intensity", INTENSITIES), name="ck_activities_intensity"),
        CheckConstraint("minutes BETWEEN 1 AND 600", name="ck_activities_minutes"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    # NULL owner = shared library, managed by admins. Otherwise private to its owner.
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    discipline: Mapped[str] = mapped_column(String(20))
    movement: Mapped[str] = mapped_column(String(20))
    intensity: Mapped[str] = mapped_column(String(10))
    minutes: Mapped[int] = mapped_column(Integer)
    # Removed activities that people already planned are archived, so diaries stay complete.
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Favourite(Base):
    __tablename__ = "favourites"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    activity_id: Mapped[int] = mapped_column(ForeignKey("activities.id", ondelete="CASCADE"), primary_key=True)


class Entry(Base):
    """One planned session in somebody's week."""

    __tablename__ = "entries"
    __table_args__ = (
        CheckConstraint(one_of("status", STATUSES), name="ck_entries_status"),
        CheckConstraint("minutes BETWEEN 1 AND 600", name="ck_entries_minutes"),
        CheckConstraint("effort BETWEEN 1 AND 5", name="ck_entries_effort"),
        Index("ix_entries_user_date", "user_id", "planned_date"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    activity_id: Mapped[int] = mapped_column(ForeignKey("activities.id", ondelete="CASCADE"), index=True)
    planned_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(10), default="planned")
    minutes: Mapped[int] = mapped_column(Integer)
    effort: Mapped[int | None] = mapped_column(SmallInteger)
    note: Mapped[str] = mapped_column(String(500), default="")
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    activity: Mapped[Activity] = relationship()


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    action: Mapped[str] = mapped_column(String(40))
    detail: Mapped[str] = mapped_column(String(200), default="")
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)

    actor: Mapped[User | None] = relationship()
