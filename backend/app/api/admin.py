import csv
import io
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile
from pydantic import ValidationError
from sqlalchemy import delete, func, or_, select

from ..catalog import DISCIPLINES
from ..deps import Admin, Db, Today, audit, require_admin
from ..models import Activity, AuditEvent, Entry, LoginSession, User
from ..schemas import ActivityIn, ActivityOut, MemberOut, MemberPatch
from .auth import is_last_admin
from .library import remove_activity
from .shared import escape_like

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])

IMPORT_COLUMNS = ["title", "discipline", "movement", "intensity", "minutes", "description"]
IMPORT_MAX_ROWS = 500
IMPORT_MAX_BYTES = 500_000


@router.get("/overview")
def overview(db: Db, today: Today):
    start = today - timedelta(days=29)
    per_day = dict(
        db.execute(
            select(Entry.planned_date, func.count())
            .where(Entry.status == "done", Entry.planned_date.between(start, today))
            .group_by(Entry.planned_date)
        ).all()
    )
    statuses = dict(db.execute(select(Entry.status, func.count()).group_by(Entry.status)).all())
    popular = db.execute(
        # Only shared activities: titles people wrote for themselves stay private.
        select(Activity.title, func.count(Entry.id))
        .join(Entry)
        .where(Activity.owner_id.is_(None))
        .group_by(Activity.id)
        .order_by(func.count(Entry.id).desc(), Activity.title)
        .limit(5)
    ).all()
    by_discipline = dict(
        db.execute(select(Activity.discipline, func.count(Entry.id)).join(Entry).group_by(Activity.discipline)).all()
    )

    def count(*where) -> int:
        return db.scalar(select(func.count()).select_from(User).where(*where))

    return {
        "members": count(~User.is_guest),
        "guests": count(User.is_guest),
        "active_week": db.scalar(
            select(func.count(func.distinct(Entry.user_id))).where(
                Entry.status == "done", Entry.planned_date > today - timedelta(days=7)
            )
        ),
        "shared_activities": db.scalar(
            select(func.count()).select_from(Activity).where(Activity.owner_id.is_(None), ~Activity.is_archived)
        ),
        "statuses": {s: statuses.get(s, 0) for s in ("done", "planned", "skipped")},
        "done_per_day": [
            {"day": start + timedelta(days=i), "sessions": per_day.get(start + timedelta(days=i), 0)} for i in range(30)
        ],
        "popular": [{"title": t, "sessions": n} for t, n in popular],
        "disciplines": [{"discipline": k, "sessions": by_discipline.get(k, 0)} for k in DISCIPLINES],
    }


# ---- shared library ----
def shared_activity(db: Db, activity_id: int) -> Activity:
    activity = db.scalar(
        select(Activity).where(Activity.id == activity_id, Activity.owner_id.is_(None), ~Activity.is_archived)
    )
    if activity is None:
        raise HTTPException(404, "That activity isn't in the shared library.")
    return activity


@router.get("/activities", response_model=list[ActivityOut])
def shared_library(db: Db):
    return db.scalars(
        select(Activity).where(Activity.owner_id.is_(None), ~Activity.is_archived).order_by(func.lower(Activity.title))
    ).all()


@router.post("/activities", response_model=ActivityOut, status_code=201)
def create_shared(body: ActivityIn, db: Db, admin: Admin):
    activity = Activity(**body.model_dump())
    db.add(activity)
    audit(db, admin, "library.added", activity.title)
    db.commit()
    return activity


@router.put("/activities/{activity_id}", response_model=ActivityOut)
def update_shared(activity_id: int, body: ActivityIn, db: Db, admin: Admin):
    activity = shared_activity(db, activity_id)
    for key, value in body.model_dump().items():
        setattr(activity, key, value)
    audit(db, admin, "library.edited", activity.title)
    db.commit()
    return activity


@router.delete("/activities/{activity_id}", status_code=204)
def delete_shared(activity_id: int, db: Db, admin: Admin):
    activity = shared_activity(db, activity_id)
    audit(db, admin, "library.removed", activity.title)
    remove_activity(db, activity)
    db.commit()


