import csv
import io
import re
from datetime import UTC, date, datetime, timedelta

import pytest

from .conftest import ACTIVITY, PASSWORD

TODAY = datetime.now(UTC).date()
TOMORROW = TODAY + timedelta(days=1)


def add(client, activity, day: date = TODAY, **extra):
    response = client.post("/api/entries", json={"activity_id": activity["id"], "planned_date": str(day), **extra})
    assert response.status_code == 201, response.text
    return response.json()


# ---- request safety ----
def test_writes_need_the_app_header(client):
    response = client.post("/api/activities", json=ACTIVITY, headers={"X-FitPlan": ""})
    assert response.status_code == 403


def test_security_headers(client):
    headers = client.get("/api/health").headers
    assert "script-src 'self'" in headers["content-security-policy"]
    assert headers["x-content-type-options"] == "nosniff"


def test_validation_errors_never_echo_passwords(client):
    response = client.post("/api/auth/register", json={"name": "A", "email": "a@example.com", "password": "tiny-pw"})
    assert response.status_code == 422
    assert "tiny-pw" not in response.text
    assert "password" in response.json()["fields"]


def test_unknown_api_address_is_json_404(client):
    assert client.get("/api/nope").json()["detail"]


# ---- accounts ----
def test_reading_does_not_create_guests(client):
    assert client.get("/api/week").status_code == 200
    assert client.get("/api/me").json() is None


def test_guest_plan_survives_sign_up(client, register, make_activity):
    entry = add(client, make_activity(client))[0]
    assert client.get("/api/me").json()["is_guest"]
    old_cookie = client.cookies["fitplan_session"]
    register(client)
    assert client.cookies["fitplan_session"] != old_cookie
    assert client.get(f"/api/entries/{entry['id']}").status_code == 200


def test_guest_plan_merges_on_sign_in(browser, register, make_activity):
    first, second = browser(), browser()
    register(first)
    add(first, make_activity(first))
    activity = make_activity(second, title="From my phone")
    add(second, activity)
    second.put(f"/api/favourites/{activity['id']}")
    response = second.post("/api/auth/login", json={"email": "SANA@example.com", "password": PASSWORD})
    assert response.status_code == 200
    assert len(second.get("/api/week").json()["entries"]) == 2
    assert second.get("/api/activities?show=favourites").json()["total"] == 1


def test_duplicate_email_and_weak_password(client, browser, register):
    register(client)
    other = browser()
    body = {"name": "B", "email": "Sana@Example.com", "password": PASSWORD}
    assert other.post("/api/auth/register", json=body).status_code == 409
    body = {"name": "B", "email": "b@example.com", "password": "password123"}
    assert other.post("/api/auth/register", json=body).status_code == 422


def test_sign_in_is_throttled_and_does_not_reveal_accounts(client, browser, register):
    register(client)
    other = browser()
    wrong = other.post("/api/auth/login", json={"email": "sana@example.com", "password": "nope"})
    unknown = other.post("/api/auth/login", json={"email": "nobody@example.com", "password": "nope"})
    assert (wrong.status_code, wrong.json()) == (unknown.status_code, unknown.json())
    for _ in range(7):
        other.post("/api/auth/login", json={"email": "sana@example.com", "password": "nope"})
    assert other.post("/api/auth/login", json={"email": "sana@example.com", "password": PASSWORD}).status_code == 429


def test_password_reset_works_once_and_signs_out_everywhere(client, browser, register, caplog):
    register(client)
    other = browser()
    known = other.post("/api/auth/forgot", json={"email": "sana@example.com"})
    unknown = other.post("/api/auth/forgot", json={"email": "nobody@example.com"})
    assert (known.status_code, known.json()) == (unknown.status_code, unknown.json())
    token = re.search(r"/reset#(\S+)", caplog.text).group(1)
    body = {"token": token, "password": "green window kettle"}
    assert other.post("/api/auth/reset", json=body).status_code == 204
    assert other.post("/api/auth/reset", json=body).status_code == 400
    assert client.get("/api/me").json() is None
    assert other.post("/api/auth/login", json={"email": "sana@example.com", "password": body["password"]}).status_code == 200


def test_change_password_and_delete_account(client, register, make_activity):
    register(client)
    add(client, make_activity(client))
    assert client.post("/api/auth/password", json={"current": "wrong", "password": "green window kettle"}).status_code == 422
    assert client.post("/api/auth/password", json={"current": PASSWORD, "password": "green window kettle"}).status_code == 204
    assert client.post("/api/me/delete", json={"password": PASSWORD}).status_code == 422
    assert client.post("/api/me/delete", json={"password": "green window kettle"}).status_code == 204
    assert client.get("/api/me").json() is None


# ---- library ----
def test_library_starts_empty(client):
    assert client.get("/api/activities").json()["total"] == 0
    assert client.get("/api/suggestions").json() == []


