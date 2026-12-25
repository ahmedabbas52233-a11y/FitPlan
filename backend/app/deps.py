"""Who is asking, and what day is it for them?"""

from datetime import date, datetime, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import Depends, Header, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from .config import get_settings
from .db import get_db
from .models import AuditEvent, LoginSession, User
from .security import client_address, hash_token, new_token, now, throttle

COOKIE = "fitplan_session"

Db = Annotated[Session, Depends(get_db)]


def start_session(db: Session, response: Response, user: User) -> None:
    settings = get_settings()
    token = new_token()
    db.add(LoginSession(token_hash=hash_token(token), user_id=user.id, expires_at=now() + timedelta(days=settings.session_days)))
    response.set_cookie(
        COOKIE, token, max_age=settings.session_days * 86400, httponly=True, samesite="lax",
        secure=settings.is_production, path="/",
    )


def current_session(request: Request, db: Db) -> LoginSession | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    session = db.scalar(
        select(LoginSession)
        .options(joinedload(LoginSession.user))
        .where(LoginSession.token_hash == hash_token(token), LoginSession.expires_at > now())
    )
    if session is None or session.user.is_disabled:
        return None
    if session.user.last_seen_at < now() - timedelta(hours=1):
        session.user.last_seen_at = now()
        db.commit()
    return session


CurrentSession = Annotated[LoginSession | None, Depends(current_session)]


def optional_user(session: CurrentSession) -> User | None:
    return session.user if session else None


MaybeUser = Annotated[User | None, Depends(optional_user)]


def ensure_user(request: Request, response: Response, db: Db, user: MaybeUser) -> User:
    """The signed-in user, or a new guest so that people can plan before signing up."""
    if user:
        return user
    throttle(db, "guest", client_address(request), limit=30, minutes=60)
    guest = User(is_guest=True, weekly_goal=get_settings().default_weekly_goal)
    db.add(guest)
    db.flush()
    start_session(db, response, guest)
    db.commit()
    return guest


def require_user(user: MaybeUser) -> User:
    if user is None:
        raise HTTPException(401, "Start a plan or sign in first.")
    return user


def require_member(user: MaybeUser) -> User:
    if user is None or user.is_guest:
        raise HTTPException(401, "Sign in to do that.")
    return user


def require_admin(user: Annotated[User, Depends(require_member)]) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Only admins can do that.")
    return user


EnsuredUser = Annotated[User, Depends(ensure_user)]
RequiredUser = Annotated[User, Depends(require_user)]
Member = Annotated[User, Depends(require_member)]
Admin = Annotated[User, Depends(require_admin)]


def local_zone(x_timezone: Annotated[str | None, Header(max_length=64)] = None) -> str:
    """The browser's time zone, or UTC when it sends none that exists."""
    try:
        return ZoneInfo(x_timezone or "UTC").key
    except (ZoneInfoNotFoundError, ValueError, OSError):
        return "UTC"


Zone = Annotated[str, Depends(local_zone)]


def local_today(zone: Zone) -> date:
    """Today where the person is, so a streak doesn't break at UTC midnight."""
    return datetime.now(ZoneInfo(zone)).date()


Today = Annotated[date, Depends(local_today)]


def audit(db: Session, actor: User | None, action: str, detail: str = "") -> None:
    db.add(AuditEvent(actor_id=actor.id if actor else None, action=action, detail=detail[:200]))
