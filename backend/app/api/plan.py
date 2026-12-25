from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, contains_eager, joinedload

from ..catalog import MOVEMENTS
from ..config import get_settings
from ..deps import Db, EnsuredUser, MaybeUser, RequiredUser, Today
from ..models import Activity, Entry, User
from ..schemas import CompleteIn, EntryIn, EntryOut, EntryPatch, WeekIn, WelcomeIn
from ..security import now
from ..services.planner import build_week
from ..services.progress import week_start
from .shared import escape_like, favourite_ids, history, options, visible_to, week_payload

router = APIRouter(tags=["plan"])

MAX_PER_DAY = 12


class WeekOut(BaseModel):
    start: date
    today: date
    goal: int
    entries: list[EntryOut]
    done_minutes: int
    planned_minutes: int
    percent: int
    headline: str
    detail: str
    streak: int
    last_week_minutes: int


class ChangedWeek(BaseModel):
    added: int
    week: WeekOut


def check_day(day: date, today: date) -> None:
    if not today - timedelta(days=366) <= day <= today + timedelta(days=366):
        raise HTTPException(422, "Choose a day within a year of today.")


def check_room(db: Session, user: User, day: date) -> None:
    count = db.scalar(select(func.count()).select_from(Entry).where(Entry.user_id == user.id, Entry.planned_date == day))
    if count >= MAX_PER_DAY:
        raise HTTPException(409, f"{day:%A} already has {MAX_PER_DAY} sessions. Pick another day.")


def own_entry(db: Session, user: User, entry_id: int) -> Entry:
    entry = db.scalar(
        select(Entry).options(joinedload(Entry.activity)).where(Entry.id == entry_id, Entry.user_id == user.id)
    )
    if entry is None:
        raise HTTPException(404, "That session isn't in your plan.")
    return entry


@router.get("/week", response_model=WeekOut)
def get_week(db: Db, user: MaybeUser, today: Today, start: Annotated[date | None, Query()] = None):
    if start:
        check_day(start, today)
    goal = user.weekly_goal if user else get_settings().default_weekly_goal
    return week_payload(db, user, week_start(start or today), today, goal)


@router.get("/entries/{entry_id}", response_model=EntryOut)
def get_entry(entry_id: int, db: Db, user: RequiredUser):
    return own_entry(db, user, entry_id)


@router.post("/entries", response_model=list[EntryOut], status_code=201)
def add_entry(body: EntryIn, db: Db, user: EnsuredUser, today: Today):
    activity = db.scalar(
        select(Activity).where(Activity.id == body.activity_id, visible_to(user), ~Activity.is_archived)
    )
    if activity is None:
        raise HTTPException(404, "That activity no longer exists.")
    entries = []
    for week in range(body.repeat_weeks):
        day = body.planned_date + timedelta(weeks=week)
        check_day(day, today)
        check_room(db, user, day)
        entries.append(
            Entry(user_id=user.id, activity=activity, planned_date=day, minutes=body.minutes or activity.minutes, note=body.note)
        )
    db.add_all(entries)
    db.commit()
    return entries


@router.patch("/entries/{entry_id}", response_model=EntryOut)
def update_entry(entry_id: int, body: EntryPatch, db: Db, user: RequiredUser, today: Today):
    entry = own_entry(db, user, entry_id)
    changes = body.model_dump(exclude_unset=True)
    # Effort may be cleared with null; the other fields may not.
    changes = {k: v for k, v in changes.items() if v is not None or k == "effort"}

    day = changes.get("planned_date", entry.planned_date)
    status = changes.get("status", entry.status)
    if status == "done" and day > today:
        raise HTTPException(422, "This session is on a later day. Move it to today to mark it done.")
    if day != entry.planned_date:
        check_day(day, today)
        check_room(db, user, day)

    for key, value in changes.items():
        setattr(entry, key, value)
    if status == "done":
        entry.done_at = entry.done_at or now()
    else:
        entry.done_at = entry.effort = None
    db.commit()
    return entry


@router.post("/entries/{entry_id}/complete", response_model=EntryOut)
def complete_entry(entry_id: int, body: CompleteIn, db: Db, user: RequiredUser, today: Today):
    """Finish a guided session. Done early means done today."""
    entry = own_entry(db, user, entry_id)
    entry.status, entry.done_at = "done", now()
    entry.minutes, entry.effort = body.minutes, body.effort
    if body.note is not None:
        entry.note = body.note
    entry.planned_date = min(entry.planned_date, today)
    db.commit()
    return entry


@router.delete("/entries/{entry_id}", status_code=204)
def delete_entry(entry_id: int, db: Db, user: RequiredUser):
    db.delete(own_entry(db, user, entry_id))
    db.commit()


