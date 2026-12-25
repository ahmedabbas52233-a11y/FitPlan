from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError

from ..config import get_settings
from ..deps import COOKIE, CurrentSession, Db, MaybeUser, Member, RequiredUser, audit, start_session
from ..models import LoginSession, PasswordReset, User
from ..schemas import DeleteAccountIn, ForgotIn, LoginIn, PasswordIn, ProfileIn, RegisterIn, ResetIn, UserOut
from ..security import (
    check_password_strength,
    clear_throttle,
    client_address,
    hash_password,
    hash_token,
    needs_rehash,
    new_token,
    now,
    throttle,
    verify_password,
)
from ..services.guests import merge_guest
from ..services.mailer import send_mail

router = APIRouter(tags=["accounts"])


def find_by_email(db: Db, email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == email.lower()))


def is_last_admin(db: Db, user: User) -> bool:
    if user.role != "admin":
        return False
    # Lock the admins, so two of them can't step down at the same moment.
    admins = db.scalars(select(User.id).where(User.role == "admin", ~User.is_disabled).with_for_update()).all()
    return list(admins) == [user.id]


@router.get("/me", response_model=UserOut | None)
def me(user: MaybeUser):
    return user


@router.patch("/me", response_model=UserOut)
def update_me(body: ProfileIn, db: Db, user: RequiredUser):
    for key, value in body.model_dump(exclude_none=True).items():
        setattr(user, key, value)
    db.commit()
    return user


@router.post("/auth/register", response_model=UserOut, status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Db, session: CurrentSession):
    throttle(db, "register", client_address(request), limit=10, minutes=60)
    if session and not session.user.is_guest:
        raise HTTPException(409, "You are already signed in.")
    check_password_strength(body.password, body.email)
    if find_by_email(db, body.email):
        raise HTTPException(409, "That email already has an account. Sign in instead.")

    # A guest keeps their row, so their whole plan simply becomes the member's.
    user = session.user if session else User(weekly_goal=get_settings().default_weekly_goal)
    user.name, user.email = body.name, body.email.lower()
    user.password_hash, user.is_guest = hash_password(body.password), False
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That email already has an account. Sign in instead.") from None
    if session:
        db.delete(session)  # a new token whenever privileges change
    start_session(db, response, user)
    audit(db, user, "account.created")
    db.commit()
    return user


@router.post("/auth/login", response_model=UserOut)
def login(body: LoginIn, request: Request, response: Response, db: Db, session: CurrentSession):
    # Per person at one address first, then a wider limit per address. Limiting the
    # email alone would let a stranger lock somebody out.
    address = client_address(request)
    throttle(db, "login", f"{address}|{body.email}", limit=8, minutes=15)
    throttle(db, "login-address", address, limit=40, minutes=15)

    user = find_by_email(db, body.email)
    if not verify_password(user.password_hash if user else None, body.password):
        audit(db, user, "login.failed")
        db.commit()
        raise HTTPException(401, "That email and password don't match.")
    if user.is_disabled:
        raise HTTPException(403, "This account is disabled. Contact the site owner.")

    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
    if session:
        if session.user.is_guest:
            merge_guest(db, session.user, user)
        else:
            db.delete(session)
    clear_throttle(db, "login", f"{address}|{body.email}")
    db.execute(delete(LoginSession).where(LoginSession.expires_at < now()))
    start_session(db, response, user)
    audit(db, user, "login")
    db.commit()
    return user


@router.post("/auth/logout", status_code=204)
def logout(response: Response, db: Db, session: CurrentSession):
    if session:
        db.delete(session)
        db.commit()
    response.delete_cookie(COOKIE, path="/")


@router.post("/auth/forgot", status_code=202)
def forgot(body: ForgotIn, request: Request, tasks: BackgroundTasks, db: Db):
    throttle(db, "forgot", client_address(request), limit=5, minutes=60)
    user = find_by_email(db, body.email)
    if user and not user.is_disabled:
        token = new_token()
        db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
        db.add(PasswordReset(token_hash=hash_token(token), user_id=user.id, expires_at=now() + timedelta(hours=1)))
        db.commit()
        # The token sits after "#", which browsers never send to a server or a referrer.
        link = f"{get_settings().app_url.rstrip('/')}/reset#{token}"
        tasks.add_task(
            send_mail, user.email, "Reset your FitPlan password",
            f"Hello {user.name},\n\nOpen this link within an hour to choose a new password:\n{link}\n\n"
            "If you didn't ask for this, ignore this email. Your password stays the same.",
        )
    return {"detail": "If that email has an account, a reset link is on its way."}


@router.post("/auth/reset", status_code=204)
def reset(body: ResetIn, request: Request, db: Db):
    throttle(db, "reset", client_address(request), limit=10, minutes=60)
    record = db.scalar(
        select(PasswordReset).where(PasswordReset.token_hash == hash_token(body.token), PasswordReset.expires_at > now())
    )
    user = db.get(User, record.user_id) if record else None
    if user is None:
        raise HTTPException(400, "This reset link has expired or was already used. Ask for a new one.")
    check_password_strength(body.password, user.email)
    user.password_hash = hash_password(body.password)
    db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
    audit(db, user, "password.reset")
    db.commit()


@router.post("/auth/password", status_code=204)
def change_password(body: PasswordIn, db: Db, user: Member, session: CurrentSession):
    throttle(db, "password", str(user.id), limit=8, minutes=15)
    if not verify_password(user.password_hash, body.current):
        raise HTTPException(422, "Your current password isn't right.")
    check_password_strength(body.password, user.email)
    user.password_hash = hash_password(body.password)
    # Sign out every other device.
    db.execute(
        delete(LoginSession).where(LoginSession.user_id == user.id, LoginSession.token_hash != session.token_hash)
    )
    audit(db, user, "password.changed")
    db.commit()


@router.post("/me/delete", status_code=204)
def delete_account(body: DeleteAccountIn, response: Response, db: Db, user: RequiredUser):
    if not user.is_guest:
        throttle(db, "password", str(user.id), limit=8, minutes=15)
        if not verify_password(user.password_hash, body.password):
            raise HTTPException(422, "That password isn't right.")
        if is_last_admin(db, user):
            raise HTTPException(409, "You are the only admin. Make someone else an admin first.")
        audit(db, None, "account.deleted")
    db.execute(delete(User).where(User.id == user.id))
    db.commit()
    response.delete_cookie(COOKIE, path="/")
