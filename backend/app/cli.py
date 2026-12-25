"""Maintenance commands: python -m app.cli --help"""

import argparse
import getpass
import sys

from email_validator import EmailNotValidError, validate_email
from fastapi import HTTPException
from sqlalchemy import func, select

from .db import SessionLocal
from .models import User
from .security import check_password_strength, hash_password, now
from .services.guests import purge_empty_guests
from .services.reminders import send_due_reminders


def create_admin(email: str, name: str) -> None:
    try:
        email = validate_email(email, check_deliverability=False).normalized.lower()
    except EmailNotValidError as error:
        sys.exit(str(error))
    with SessionLocal() as db:
        user = db.scalar(select(User).where(func.lower(User.email) == email))
        if user:
            user.role, user.is_disabled = "admin", False
            db.commit()
            print(f"{email} is now an admin. Their password has not changed.")
            return
        password = getpass.getpass("Password (at least 10 characters): ")
        if len(password) < 10:
            sys.exit("That password is too short.")
        try:
            check_password_strength(password, email)
        except HTTPException as error:
            sys.exit(error.detail)
        if password != getpass.getpass("Repeat the password: "):
            sys.exit("The passwords don't match.")
        db.add(User(email=email, name=name, password_hash=hash_password(password), role="admin", is_guest=False))
        db.commit()
        print(f"Admin {email} created.")


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    admin = commands.add_parser("create-admin", help="create an admin, or promote an existing member")
    admin.add_argument("email")
    admin.add_argument("--name", default="Admin")
    commands.add_parser("purge-guests", help="delete empty guest plans unused for 90 days")
    commands.add_parser("send-reminders", help="email today's plan to people who asked for it; run this every hour")
    args = parser.parse_args()

    if args.command == "create-admin":
        create_admin(args.email, args.name)
    elif args.command == "send-reminders":
        with SessionLocal() as db:
            print(f"Sent {send_due_reminders(db, now())} reminders.")
    else:
        with SessionLocal() as db:
            print(f"Removed {purge_empty_guests(db)} empty guest plans.")


if __name__ == "__main__":
    main()