@router.post("/activities/import")
def import_csv(file: UploadFile, db: Db, admin: Admin):
    """Add many activities from a CSV file. Either every row is good, or nothing is saved."""
    raw = file.file.read(IMPORT_MAX_BYTES + 1)
    if len(raw) > IMPORT_MAX_BYTES:
        raise HTTPException(413, "That file is larger than 500 KB.")
    try:
        reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")), strict=True)
        headers = [h.strip().lower() for h in reader.fieldnames or []]
        reader.fieldnames = headers
        missing = [c for c in IMPORT_COLUMNS if c != "description" and c not in headers]
        if missing:
            raise HTTPException(422, f"The file needs these columns: {', '.join(missing)}.")
        rows = list(reader)
    except (UnicodeDecodeError, csv.Error):
        raise HTTPException(422, "That file can't be read. Save it as CSV UTF-8 and try again.") from None
    if not rows:
        raise HTTPException(422, "The file has no activities in it.")
    if len(rows) > IMPORT_MAX_ROWS:
        raise HTTPException(422, f"Import at most {IMPORT_MAX_ROWS} activities at a time.")

    existing = set(db.scalars(select(func.lower(Activity.title)).where(Activity.owner_id.is_(None), ~Activity.is_archived)))
    good, errors, skipped = [], [], 0
    for number, row in enumerate(rows, start=2):
        values = {c: (row.get(c) or "").strip() for c in IMPORT_COLUMNS}
        for key in ("discipline", "movement", "intensity"):
            values[key] = values[key].lower().replace(" ", "_")
        try:
            item = ActivityIn(**values)
        except ValidationError as problem:
            first = problem.errors()[0]
            errors.append(f"Line {number}, {first['loc'][0]}: {first['msg']}")
            continue
        if item.title.lower() in existing:
            skipped += 1
            continue
        existing.add(item.title.lower())
        good.append(Activity(**item.model_dump()))
    if errors:
        more = f" and {len(errors) - 5} more" if len(errors) > 5 else ""
        raise HTTPException(422, "Nothing was imported. " + "; ".join(errors[:5]) + more + ".")
    db.add_all(good)
    audit(db, admin, "library.imported", f"{len(good)} activities")
    db.commit()
    return {"added": len(good), "skipped": skipped}


# ---- members ----
@router.get("/members", response_model=list[MemberOut])
def members(db: Db, q: Annotated[str, Query(max_length=80)] = ""):
    query = select(User).where(~User.is_guest)
    if q.strip():
        like = f"%{escape_like(q.strip())}%"
        query = query.where(or_(User.name.ilike(like), User.email.ilike(like)))
    return db.scalars(query.order_by(User.created_at.desc()).limit(200)).all()


@router.patch("/members/{user_id}", response_model=MemberOut)
def update_member(user_id: int, body: MemberPatch, db: Db, admin: Admin):
    member = db.scalar(select(User).where(User.id == user_id, ~User.is_guest))
    if member is None:
        raise HTTPException(404, "That member no longer exists.")
    if member.id == admin.id and body.is_disabled:
        raise HTTPException(409, "You can't disable your own account.")
    losing_admin = body.role == "member" or body.is_disabled
    if losing_admin and is_last_admin(db, member):
        raise HTTPException(409, "This is the only admin. Make someone else an admin first.")
    if body.role and body.role != member.role:
        member.role = body.role
        audit(db, admin, f"member.{body.role}", member.email)
    if body.is_disabled is not None and body.is_disabled != member.is_disabled:
        member.is_disabled = body.is_disabled
        if body.is_disabled:
            db.execute(delete(LoginSession).where(LoginSession.user_id == member.id))
        audit(db, admin, "member.disabled" if body.is_disabled else "member.enabled", member.email)
    db.commit()
    return member


@router.get("/audit")
def audit_log(db: Db):
    rows = db.execute(
        select(AuditEvent, User.name).outerjoin(User, User.id == AuditEvent.actor_id)
        .order_by(AuditEvent.at.desc(), AuditEvent.id.desc()).limit(100)
    )
    return [{"id": e.id, "at": e.at, "who": name or "Someone", "action": e.action, "detail": e.detail} for e, name in rows]
