from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Request
from pydantic import BaseModel, StringConstraints
from sqlalchemy import select

from ..catalog import MOVEMENTS
from ..config import get_settings
from ..deps import Db, MaybeUser, Today
from ..models import Activity, Entry
from ..schemas import In
from ..security import client_address, throttle
from ..services.coach import Candidate, advise
from ..services.planner import Option, score
from ..services.progress import week_start
from .shared import done_minutes, favourite_ids, history, visible_to

router = APIRouter(prefix="/coach", tags=["coach"])

MAX_OPTIONS = 60


class CoachIn(In):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=400)]


class CoachPick(BaseModel):
    activity_id: int | None
    movement: str
    title: str
    discipline: str
    intensity: str
    minutes: int
    reason: str


class CoachOut(BaseModel):
    reply: str
    picks: list[CoachPick]
    source: str


@router.get("")
def coach_info():
    """Whether messages go to an AI service, so that the page can say so before anyone types."""
    return {"ai": bool(get_settings().ai_api_key)}


@router.post("", response_model=CoachOut)
def ask_coach(body: CoachIn, request: Request, db: Db, user: MaybeUser, today: Today):
    throttle(db, "coach", str(user.id) if user else client_address(request), limit=20, minutes=60)

    taste, favourites = history(db, user, today), favourite_ids(db, user)

    def liking(id_: int, discipline: str, intensity: str, minutes: int) -> float:
        return score(Option(id_, discipline, intensity, minutes), taste, favourites, today)[0]

    activities = db.scalars(select(Activity).where(visible_to(user), ~Activity.is_archived).order_by(Activity.id)).all()
    candidates = [
        Candidate(a.id, a.movement, a.title, a.discipline, a.intensity, a.minutes,
                  liking(a.id, a.discipline, a.intensity, a.minutes))
        for a in activities
    ]
    # An empty library still gets an answer: offer the movements nobody has added yet.
    known = {c.movement for c in candidates}
    candidates += [
        Candidate(None, key, m["name"], m["discipline"], m["intensity"], m["minutes"])
        for key, m in MOVEMENTS.items() if key not in known
    ]
    candidates.sort(key=lambda c: -c.liking)
    candidates = candidates[:MAX_OPTIONS]

    context = "They are new and have no history."
    if user:
        done = done_minutes(db, user, week_start(today))
        yesterday = db.scalars(
            select(Activity.title).join(Entry).where(
                Entry.user_id == user.id, Entry.status == "done", Entry.planned_date >= today - timedelta(days=1)
            )
        ).all()
        context = f"This week: {done} of {user.weekly_goal} minutes done. Since yesterday: {', '.join(yesterday) or 'nothing'}."

    answer = advise(body.message, candidates, context)
    return CoachOut(
        reply=answer.reply,
        source=answer.source,
        picks=[
            CoachPick(
                activity_id=p.candidate.activity_id, movement=p.candidate.movement, title=p.candidate.title,
                discipline=p.candidate.discipline, intensity=p.candidate.intensity, minutes=p.minutes, reason=p.reason,
            )
            for p in answer.picks
        ],
    )