def test_own_activities_are_private(client, browser, make_activity):
    activity = make_activity(client)
    other = browser()
    make_activity(other, title="Something else")
    assert [a["title"] for a in other.get("/api/activities").json()["items"]] == ["Something else"]
    assert other.put(f"/api/activities/{activity['id']}", json=ACTIVITY).status_code == 404
    assert other.delete(f"/api/activities/{activity['id']}").status_code == 404
    assert other.put(f"/api/favourites/{activity['id']}").status_code == 404
    body = {"activity_id": activity["id"], "planned_date": str(TODAY)}
    assert other.post("/api/entries", json=body).status_code == 404


def test_search_and_filters(client, make_activity):
    make_activity(client)
    make_activity(client, title="100% effort", discipline="strength", movement="squat", intensity="high", minutes=12)
    total = lambda query: client.get(f"/api/activities?{query}").json()["total"]  # noqa: E731
    assert total("q=park walk") == 1
    assert total("q=%25") == 1
    assert total("intensity=high") == 1
    assert total("max_minutes=20") == 1
    assert total("discipline=balance") == 0


@pytest.mark.parametrize("change", [{"minutes": 0}, {"minutes": 601}, {"title": "  "}, {"discipline": "x"}, {"movement": "x"}])
def test_bad_activities_are_refused(client, change):
    assert client.post("/api/activities", json={**ACTIVITY, **change}).status_code == 422


def test_removing_a_used_activity_keeps_the_diary(client, make_activity):
    activity = make_activity(client)
    add(client, activity)
    assert client.delete(f"/api/activities/{activity['id']}").status_code == 204
    assert client.get("/api/activities").json()["total"] == 0
    assert client.get("/api/week").json()["entries"][0]["activity"]["title"] == "Evening walk"


# ---- plan ----
def test_plan_and_finish_a_session(client, make_activity):
    entry = add(client, make_activity(client))[0]
    assert client.get("/api/week").json()["planned_minutes"] == 30
    done = client.post(f"/api/entries/{entry['id']}/complete", json={"minutes": 150, "effort": 4, "note": "Good"}).json()
    assert (done["status"], done["effort"], done["note"]) == ("done", 4, "Good")
    week = client.get("/api/week").json()
    assert (week["percent"], week["streak"], week["headline"]) == (100, 1, "Goal reached")


def test_future_sessions_cannot_be_ticked_off(client, make_activity):
    entry = add(client, make_activity(client), TOMORROW)[0]
    assert client.patch(f"/api/entries/{entry['id']}", json={"status": "done"}).status_code == 422
    finished = client.post(f"/api/entries/{entry['id']}/complete", json={"minutes": 20}).json()
    assert finished["planned_date"] == str(TODAY)


def test_undoing_clears_effort(client, make_activity):
    entry = add(client, make_activity(client))[0]
    client.post(f"/api/entries/{entry['id']}/complete", json={"minutes": 20, "effort": 3})
    assert client.patch(f"/api/entries/{entry['id']}", json={"status": "planned"}).json()["effort"] is None


def test_repeat_weekly(client, make_activity):
    entries = add(client, make_activity(client), repeat_weeks=4)
    assert [e["planned_date"] for e in entries] == [str(TODAY + timedelta(weeks=i)) for i in range(4)]


def test_a_day_has_room_for_twelve(client, make_activity):
    activity = make_activity(client)
    for _ in range(12):
        add(client, activity)
    body = {"activity_id": activity["id"], "planned_date": str(TODAY)}
    assert client.post("/api/entries", json=body).status_code == 409


def test_plans_are_private(client, browser, make_activity):
    entry = add(client, make_activity(client))[0]
    other = browser()
    make_activity(other)
    path = f"/api/entries/{entry['id']}"
    assert other.get(path).status_code == 404
    assert other.patch(path, json={"note": "hi"}).status_code == 404
    assert other.delete(path).status_code == 404


def test_copy_last_week_is_safe_to_repeat(client, make_activity):
    add(client, make_activity(client), TODAY - timedelta(days=7))
    assert client.post("/api/week/copy-last", json={"week": str(TODAY)}).json()["added"] == 1
    assert client.post("/api/week/copy-last", json={"week": str(TODAY)}).json()["added"] == 0


def test_auto_plan(client, make_activity):
    next_week = str(TODAY + timedelta(days=7))
    assert client.post("/api/week/auto-plan", json={"week": next_week}).status_code == 409
    make_activity(client)
    make_activity(client, title="Squats", discipline="strength", movement="squat", minutes=20)
    result = client.post("/api/week/auto-plan", json={"week": next_week}).json()
    assert result["added"] >= 4
    assert result["week"]["planned_minutes"] >= 130
    past = str(TODAY - timedelta(days=14))
    assert client.post("/api/week/auto-plan", json={"week": past}).status_code == 422


