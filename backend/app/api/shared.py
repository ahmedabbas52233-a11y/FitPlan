"""Queries used by more than one router."""

from datetime import date, timedelta

from sqlalchemy import ColumnElement, func, or_, select
from sqlalchemy.orm import Session

from ..models import Activity, Entry, Favourite, User
from ..services.planner import DoneSession, Option, Taste, learn_taste
from ..services.progress import current_streak, goal_percent, headline


def escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def visible_to(user: User | None) -> ColumnElement[bool]:
    shared = Activity.owner_id.is_(None)
    return or_(shared, Activity.owner_id == user.id) if user else shared


def favourite_ids(db: Session, user: User | None) -> set[int]:
    if user is None:
        return set()
    return set(db.scalars(select(Favourite.activity_id).where(Favourite.user_id == user.id)))


def options(db: Session, user: User | None) -> list[Option]:
    rows = db.execute(
        select(Activity.id, Activity.discipline, Activity.intensity, Activity.minutes)
        .where(visible_to(user), ~Activity.is_archived)
        .order_by(Activity.id)
    )
    return [Option(*row) for row in rows]


def history(db: Session, user: User | None, today: date, days: int = 90) -> Taste:
    if user is None:
        return Taste()
    rows = db.execute(
        select(Entry.activity_id, Activity.discipline, Activity.intensity, Entry.planned_date)
        .join(Activity)
        .where(Entry.user_id == user.id, Entry.status == "done", Entry.planned_date >= today - timedelta(days=days))
    )
    return learn_taste([DoneSession(*row) for row in rows])


def done_days(db: Session, user: User | None) -> set[date]:
    if user is None:
        return set()
    return set(
        db.scalars(select(Entry.planned_date).where(Entry.user_id == user.id, Entry.status == "done").distinct())
    )


def done_minutes(db: Session, user: User | None, start: date) -> int:
    if user is None:
        return 0
    return db.scalar(
        select(func.coalesce(func.sum(Entry.minutes), 0)).where(
            Entry.user_id == user.id, Entry.status == "done",
            Entry.planned_date.between(start, start + timedelta(days=6)),
        )
    )


def week_payload(db: Session, user: User | None, start: date, today: date, goal: int) -> dict:
    """Everything the plan page draws, computed in one place for reads and writes."""
    entries: list[Entry] = []
    if user:
        entries = list(
            db.scalars(
                select(Entry)
                .where(Entry.user_id == user.id, Entry.planned_date.between(start, start + timedelta(days=6)))
                .order_by(Entry.planned_date, Entry.id)
            )
        )
    done = sum(e.minutes for e in entries if e.status == "done")
    planned = sum(e.minutes for e in entries if e.status != "skipped")
    percent = goal_percent(done, goal)
    title, detail = headline(percent, len(entries))
    return {
        "start": start,
        "today": today,
        "goal": goal,
        "entries": entries,
        "done_minutes": done,
        "planned_minutes": planned,
        "percent": percent,
        "headline": title,
        "detail": detail,
        "streak": current_streak(done_days(db, user), today),
        "last_week_minutes": done_minutes(db, user, start - timedelta(days=7)),
    }
