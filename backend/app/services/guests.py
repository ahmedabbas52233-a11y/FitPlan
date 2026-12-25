from datetime import timedelta

from sqlalchemy import delete, exists, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from ..models import Activity, Entry, Favourite, User
from ..security import now


def merge_guest(db: Session, guest: User, member: User) -> None:
    """Move everything a guest made into the account they just signed in to."""
    db.execute(update(Entry).where(Entry.user_id == guest.id).values(user_id=member.id))
    db.execute(update(Activity).where(Activity.owner_id == guest.id).values(owner_id=member.id))
    saved = select(member.id, Favourite.activity_id).where(Favourite.user_id == guest.id)
    db.execute(insert(Favourite).from_select(["user_id", "activity_id"], saved).on_conflict_do_nothing())
    db.execute(delete(User).where(User.id == guest.id))


def purge_empty_guests(db: Session, older_than_days: int = 90) -> int:
    result = db.execute(
        delete(User).where(
            User.is_guest,
            User.last_seen_at < now() - timedelta(days=older_than_days),
            ~exists().where(Entry.user_id == User.id),
            ~exists().where(Activity.owner_id == User.id),
        )
    )
    db.commit()
    return result.rowcount
