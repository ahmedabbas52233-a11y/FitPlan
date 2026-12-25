from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints

from .catalog import MOVEMENTS, Discipline, Intensity, Status

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]
Password = Annotated[str, StringConstraints(min_length=10, max_length=200)]
Minutes = Annotated[int, Field(ge=1, le=600)]
Goal = Annotated[int, Field(ge=10, le=2000)]
MovementKey = Literal[tuple(MOVEMENTS)]  # type: ignore[valid-type]


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class In(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---- accounts ----
class UserOut(Out):
    id: int
    name: str
    email: str | None
    role: str
    is_guest: bool
    weekly_goal: int
    email_verified: bool
    reminder_hour: int | None


class RegisterIn(In):
    name: Name
    email: EmailStr
    password: Password


class LoginIn(In):
    email: EmailStr
    password: Annotated[str, Field(max_length=200)]


class ForgotIn(In):
    email: EmailStr


class ResetIn(In):
    token: Annotated[str, Field(max_length=200)]
    password: Password


class PasswordIn(In):
    current: Annotated[str, Field(max_length=200)]
    password: Password


class ProfileIn(In):
    name: Name | None = None
    weekly_goal: Goal | None = None


class ConfirmIn(In):
    token: Annotated[str, Field(max_length=200)]


class ReminderIn(In):
    hour: Annotated[int, Field(ge=0, le=23)] | None


class DeleteAccountIn(In):
    password: Annotated[str, Field(max_length=200)] = ""


# ---- library ----
class ActivityIn(In):
    title: Title
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""
    discipline: Discipline
    movement: MovementKey
    intensity: Intensity
    minutes: Minutes


class ActivityOut(Out):
    id: int
    title: str
    description: str
    discipline: str
    movement: str
    intensity: str
    minutes: int
    is_mine: bool = False
    is_favourite: bool = False
    reason: str | None = None


class ActivityPage(BaseModel):
    items: list[ActivityOut]
    total: int
    page: int
    pages: int


# ---- plan ----
class EntryIn(In):
    activity_id: int
    planned_date: date
    minutes: Minutes | None = None
    note: Note = ""
    repeat_weeks: Annotated[int, Field(ge=1, le=12)] = 1


class EntryPatch(In):
    planned_date: date | None = None
    status: Status | None = None
    minutes: Minutes | None = None
    note: Note | None = None
    effort: Annotated[int, Field(ge=1, le=5)] | None = None


class CompleteIn(In):
    minutes: Minutes
    effort: Annotated[int, Field(ge=1, le=5)] | None = None
    note: Note | None = None


class EntryActivity(Out):
    id: int
    title: str
    description: str
    discipline: str
    movement: str
    intensity: str


class EntryOut(Out):
    id: int
    planned_date: date
    status: str
    minutes: int
    effort: int | None
    note: str
    activity: EntryActivity


class WeekIn(In):
    week: date


class WelcomeIn(In):
    weekly_goal: Goal
    pace: Literal["easy", "steady", "strong"] = "steady"
    movements: Annotated[list[MovementKey], Field(min_length=1, max_length=len(MOVEMENTS))]
    week: date


# ---- admin ----
class MemberPatch(In):
    role: Literal["member", "admin"] | None = None
    is_disabled: bool | None = None


class MemberOut(Out):
    id: int
    name: str
    email: str | None
    role: str
    is_guest: bool
    is_disabled: bool
    created_at: datetime
    last_seen_at: datetime
