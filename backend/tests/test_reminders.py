import re
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.db import SessionLocal
from app.models import User
from app.services import reminders

NOON = datetime.now(UTC).replace(hour=12, minute=5)


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(reminders, "send_mail", lambda *mail: sent.append(mail))
    return sent


def run(now=NOON) -> int:
    with SessionLocal() as db:
        return reminders.send_due_reminders(db, now)


def confirm(client) -> int:
    return client.post("/api/auth/confirm", json={"token": client.confirm_token}).status_code


@pytest.fixture
def ready(client, register, make_activity, caplog):
    register(client)
    activity = make_activity(client, title="Walk\nBcc: x@example.com")
    client.post("/api/entries", json={"activity_id": activity["id"], "planned_date": str(NOON.date())})
    assert client.put("/api/me/reminder", json={"hour": 12}, headers={"X-Timezone": "UTC"}).json()["reminder_hour"] == 12
    client.confirm_token = re.search(r"/confirm#(\S+)", caplog.text).group(1)
    return client


def test_nothing_is_sent_before_the_address_is_confirmed(ready, outbox):
    assert run() == 0
    assert confirm(ready) == 204
    assert confirm(ready) == 400  # the link works once
    assert run() == 1
    to, subject, body = outbox[0]
    assert to == "sana@example.com"
    assert "\n" not in subject
    assert "/account" in body


def test_one_reminder_a_day_at_the_right_hour(ready, outbox):
    confirm(ready)
    assert run(NOON - timedelta(hours=1)) == 0
    assert run(NOON + timedelta(hours=5)) == 0
    assert run() == 1
    assert run(NOON + timedelta(hours=1)) == 0


def test_the_hour_is_local(ready, outbox):
    confirm(ready)
    ready.put("/api/me/reminder", json={"hour": 17}, headers={"X-Timezone": "Asia/Karachi"})
    with SessionLocal() as db:
        assert db.scalar(select(User.timezone)) == "Asia/Karachi"
    assert run() == 1  # 12:05 UTC is 17:05 in Karachi


def test_no_email_without_a_plan_or_after_turning_it_off(ready, outbox):
    confirm(ready)
    ready.put("/api/me/reminder", json={"hour": None})
    assert run() == 0
    ready.put("/api/me/reminder", json={"hour": 12})
    entry = ready.get("/api/week").json()["entries"][0]
    ready.delete(f"/api/entries/{entry['id']}")
    assert run() == 0


def test_guests_have_no_reminders(client, make_activity):
    make_activity(client)
    assert client.put("/api/me/reminder", json={"hour": 8}).status_code == 401


def test_confirm_link_cannot_reset_a_password(ready):
    body = {"token": ready.confirm_token, "password": "green window kettle"}
    assert ready.post("/api/auth/reset", json=body).status_code == 400
