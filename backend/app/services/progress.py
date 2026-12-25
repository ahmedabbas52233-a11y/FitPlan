"""Progress rules: weeks, streaks, headlines and achievements. Pure functions."""

from datetime import date, timedelta


def week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def goal_percent(done: int, goal: int) -> int:
    # Rounded down, so 100% always means the goal was really reached.
    return min(100, done * 100 // goal) if goal > 0 else 0


def current_streak(done_days: set[date], today: date) -> int:
    """Days in a row with a finished session. Today doesn't break it until it is over."""
    day = today if today in done_days else today - timedelta(days=1)
    streak = 0
    while day in done_days:
        streak += 1
        day -= timedelta(days=1)
    return streak


def longest_streak(done_days: set[date]) -> int:
    best = run = 0
    previous: date | None = None
    for day in sorted(done_days):
        run = run + 1 if previous and day - previous == timedelta(days=1) else 1
        best = max(best, run)
        previous = day
    return best


def headline(percent: int, sessions: int) -> tuple[str, str]:
    if sessions == 0:
        return "A clear week", "Put one small session on any day to begin."
    if percent == 0:
        return "Your week is set", "Finish one session and the first ring fills."
    if percent < 25:
        return "You're moving", "That first session was the hardest one."
    if percent < 50:
        return "Building up", "Keep the next session small if today is busy."
    if percent < 75:
        return "Past halfway", "Another session or two will do it."
    if percent < 100:
        return "Nearly there", "One more push reaches your goal."
    return "Goal reached", "Everything from here is extra."


def achievements(
    sessions: int, minutes: int, best_streak: int, goal_weeks: int, disciplines: int
) -> list[dict]:
    rules = [
        ("First session", "Finish one session", sessions, 1),
        ("Five in the book", "Finish 5 sessions", sessions, 5),
        ("Regular", "Finish 25 sessions", sessions, 25),
        ("Century", "Finish 100 sessions", sessions, 100),
        ("Three in a row", "Move 3 days running", best_streak, 3),
        ("Full circle", "Move 7 days running", best_streak, 7),
        ("Goal week", "Reach your goal in one week", goal_weeks, 1),
        ("Four good weeks", "Reach your goal in 4 weeks", goal_weeks, 4),
        ("All-rounder", "Try all 5 disciplines", disciplines, 5),
        ("Ten hours", "Move for 600 minutes", minutes, 600),
    ]
    return [
        {"title": t, "detail": d, "value": min(value, target), "target": target, "earned": value >= target}
        for t, d, value, target in rules
    ]
