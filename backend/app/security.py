"""Passwords, opaque tokens and throttling."""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException, Request
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from .config import get_settings
from .models import Attempt

_hasher = PasswordHasher()
# Checked when an email is unknown, so both answers take the same time.
_DUMMY_HASH = _hasher.hash(secrets.token_hex(16))

COMMON_PASSWORDS = {
    "1234567890", "0123456789", "0987654321", "1111111111", "password12", "password123", "password1234",
    "qwertyuiop", "qwerty12345", "qwerty1234", "iloveyou12", "iloveyou123", "welcome123", "letmein123",
    "admin12345", "administrator", "football123", "basketball", "abcdefghij", "abc1234567", "1q2w3e4r5t",
    "pakistan123", "sunshine123", "princess123", "fitplan123", "fitplan1234",
}


def now() -> datetime:
    return datetime.now(UTC)


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


def check_password_strength(password: str, email: str | None) -> None:
    lowered = password.lower()
    if lowered in COMMON_PASSWORDS or len(set(lowered)) < 4:
        raise HTTPException(422, "That password is too easy to guess. Try three unrelated words.")
    if email and email.split("@")[0].lower() == lowered:
        raise HTTPException(422, "Your password can't be the same as your email name.")


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Only hashes are stored, so a leaked table cannot be used to sign in."""
    return hashlib.sha256(token.encode()).hexdigest()


def client_address(request: Request) -> str:
    if get_settings().trust_proxy:
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            # The last hop is the one our own proxy wrote; earlier ones can be forged.
            return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


def throttle(db: Session, action: str, subject: str, limit: int, minutes: int) -> None:
    """Record one attempt; refuse when `limit` were already made inside the window."""
    bucket = hashlib.sha256(f"{action}:{subject.lower()}".encode()).hexdigest()
    # Serialise attempts on one bucket, so parallel requests can't slip past the count.
    db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": int(bucket[:15], 16)})
    since = now() - timedelta(minutes=minutes)
    used = db.scalar(select(func.count()).select_from(Attempt).where(Attempt.bucket == bucket, Attempt.at > since))
    if used >= limit:
        db.rollback()
        raise HTTPException(429, f"Too many attempts. Wait {minutes} minutes and try again.")
    db.execute(delete(Attempt).where(Attempt.at < now() - timedelta(days=1)))
    db.add(Attempt(bucket=bucket))
    db.commit()


def clear_throttle(db: Session, action: str, subject: str) -> None:
    bucket = hashlib.sha256(f"{action}:{subject.lower()}".encode()).hexdigest()
    db.execute(delete(Attempt).where(Attempt.bucket == bucket))
