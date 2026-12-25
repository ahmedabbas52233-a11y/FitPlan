import json

import httpx
import pytest

from app.config import get_settings
from app.services import coach
from app.services.coach import Candidate, ask_rules, read_minutes, safety_reply

OPTIONS = [
    Candidate(1, "run", "Run", "cardio", "high", 25), Candidate(2, "walk", "Walk", "cardio", "low", 30),
    Candidate(3, "squat", "Squats", "strength", "moderate", 15), Candidate(4, "press_up", "Press-ups", "strength", "high", 10),
    Candidate(5, "side_stretch", "Side stretch", "flexibility", "low", 10),
    Candidate(6, "breathe", "Breathing", "recovery", "low", 5),
]


def movements(message: str) -> list[str]:
    return [p.candidate.movement for p in ask_rules(message, OPTIONS).picks]


@pytest.mark.parametrize(("text", "minutes"), [
    ("20 minutes", 20), ("i have 15min", 15), ("2 hours", 120), ("half an hour", 30), ("an hour", 60), ("some time", None),
])
def test_reading_time(text, minutes):
    assert read_minutes(text) == minutes


def test_tired_legs_are_spared():
    assert not set(movements("20 minutes and my legs are tired")) & coach.LEGS


def test_rules_follow_the_mood():
    assert movements("I'm stressed, help me unwind")[0] == "breathe"
    assert movements("stiff from my desk")[0] == "side_stretch"
    assert movements("something hard, I have energy")[0] in ("run", "press_up")
    assert "walk" not in movements("it's raining")


def test_never_longer_than_the_time_given():
    assert all(p.minutes <= 12 for p in ask_rules("12 minutes", OPTIONS).picks)


@pytest.mark.parametrize("message", ["I have chest pain", "I sprained my ankle", "I want to hurt myself", "I'm pregnant"])
def test_health_and_distress_get_a_fixed_answer(client, message):
    assert safety_reply(message)
    answer = client.post("/api/coach", json={"message": message}).json()
    assert answer["source"] == "safety" and answer["picks"] == []


def test_coach_works_with_an_empty_library_and_makes_no_guest(client):
    answer = client.post("/api/coach", json={"message": "10 minutes, stiff back"}).json()
    assert answer["source"] == "rules"
    assert answer["picks"][0]["activity_id"] is None
    assert client.get("/api/me").json() is None


def test_coach_prefers_own_activities(client, make_activity):
    activity = make_activity(client)
    picks = client.post("/api/coach", json={"message": "30 minutes of cardio, low energy"}).json()["picks"]
    assert picks[0]["activity_id"] == activity["id"]


@pytest.fixture
def ai(monkeypatch):
    """Pretend an AI service is configured, and choose what it answers."""
    monkeypatch.setattr(get_settings(), "ai_api_key", "test-key")

    def answers(content, status=200):
        def post(url, **request):
            body = {"choices": [{"message": {"content": content}}]}
            return httpx.Response(status, json=body, request=httpx.Request("POST", url))

        monkeypatch.setattr(coach.httpx, "post", post)

    return answers


def test_ai_answer_is_used_but_checked(client, ai):
    picks = [{"option": 1, "minutes": 9, "reason": "Short"}, {"option": 999, "minutes": 9, "reason": "Invented"}]
    ai(json.dumps({"reply": "Try this.", "picks": picks}))
    answer = client.post("/api/coach", json={"message": "something short"}).json()
    assert answer["source"] == "ai"
    assert [p["minutes"] for p in answer["picks"]] == [9]


@pytest.mark.parametrize(("content", "status"), [("not json", 200), ('{"reply": 3}', 200), ("{}", 429), (None, 200)])
def test_bad_ai_answers_fall_back_to_rules(client, ai, content, status):
    ai(content, status)
    assert client.post("/api/coach", json={"message": "something short"}).json()["source"] == "rules"
