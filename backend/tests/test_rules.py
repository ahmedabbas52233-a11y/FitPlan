from datetime import date, timedelta

from app.services import progress
from app.services.planner import DoneSession, Option, build_week, learn_taste, suggest

MONDAY = date(2026, 6, 1)


def day(n: int) -> date:
    return MONDAY + timedelta(days=n)


LIBRARY = [
    Option(1, "cardio", "low", 30), Option(2, "strength", "moderate", 25), Option(3, "flexibility", "low", 15),
    Option(4, "cardio", "high", 30), Option(5, "strength", "high", 35), Option(6, "balance", "low", 20),
]


def plan(options=LIBRARY, today=MONDAY, goal=150, planned=None, hard=frozenset(), history=()):
    return build_week(options, learn_taste(list(history)), set(), MONDAY, today, goal, planned or {}, hard)


def test_week_starts_on_monday():
    assert progress.week_start(day(6)) == MONDAY
    assert progress.week_start(MONDAY) == MONDAY


def test_percent_never_rounds_up_to_the_goal():
    assert progress.goal_percent(149, 150) == 99
    assert progress.goal_percent(150, 150) == 100
    assert progress.goal_percent(400, 150) == 100


def test_streak_survives_until_today_is_over():
    done = {day(0), day(1), day(2)}
    assert progress.current_streak(done, day(2)) == 3
    assert progress.current_streak(done, day(3)) == 3
    assert progress.current_streak(done, day(4)) == 0


def test_longest_streak():
    assert progress.longest_streak({day(0), day(1), day(3), day(4), day(5)}) == 3
    assert progress.longest_streak(set()) == 0


def test_plan_reaches_the_goal_and_leaves_rest_days():
    picks = plan()
    assert 135 <= sum(p.minutes for p in picks) <= 190
    assert len({p.day for p in picks}) <= 5


def test_plan_never_puts_hard_days_side_by_side():
    keen = [DoneSession(4, "cardio", "high", MONDAY - timedelta(days=30 + i)) for i in range(20)]
    picks = plan(goal=400, history=keen)
    hard = sorted(p.day for p in picks if p.activity_id in (4, 5))
    assert hard, "someone who loves hard sessions should get some"
    assert all((b - a).days > 1 for a, b in zip(hard, hard[1:], strict=False))


def test_plan_respects_hard_sessions_already_booked():
    picks = plan(options=[Option(4, "cardio", "high", 30)], hard={day(2)})
    assert all(abs((p.day - day(2)).days) > 1 for p in picks)


def test_plan_only_uses_days_that_are_left():
    assert all(p.day >= day(5) for p in plan(today=day(5)))
    assert plan(today=day(7)) == []


def test_plan_does_nothing_when_the_goal_is_covered():
    assert plan(planned={MONDAY: 150}) == []


def test_plan_works_with_a_single_activity():
    picks = plan(options=[Option(1, "cardio", "low", 30)])
    assert len(picks) == 5
    assert len({p.day for p in picks}) == 5


def test_plan_uses_more_days_when_sessions_are_short():
    picks = plan(options=[Option(1, "cardio", "low", 20), Option(2, "strength", "moderate", 10)], goal=100)
    assert sum(p.minutes for p in picks) >= 100
    assert len({p.day for p in picks}) == 5


def test_suggestions_explain_themselves():
    history = [DoneSession(2, "strength", "moderate", MONDAY - timedelta(days=20)) for _ in range(5)]
    picks = suggest(LIBRARY, learn_taste(history), {6}, MONDAY)
    assert dict(picks)[6] == "One of your favourites"
    assert any(reason == "You often choose strength" for _, reason in picks)
