import { useMemo, useState } from "react";
import { Link } from "react-router";
import type { Discipline, Entry, Progress, Week } from "../api";
import { addDays, duration, localToday, weekStart } from "../dates";
import { useMe, type EntryChanges } from "../queries";
import { DisciplineBars, HeatMap, WeeklyBars } from "../ui/charts";
import { usePageTitle } from "../ui/kit";
import { Board, WeekHero } from "./Plan";

const GOAL = 150;
const START = weekStart(localToday());
const TODAY = addDays(START, 5); // always a Saturday, so the example has a past and a future

type Row = [day: number, title: string, discipline: Discipline, movement: string, minutes: number, note?: string];
const ROWS: Row[] = [
  [0, "Morning walk", "cardio", "walk", 30],
  [1, "Squats", "strength", "squat", 15],
  [1, "Side stretch", "flexibility", "side_stretch", 10],
  [2, "Easy run", "cardio", "run", 25, "Slower than last week, felt better."],
  [3, "Breathing", "recovery", "breathe", 5],
  [4, "Tree pose", "balance", "tree", 10],
  [4, "Bike to work", "cardio", "cycle", 30],
  [5, "Lunges", "strength", "lunge", 15],
  [5, "Toe reach", "flexibility", "toe_reach", 10],
  [6, "Long walk", "cardio", "walk", 45, "With a friend, round the lake."],
];
const ENTRIES: Entry[] = ROWS.map(([day, title, discipline, movement, minutes, note = ""], i) => ({
  id: i + 1,
  planned_date: addDays(START, day),
  status: day < 5 ? "done" : "planned",
  minutes,
  effort: null,
  note,
  activity: { id: i + 1, title, description: "", discipline, movement, intensity: "moderate" },
}));

/** Minutes on the days before this week: made up, but the same on every visit. */
const PAST = Array.from({ length: 25 * 7 }, (_, i) => {
  const wave = Math.sin(i * 12.9898) * 43758.5453;
  const chance = wave - Math.floor(wave);
  const habit = 0.35 + (i / 175) * 0.4;
  return chance < habit ? 10 + Math.round((chance / habit) * 8) * 5 : 0;
});

/** A filled week to play with. Everything lives in this page, and nothing is sent or saved. */
export function Example() {
  usePageTitle("Example week");
  const { data: me } = useMe();
  const [entries, setEntries] = useState(ENTRIES);
  const [focus, setFocus] = useState<number | null>(null);
  const change = (id: number, changes: EntryChanges) =>
    setEntries((list) => list.map((e) => (e.id === id ? ({ ...e, ...changes } as Entry) : e)));

  const week = useMemo<Week>(() => {
    const done = entries.filter((e) => e.status === "done").reduce((sum, e) => sum + e.minutes, 0);
    const percent = Math.min(100, Math.floor((done * 100) / GOAL));
    const moved = (day: string) => entries.some((e) => e.planned_date === day && e.status === "done");
    let streak = 0;
    for (let day = moved(TODAY) ? TODAY : addDays(TODAY, -1); day >= START && moved(day); day = addDays(day, -1)) streak++;
    return {
      start: START, today: TODAY, goal: GOAL, entries, done_minutes: done, percent, streak,
      planned_minutes: entries.reduce((sum, e) => sum + e.minutes, 0),
      headline: percent === 100 ? "Goal reached" : percent >= 75 ? "Nearly there" : "Building up",
      detail: percent === 100 ? "Everything from here is extra." : "Tick off one of Saturday's sessions and watch its ring fill.",
      last_week_minutes: PAST.slice(-7).reduce((a, b) => a + b, 0),
    };
  }, [entries]);

  const progress = useMemo<Progress>(() => {
    const first = addDays(START, -175);
    const thisWeek = Array.from({ length: 6 }, (_, i) =>
      entries.filter((e) => e.planned_date === addDays(START, i) && e.status === "done").reduce((sum, e) => sum + e.minutes, 0),
    );
    const all = [...PAST, ...thisWeek];
    const mix: Record<Discipline, number> = { cardio: 1610, strength: 640, flexibility: 420, balance: 180, recovery: 260 };
    for (const e of entries) if (e.status === "done") mix[e.activity.discipline] += e.minutes;
    return {
      goal: GOAL,
      totals: { sessions: 0, minutes: 0, skipped: 0, goal_weeks: 0, streak: 0, best_streak: 0 },
      weeks: Array.from({ length: 12 }, (_, i) => ({
        start: addDays(START, (i - 11) * 7),
        minutes: all.slice((14 + i) * 7, (15 + i) * 7).reduce((a, b) => a + b, 0),
        disciplines: {},
        days: [],
      })),
      heat: all.map((minutes, i) => ({ day: addDays(first, i), minutes })),
      mix: (Object.keys(mix) as Discipline[]).map((discipline) => ({ discipline, minutes: mix[discipline] })),
      achievements: [],
    };
  }, [entries]);

  return (
    <>
      <aside className="example-bar">
        <p><strong>This is an example.</strong> Tick sessions off or drag them to another day. Nothing is saved.</p>
        <div className="actions">
          {entries !== ENTRIES && <button type="button" className="link-button" onClick={() => setEntries(ENTRIES)}>Start over</button>}
          <Link to={me ? "/today" : "/welcome"} className="button" viewTransition>{me ? "Back to my week" : "Make my own"}</Link>
        </div>
      </aside>
      <WeekHero week={week} focus={focus} setFocus={setFocus} />
      <Board week={week} focus={focus} setFocus={setFocus} onChange={change} />
      <div className="charts">
        <WeeklyBars progress={progress} />
        <DisciplineBars title="What you do" note="Minutes finished in each discipline." data={progress.mix.map((m) => ({ discipline: m.discipline, value: m.minutes }))} unit={duration} />
        <HeatMap heat={progress.heat} />
      </div>
    </>
  );
}
