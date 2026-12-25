import csv
import io
import json
from collections import defaultdict
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Response
from sqlalchemy import func, select
from sqlalchemy.orm import joinedload

from ..catalog import DISCIPLINES
from ..config import get_settings
from ..deps import Db, MaybeUser, RequiredUser, Today
from ..models import Activity, Entry, Favourite, User
from ..security import now
from ..services import progress as rules

router = APIRouter(tags=["progress"])

WEEKS = 12
HEAT_WEEKS = 26


@router.get("/progress")
def get_progress(db: Db, user: MaybeUser, today: Today):
    goal = user.weekly_goal if user else get_settings().default_weekly_goal
    rows = []
    if user:
        rows = db.execute(
            select(
                Entry.planned_date, Entry.status, Activity.discipline,
                func.sum(Entry.minutes), func.count(), func.avg(Entry.effort),
            )
            .join(Activity)
            .where(Entry.user_id == user.id)
            .group_by(Entry.planned_date, Entry.status, Activity.discipline)
        ).all()

    this_week = rules.week_start(today)
    by_week: dict[date, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    by_day: dict[date, int] = defaultdict(int)
    planned_by_day: dict[date, list[dict]] = defaultdict(list)
    mix: dict[str, int] = defaultdict(int)
    sessions = minutes = skipped = 0
    for day, status, discipline, total, count, _ in rows:
        if status == "skipped":
            skipped += count
            continue
        planned_by_day[day].append({"discipline": discipline, "minutes": total, "done": status == "done"})
        if status == "done":
            by_week[rules.week_start(day)][discipline] += total
            by_day[day] += total
            mix[discipline] += total
            sessions += count
            minutes += total

    week_totals = {start: sum(parts.values()) for start, parts in by_week.items()}
    goal_weeks = sum(total >= goal for total in week_totals.values())
    days = set(by_day)
    best = rules.longest_streak(days)

    starts = [this_week - timedelta(weeks=i) for i in range(WEEKS - 1, -1, -1)]
    heat_from = this_week - timedelta(weeks=HEAT_WEEKS - 1)
    return {
        "goal": goal,
        "totals": {
            "sessions": sessions, "minutes": minutes, "skipped": skipped, "goal_weeks": goal_weeks,
            "streak": rules.current_streak(days, today), "best_streak": best,
        },
        "weeks": [
            {
                "start": start,
                "minutes": week_totals.get(start, 0),
                "disciplines": by_week.get(start, {}),
                "days": [planned_by_day.get(start + timedelta(days=i), []) for i in range(7)],
            }
            for start in starts
        ],
        "heat": [
            {"day": heat_from + timedelta(days=i), "minutes": by_day.get(heat_from + timedelta(days=i), 0)}
            for i in range((today - heat_from).days + 1)
        ],
        "mix": [{"discipline": k, "minutes": mix.get(k, 0)} for k in DISCIPLINES],
        "achievements": rules.achievements(sessions, minutes, best, goal_weeks, len(mix)),
    }


# ---- exports ----
def all_entries(db: Db, user: User) -> list[Entry]:
    return list(
        db.scalars(
            select(Entry).options(joinedload(Entry.activity)).where(Entry.user_id == user.id)
            .order_by(Entry.planned_date, Entry.id)
        )
    )


def download(content: str, media_type: str, filename: str) -> Response:
    return Response(content, media_type=media_type, headers={"Content-Disposition": f'attachment; filename="{filename}"'})


def spreadsheet_safe(value: str) -> str:
    """Stop spreadsheet apps from running a note that starts like a formula."""
    return "'" + value if value[:1] in ("=", "+", "-", "@", "\t", "\r") else value


@router.get("/export/sessions.csv")
def export_csv(db: Db, user: RequiredUser):
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["date", "activity", "discipline", "intensity", "minutes", "status", "effort", "note"])
    for e in all_entries(db, user):
        writer.writerow([
            e.planned_date, spreadsheet_safe(e.activity.title), e.activity.discipline, e.activity.intensity,
            e.minutes, e.status, e.effort or "", spreadsheet_safe(e.note),
        ])
    return download("\ufeff" + out.getvalue(), "text/csv; charset=utf-8", "fitplan-sessions.csv")


@router.get("/export/everything.json")
def export_json(db: Db, user: RequiredUser):
    own = db.scalars(select(Activity).where(Activity.owner_id == user.id).order_by(Activity.id))
    favourites = db.scalars(
        select(Activity.title).join(Favourite, Favourite.activity_id == Activity.id).where(Favourite.user_id == user.id)
    )
    data = {
        "exported_at": now().isoformat(),
        "account": {
            "name": user.name, "email": user.email, "weekly_goal": user.weekly_goal,
            "created_at": user.created_at.isoformat(),
        },
        "own_activities": [
            {k: getattr(a, k) for k in ("title", "description", "discipline", "movement", "intensity", "minutes")} for a in own
        ],
        "favourites": list(favourites),
        "sessions": [
            {
                "date": e.planned_date.isoformat(), "activity": e.activity.title, "discipline": e.activity.discipline,
                "minutes": e.minutes, "status": e.status, "effort": e.effort, "note": e.note,
            }
            for e in all_entries(db, user)
        ],
    }
    return download(json.dumps(data, indent=2, ensure_ascii=False), "application/json", "fitplan-data.json")


def ics_text(value: str) -> str:
    value = value.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
    return value.replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\n")


def ics_fold(line: str) -> str:
    """Calendar lines may hold at most 75 bytes; continue on a line that starts with a space."""
    parts, current = [], ""
    for char in line:
        if len((current + char).encode()) > 74:
            parts.append(current)
            current = " "
        current += char
    return "\r\n".join([*parts, current])


@router.get("/export/plan.ics")
def export_calendar(db: Db, user: RequiredUser, today: Today):
    stamp = datetime.strftime(now(), "%Y%m%dT%H%M%SZ")
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FitPlan//EN", "CALSCALE:GREGORIAN"]
    for e in all_entries(db, user):
        if e.status != "planned" or e.planned_date < today:
            continue
        lines += [
            "BEGIN:VEVENT", f"UID:entry-{e.id}@fitplan", f"DTSTAMP:{stamp}",
            f"DTSTART;VALUE=DATE:{e.planned_date:%Y%m%d}", f"DTEND;VALUE=DATE:{e.planned_date + timedelta(days=1):%Y%m%d}",
            f"SUMMARY:{ics_text(e.activity.title)} ({e.minutes} min)",
            f"DESCRIPTION:{ics_text(e.note or e.activity.description)}", "TRANSP:TRANSPARENT", "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return download("\r\n".join(map(ics_fold, lines)) + "\r\n", "text/calendar; charset=utf-8", "fitplan.ics")
