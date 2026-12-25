"""One email on the mornings (or evenings) that have something planned."""

from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from ..config import get_settings
from ..models import Entry, User
from .mailer import send_mail

GRACE_HOURS = 3  # schedulers run late; a reminder much later than asked is noise


def is_due(user: User, now: datetime) -> bool:
    if user.reminder_hour is None:
        return False
    local = now.astimezone(ZoneInfo(user.timezone))
    return user.reminded_on != local.date() and user.reminder_hour <= local.hour <= user.reminder_hour + GRACE_HOURS


def write_reminder(user: User, entries: list[Entry]) -> tuple[str, str]:
    minutes = sum(e.minutes for e in entries)
    subject = f"Today: {entries[0].activity.title}" + (f" and {len(entries) - 1} more" if len(entries) > 1 else "")
    lines = "\n".join(f"- {e.activity.title}, {e.minutes} min" for e in entries)
    site = get_settings().app_url.rstrip("/")
    body = (
        f"Hello {user.name},\n\nYou planned {minutes} minutes for today:\n{lines}\n\n"
        f"Start here: {site}/today\n\nToo much today? Move it to another day: {site}/plan\n"
        f"To stop these emails, turn reminders off: {site}/account"
    )
    # A title typed by a person must not be able to add email headers.
    return " ".join(subject.split()), body


def send_due_reminders(db: Session, now: datetime) -> int:
    """Send what is due and return how many. Safe to run as often as you like."""
    sent = 0
    users = db.scalars(
        select(User).where(User.reminder_hour.is_not(None), User.email_verified, ~User.is_disabled, ~User.is_guest)
    ).all()
    for user in users:
        if not is_due(user, now):
            continue
        today = now.astimezone(ZoneInfo(user.timezone)).date()
        entries = db.scalars(
            select(Entry).options(joinedload(Entry.activity))
            .where(Entry.user_id == user.id, Entry.planned_date == today, Entry.status == "planned")
            .order_by(Entry.id)
        ).all()
        if not entries:
            continue
        # Mark first: a crash may lose one email, but never sends the same one twice.
        user.reminded_on = today
        db.commit()
        send_mail(user.email, *write_reminder(user, list(entries)))
        sent += 1
    return sent
