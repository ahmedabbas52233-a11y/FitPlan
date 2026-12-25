"""Suggestions and "Plan my week".

Both are readable scoring rules rather than a black box: a score is the sum of
named parts, and every suggestion carries the reason that earned it. The module
has no database and no clock, so tests can pin down every rule.
"""

from collections import Counter
from dataclasses import dataclass, field
from datetime import date, timedelta
from math import ceil

from ..catalog import DISCIPLINES

SESSION_LENGTH = 35  # the longest session the week builder expects when it counts days
MAX_DAYS = 5  # always leaves at least two rest days
MAX_PER_DAY = 2


@dataclass(frozen=True)
class Option:
    """An activity, reduced to what the rules look at."""

    id: int
    discipline: str
    intensity: str
    minutes: int


@dataclass(frozen=True)
class DoneSession:
    activity_id: int
    discipline: str
    intensity: str
    day: date


@dataclass
class Taste:
    total: int = 0
    disciplines: dict[str, float] = field(default_factory=dict)
    intensities: dict[str, float] = field(default_factory=dict)
    last_done: dict[int, date] = field(default_factory=dict)


@dataclass(frozen=True)
class Pick:
    day: date
    activity_id: int
    minutes: int


def learn_taste(history: list[DoneSession]) -> Taste:
    """What share of someone's finished sessions went to each kind of activity."""
    if not history:
        return Taste()
    total = len(history)
    last: dict[int, date] = {}
    for row in history:
        last[row.activity_id] = max(row.day, last.get(row.activity_id, row.day))
    return Taste(
        total=total,
        disciplines={k: n / total for k, n in Counter(r.discipline for r in history).items()},
        intensities={k: n / total for k, n in Counter(r.intensity for r in history).items()},
        last_done=last,
    )


def score(option: Option, taste: Taste, favourites: set[int], today: date) -> tuple[float, str]:
    discipline = taste.disciplines.get(option.discipline, 0.0) * 3.0
    intensity = taste.intensities.get(option.intensity, 0.0) * 1.5
    favourite = 1.5 if option.id in favourites else 0.0

    last = taste.last_done.get(option.id)
    if last is None:
        freshness = 0.8
    else:
        age = (today - last).days
        freshness = -2.0 if age <= 7 else -1.0 if age <= 14 else 0.0

    gentle = {"low": 1.0, "moderate": 0.7, "high": 0.0}[option.intensity] if taste.total < 3 else 0.0

    if favourite:
        reason = "One of your favourites"
    elif discipline >= 0.9:
        reason = f"You often choose {DISCIPLINES[option.discipline].lower()}"
    elif gentle >= 0.7:
        reason = "A gentle way to start"
    elif freshness > 0:
        reason = "You haven't tried this yet"
    elif intensity >= 0.5:
        reason = "Matches the effort you like"
    else:
        reason = "It's been a while"
    return discipline + intensity + favourite + freshness + gentle, reason


def suggest(options: list[Option], taste: Taste, favourites: set[int], today: date, limit: int = 3) -> list[tuple[int, str]]:
    ranked = sorted(((*score(o, taste, favourites, today), o.id) for o in options), key=lambda r: (-r[0], r[2]))
    return [(activity_id, reason) for _, reason, activity_id in ranked[:limit]]


def _spread(days: list[date], wanted: int) -> list[date]:
    """Pick `wanted` days spaced as evenly as the available days allow."""
    if wanted <= 1:
        return days[:1]
    step = (len(days) - 1) / (wanted - 1)
    return [days[int(i * step + 0.5)] for i in range(wanted)]


def build_week(
    options: list[Option],
    taste: Taste,
    favourites: set[int],
    week_start: date,
    today: date,
    goal: int,
    planned: dict[date, int],
    hard_days: set[date] = frozenset(),
) -> list[Pick]:
    """Choose sessions that close the gap between what is planned and the goal.

    - Only today and later days are used, emptiest first.
    - A high-intensity session never sits next to another one.
    - Disciplines rotate, and an activity returns only when the library is small.
    """
    gap = goal - sum(planned.values())
    days = [d for d in (week_start + timedelta(i) for i in range(7)) if d >= today]
    if gap <= 0 or not options or not days:
        return []

    free = [d for d in days if not planned.get(d)] or days
    # A library of short sessions needs more days to reach the same goal.
    typical = min(SESSION_LENGTH, sum(o.minutes for o in options) / len(options))
    chosen = _spread(free, max(1, min(len(free), ceil(gap / typical), MAX_DAYS)))
    base = {o.id: score(o, taste, favourites, today)[0] for o in options}

    picks: list[Pick] = []
    used: Counter[int] = Counter()
    hard = set(hard_days)
    previous: str | None = None

    for round_no in range(MAX_PER_DAY):
        for index, day in enumerate(chosen):
            if gap <= 0:
                break
            slots = len(chosen) - index + (MAX_PER_DAY - 1 - round_no) * len(chosen)
            # In the first round assume one session a day; only the second fills up.
            target = gap / (len(chosen) - index if round_no == 0 else slots)
            on_day = {p.activity_id for p in picks if p.day == day}
            best: Option | None = None
            best_score = float("-inf")
            for option in options:
                if option.id in on_day:
                    continue
                if option.intensity == "high" and any(abs((day - h).days) <= 1 for h in hard):
                    continue
                value = base[option.id] - abs(option.minutes - target) / 15 - used[option.id] * 2.5
                if option.discipline == previous:
                    value -= 1.5
                if value > best_score:
                    best, best_score = option, value
            if best is None:
                continue
            picks.append(Pick(day, best.id, best.minutes))
            used[best.id] += 1
            gap -= best.minutes
            previous = best.discipline
            if best.intensity == "high":
                hard.add(day)

    return sorted(picks, key=lambda p: (p.day, p.activity_id))