@router.post("/week/copy-last", response_model=ChangedWeek)
def copy_last_week(body: WeekIn, db: Db, user: RequiredUser, today: Today):
    """Repeat last week. Sessions already there are left alone, so it is safe to press twice."""
    check_day(body.week, today)
    start = week_start(body.week)
    week = timedelta(days=7)
    current = db.scalars(
        select(Entry).where(Entry.user_id == user.id, Entry.planned_date.between(start, start + timedelta(days=6)))
    )
    taken = {(e.activity_id, e.planned_date) for e in current}
    previous = db.scalars(
        select(Entry)
        .join(Activity)
        .where(
            Entry.user_id == user.id, ~Activity.is_archived,
            Entry.planned_date.between(start - week, start - timedelta(days=1)),
        )
        .order_by(Entry.planned_date, Entry.id)
    )
    added = 0
    for old in previous:
        key = (old.activity_id, old.planned_date + week)
        if key in taken:
            continue
        taken.add(key)
        db.add(Entry(user_id=user.id, activity_id=old.activity_id, planned_date=key[1], minutes=old.minutes))
        added += 1
    db.commit()
    return {"added": added, "week": week_payload(db, user, start, today, user.weekly_goal)}


def fill_week(db: Session, user: User, start: date, today: date) -> int:
    """Add sessions that close the gap to the goal. The caller commits."""
    # The day before and after the week matter too, for the rest-day rule.
    nearby = db.scalars(
        select(Entry)
        .options(joinedload(Entry.activity))
        .where(
            Entry.user_id == user.id, Entry.status != "skipped",
            Entry.planned_date.between(start - timedelta(days=1), start + timedelta(days=7)),
        )
    ).all()
    planned: dict[date, int] = {}
    for entry in nearby:
        if start <= entry.planned_date < start + timedelta(days=7):
            planned[entry.planned_date] = planned.get(entry.planned_date, 0) + entry.minutes
    hard = {e.planned_date for e in nearby if e.activity.intensity == "high"}

    picks = build_week(
        options(db, user), history(db, user, today), favourite_ids(db, user), start, today, user.weekly_goal, planned, hard
    )
    db.add_all(Entry(user_id=user.id, activity_id=p.activity_id, planned_date=p.day, minutes=p.minutes) for p in picks)
    return len(picks)


def check_week_is_open(day: date, today: date) -> date:
    check_day(day, today)
    start = week_start(day)
    if start + timedelta(days=6) < today:
        raise HTTPException(422, "That week is over. Choose this week or a later one.")
    return start


@router.post("/week/auto-plan", response_model=ChangedWeek)
def auto_plan(body: WeekIn, db: Db, user: EnsuredUser, today: Today):
    start = check_week_is_open(body.week, today)
    if not options(db, user):
        raise HTTPException(409, "Your library is empty. Build an activity first, then plan your week.")
    added = fill_week(db, user, start, today)
    db.commit()
    return {"added": added, "week": week_payload(db, user, start, today, user.weekly_goal)}


PACE = {"easy": 0.7, "steady": 1.0, "strong": 1.25}


@router.post("/welcome", response_model=ChangedWeek)
def welcome(body: WelcomeIn, db: Db, user: EnsuredUser, today: Today):
    """First-time setup in one step: a goal, a starter library and a planned week."""
    start = check_week_is_open(body.week, today)
    user.weekly_goal = body.weekly_goal
    own = set(db.scalars(select(Activity.movement).where(Activity.owner_id == user.id, ~Activity.is_archived)))
    for key in dict.fromkeys(body.movements):
        if key in own:
            continue  # running the setup again never makes duplicates
        movement = MOVEMENTS[key]
        minutes = max(5, round(movement["minutes"] * PACE[body.pace] / 5) * 5)
        db.add(
            Activity(
                owner_id=user.id, title=movement["name"], description="", discipline=movement["discipline"],
                movement=key, intensity=movement["intensity"], minutes=minutes,
            )
        )
    db.flush()
    added = fill_week(db, user, start, today)
    db.commit()
    return {"added": added, "week": week_payload(db, user, start, today, user.weekly_goal)}


# ---- diary ----
@router.get("/diary", response_model=list[EntryOut])
def diary(
    db: Db, user: MaybeUser, today: Today,
    month: Annotated[date | None, Query()] = None,
    q: Annotated[str, Query(max_length=80)] = "",
):
    """One month of sessions, or, with `q`, the latest 50 whose note or activity matches."""
    if user is None:
        return []
    query = select(Entry).join(Entry.activity).options(contains_eager(Entry.activity)).where(Entry.user_id == user.id)
    if q.strip():
        for word in q.split()[:6]:
            like = f"%{escape_like(word)}%"
            query = query.where(or_(Entry.note.ilike(like), Activity.title.ilike(like)))
        past = query.where(Entry.planned_date <= today)
        return db.scalars(past.order_by(Entry.planned_date.desc(), Entry.id.desc()).limit(50)).all()
    first = (month or today).replace(day=1)
    # Never step past year 9999, the last one a date can hold.
    after = date(first.year + first.month // 12, first.month % 12 + 1, 1) if first.year < 9999 else date.max
    return db.scalars(
        query.where(Entry.planned_date >= first, Entry.planned_date < after).order_by(Entry.planned_date, Entry.id)
    ).all()
