from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert

from ..catalog import DISCIPLINES, MOVEMENTS, Discipline, Intensity
from ..deps import Db, EnsuredUser, MaybeUser, RequiredUser, Today
from ..models import Activity, Entry, Favourite, User
from ..schemas import ActivityIn, ActivityOut, ActivityPage
from ..services.planner import suggest
from .shared import escape_like, favourite_ids, history, options, visible_to

router = APIRouter(tags=["library"])

PAGE_SIZE = 12
MAX_OWN_ACTIVITIES = 200


def to_out(activity: Activity, user: User | None, favourites: set[int], reason: str | None = None) -> ActivityOut:
    out = ActivityOut.model_validate(activity)
    out.is_mine = user is not None and activity.owner_id == user.id
    out.is_favourite = activity.id in favourites
    out.reason = reason
    return out


@router.get("/catalog")
def catalog():
    return {
        "disciplines": [{"key": k, "name": v} for k, v in DISCIPLINES.items()],
        "movements": [{"key": k, **v} for k, v in MOVEMENTS.items()],
    }


@router.get("/activities", response_model=ActivityPage)
def list_activities(
    db: Db,
    user: MaybeUser,
    q: Annotated[str, Query(max_length=80)] = "",
    discipline: Discipline | None = None,
    intensity: Intensity | None = None,
    max_minutes: Annotated[int | None, Query(ge=1, le=600)] = None,
    show: Literal["all", "mine", "favourites"] = "all",
    sort: Literal["title", "shortest", "longest", "newest"] = "title",
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
):
    query = select(Activity).where(visible_to(user), ~Activity.is_archived)
    for word in q.split()[:6]:
        like = f"%{escape_like(word)}%"
        query = query.where(or_(Activity.title.ilike(like), Activity.description.ilike(like), Activity.discipline.ilike(like)))
    if discipline:
        query = query.where(Activity.discipline == discipline)
    if intensity:
        query = query.where(Activity.intensity == intensity)
    if max_minutes:
        query = query.where(Activity.minutes <= max_minutes)
    if show == "mine":
        query = query.where(Activity.owner_id == (user.id if user else -1))
    elif show == "favourites":
        query = query.join(Favourite, Favourite.activity_id == Activity.id).where(
            Favourite.user_id == (user.id if user else -1)
        )

    total = db.scalar(select(func.count()).select_from(query.subquery()))
    order = {
        "title": (func.lower(Activity.title),),
        "shortest": (Activity.minutes,),
        "longest": (Activity.minutes.desc(),),
        "newest": (Activity.created_at.desc(),),
    }[sort]
    rows = db.scalars(query.order_by(*order, Activity.id).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE)).all()
    favourites = favourite_ids(db, user)
    return ActivityPage(
        items=[to_out(a, user, favourites) for a in rows], total=total, page=page,
        pages=max(1, -(-total // PAGE_SIZE)),
    )


@router.get("/suggestions", response_model=list[ActivityOut])
def suggestions(db: Db, user: MaybeUser, today: Today):
    favourites = favourite_ids(db, user)
    picks = suggest(options(db, user), history(db, user, today), favourites, today)
    rows = {a.id: a for a in db.scalars(select(Activity).where(Activity.id.in_([i for i, _ in picks])))}
    return [to_out(rows[i], user, favourites, reason) for i, reason in picks]


@router.post("/activities", response_model=ActivityOut, status_code=201)
def create_activity(body: ActivityIn, db: Db, user: EnsuredUser):
    """Anyone can build their own activity. It stays private to them."""
    count = db.scalar(select(func.count()).select_from(Activity).where(Activity.owner_id == user.id, ~Activity.is_archived))
    if count >= MAX_OWN_ACTIVITIES:
        raise HTTPException(409, f"You have {MAX_OWN_ACTIVITIES} activities of your own. Remove one to add another.")
    activity = Activity(**body.model_dump(), owner_id=user.id)
    db.add(activity)
    db.commit()
    return to_out(activity, user, set())


def own_activity(db: Db, user: User, activity_id: int) -> Activity:
    activity = db.scalar(
        select(Activity).where(Activity.id == activity_id, Activity.owner_id == user.id, ~Activity.is_archived)
    )
    if activity is None:
        raise HTTPException(404, "That activity isn't in your library.")
    return activity


def remove_activity(db: Db, activity: Activity) -> None:
    """Archive an activity that is in somebody's diary; delete one nobody has used."""
    in_use = db.scalar(select(Entry.id).where(Entry.activity_id == activity.id).limit(1))
    if in_use:
        activity.is_archived = True
    else:
        db.delete(activity)


@router.put("/activities/{activity_id}", response_model=ActivityOut)
def update_activity(activity_id: int, body: ActivityIn, db: Db, user: RequiredUser):
    activity = own_activity(db, user, activity_id)
    for key, value in body.model_dump().items():
        setattr(activity, key, value)
    db.commit()
    return to_out(activity, user, favourite_ids(db, user))


@router.delete("/activities/{activity_id}", status_code=204)
def delete_activity(activity_id: int, db: Db, user: RequiredUser):
    remove_activity(db, own_activity(db, user, activity_id))
    db.commit()


@router.put("/favourites/{activity_id}", status_code=204)
def add_favourite(activity_id: int, db: Db, user: EnsuredUser):
    found = db.scalar(select(Activity.id).where(Activity.id == activity_id, visible_to(user), ~Activity.is_archived))
    if not found:
        raise HTTPException(404, "That activity no longer exists.")
    db.execute(insert(Favourite).values(user_id=user.id, activity_id=activity_id).on_conflict_do_nothing())
    db.commit()


@router.delete("/favourites/{activity_id}", status_code=204)
def remove_favourite(activity_id: int, db: Db, user: RequiredUser):
    db.execute(delete(Favourite).where(Favourite.user_id == user.id, Favourite.activity_id == activity_id))
    db.commit()