# ---- welcome and diary ----
def test_welcome_sets_up_everything_once(client):
    body = {"weekly_goal": 100, "pace": "easy", "movements": ["walk", "squat", "walk"], "week": str(TODAY + timedelta(days=7))}
    first = client.post("/api/welcome", json=body).json()
    assert first["week"]["goal"] == 100
    assert first["added"] >= 3
    library = client.get("/api/activities").json()
    assert {(a["title"], a["minutes"]) for a in library["items"]} == {("Walk", 20), ("Squats", 10)}
    assert client.post("/api/welcome", json=body).json()["added"] == 0
    assert client.get("/api/activities").json()["total"] == 2
    assert client.post("/api/welcome", json={**body, "movements": []}).status_code == 422


def test_diary_by_month_and_by_word(client, browser, make_activity):
    activity = make_activity(client)
    add(client, activity, note="Rain, 50% faster")
    add(client, activity, TODAY - timedelta(days=62))
    assert [e["planned_date"] for e in client.get(f"/api/diary?month={TODAY}").json()] == [str(TODAY)]
    assert len(client.get("/api/diary?q=50%25").json()) == 1
    assert len(client.get("/api/diary?q=evening").json()) == 2
    assert client.get("/api/diary?month=9999-12-01").json() == []
    assert client.get("/api/diary?month=2025-12-01").status_code == 200
    assert browser().get("/api/diary").json() == []


# ---- progress and exports ----
def test_progress(client, make_activity):
    entry = add(client, make_activity(client))[0]
    client.post(f"/api/entries/{entry['id']}/complete", json={"minutes": 40})
    data = client.get("/api/progress").json()
    assert data["totals"]["minutes"] == 40
    assert data["weeks"][-1]["minutes"] == 40
    assert data["heat"][-1] == {"day": str(TODAY), "minutes": 40}
    assert data["achievements"][0]["earned"]


def test_exports(client, make_activity):
    activity = make_activity(client, title="=HYPERLINK(1)")
    add(client, activity, TOMORROW, note="Line one\nBEGIN:VEVENT")
    rows = list(csv.reader(io.StringIO(client.get("/api/export/sessions.csv").text)))
    assert rows[1][1] == "'=HYPERLINK(1)"
    calendar = client.get("/api/export/plan.ics").text
    assert calendar.count("\r\nBEGIN:VEVENT") == 1
    assert all(len(line.encode()) <= 75 for line in calendar.split("\r\n"))
    assert client.get("/api/export/everything.json").json()["sessions"][0]["note"].startswith("Line one")


# ---- admin ----
def test_members_cannot_use_admin(client, register):
    assert client.get("/api/admin/overview").status_code == 401
    register(client)
    assert client.get("/api/admin/overview").status_code == 403


def test_shared_library(admin, client):
    activity = admin.post("/api/admin/activities", json=ACTIVITY).json()
    assert client.get("/api/activities").json()["total"] == 1
    assert client.get("/api/suggestions").json()[0]["reason"]
    add(client, activity)
    assert admin.get("/api/admin/overview").json()["popular"] == [{"title": "Evening walk", "sessions": 1}]
    assert admin.delete(f"/api/admin/activities/{activity['id']}").status_code == 204
    assert client.get("/api/activities").json()["total"] == 0


def test_csv_import_is_all_or_nothing(admin):
    header = "title,discipline,movement,intensity,minutes,description\n"
    send = lambda text: admin.post("/api/admin/activities/import", files={"file": ("a.csv", text)})  # noqa: E731
    bad = send(header + "Walk,cardio,walk,low,30,\nOops,cardio,walk,low,abc,\n")
    assert bad.status_code == 422 and "Line 3" in bad.json()["detail"]
    assert admin.get("/api/admin/activities").json() == []
    good = send(header + "Walk,Cardio,walk,Low,30,\nJumps,cardio,Star jump,high,10,Quick\n")
    assert good.json() == {"added": 2, "skipped": 0}
    assert send(header + "WALK,cardio,walk,low,30,\n").json() == {"added": 0, "skipped": 1}


def test_admin_guards(admin, client, register):
    me = admin.get("/api/me").json()["id"]
    member = register(client)["id"]
    assert admin.patch(f"/api/admin/members/{me}", json={"role": "member"}).status_code == 409
    assert admin.patch(f"/api/admin/members/{me}", json={"is_disabled": True}).status_code == 409
    assert admin.post("/api/me/delete", json={"password": PASSWORD}).status_code == 409
    assert admin.patch(f"/api/admin/members/{member}", json={"is_disabled": True}).status_code == 200
    assert client.get("/api/me").json() is None
    assert client.post("/api/auth/login", json={"email": "sana@example.com", "password": PASSWORD}).status_code == 403
    assert admin.get("/api/admin/audit").json()[0]["action"]
