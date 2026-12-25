import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { api, type ChangedWeek, type Segment } from "../api";
import { addDays, dayName, dayShort, duration, localToday, weekday, weekStart } from "../dates";
import { useCatalog, useMe } from "../queries";
import { segmentsOf } from "../sessions";
import { Choice, DayRing, DISCIPLINE_NAMES, Figure, Knot, Loading, usePageTitle } from "../ui/kit";

const PACES = [
  { value: "easy", label: "I'm just starting", goal: 60 },
  { value: "steady", label: "Some weeks", goal: 120 },
  { value: "strong", label: "Most days", goal: 200 },
] as const;
type Pace = (typeof PACES)[number]["value"];

/** First-time setup: a goal, the movements you like, and a week built from both. */
export function Welcome() {
  usePageTitle("Set up your week");
  const client = useQueryClient();
  const { data: catalog } = useCatalog();
  const { data: me } = useMe();
  const [step, setStep] = useState<"goal" | "movements">("goal");
  const [pace, setPace] = useState<Pace>("easy");
  const [goal, setGoal] = useState(60);
  const [chosen, setChosen] = useState<string[]>([]);
  const [shown, setShown] = useState("walk");

  // With a day or two left, a new plan would have no room. Start on Monday instead.
  const today = localToday();
  const week = weekday(today) >= 5 ? addDays(weekStart(today), 7) : weekStart(today);

  const build = useMutation({
    mutationFn: () => api.post<ChangedWeek>("/welcome", { weekly_goal: goal, pace, movements: chosen, week }),
    onSuccess: async (result) => {
      client.setQueryData(["week", result.week.start], result.week);
      await client.invalidateQueries();
    },
  });

  const preview = useMemo<Segment[][]>(() => {
    const kinds = ["cardio", "strength", "flexibility", "cardio", "balance", "strength", "recovery"] as const;
    return kinds.map((discipline) => [{ discipline, minutes: goal / 3, done: true }]);
  }, [goal]);
  if (!catalog) return <Loading />;
  const movement = catalog.movements.find((m) => m.key === shown)!;

  if (build.data) {
    const { week: built, added } = build.data;
    const days = segmentsOf(built);
    return (
      <div className="court setup">
        <div className="setup-scene"><Knot days={days} push={3} /></div>
        <div className="setup-text">
          <h1>Your week is tied</h1>
          <p>
            {added
              ? `${added === 1 ? "One session" : `${added} sessions`}, ${duration(built.planned_minutes)} in all${built.start > today ? ", starting on Monday" : ""}. Move or swap any of them.`
              : "You already have enough planned to reach your goal."}
          </p>
          <ol className="ring-row">
            {days.map((segments, i) => {
              const day = addDays(built.start, i);
              return (
                <li key={day}>
                  <DayRing segments={segments}>{dayShort(day)}</DayRing>
                  <span className="visually-hidden">{dayName(day)}: {segments.length ? `${segments.length} planned` : "rest"}</span>
                </li>
              );
            })}
          </ol>
          <div className="actions">
            <Link to={built.start > today ? `/plan?week=${built.start}` : "/plan"} className="button button-big" viewTransition>See my week</Link>
            <Link to="/today" className="button button-big button-chalk" viewTransition>Go to today</Link>
          </div>
        </div>
      </div>
    );
  }

  const toggle = (key: string) => {
    setShown(key);
    setChosen((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]));
  };
  return (
    <div className="court setup">
      <div className="setup-scene">
        {step === "goal" ? <Knot days={preview} /> : <Figure movement={movement.key} discipline={movement.discipline} progress={chosen.length / 12} />}
      </div>
      <div className="setup-text">
        {step === "goal" ? (
          <>
            <h1>How often do you move now?</h1>
            <p>This sets the length of your sessions and a goal you can reach. You can change both later.</p>
            <Choice
              legend="How often you move now" hideLegend options={PACES} value={pace}
              onChange={(value) => {
                setPace(value);
                setGoal(PACES.find((p) => p.value === value)!.goal);
              }}
            />
            <div className="scrub">
              <label htmlFor="goal">Weekly goal: <strong>{duration(goal)}</strong></label>
              <input id="goal" type="range" min={30} max={420} step={10} value={goal} aria-valuetext={duration(goal)} onChange={(e) => setGoal(Number(e.target.value))} />
            </div>
            <div className="actions">
              <button type="button" className="button button-big" onClick={() => setStep("movements")}>Choose movements</button>
              {me && <Link to="/today" className="link-button" viewTransition>Skip the setup</Link>}
            </div>
          </>
        ) : (
          <>
            <h1>What would you enjoy?</h1>
            <p>Pick three or more and your week gets some variety. Each one becomes an activity in your library.</p>
            <div className="setup-groups">
              {catalog.disciplines.map((d) => (
                <fieldset key={d.key} className="movements">
                  <legend>{DISCIPLINE_NAMES[d.key]}</legend>
                  <div className="movement-grid">
                    {catalog.movements.filter((m) => m.discipline === d.key).map((m) => (
                      <label key={m.key} onMouseEnter={() => setShown(m.key)}>
                        <input type="checkbox" checked={chosen.includes(m.key)} onFocus={() => setShown(m.key)} onChange={() => toggle(m.key)} />
                        <span><i className="dot" data-discipline={m.discipline} aria-hidden="true" />{m.name}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            <div className="actions">
              <button type="button" className="button button-big" disabled={!chosen.length || build.isPending} onClick={() => build.mutate()}>Build my week</button>
              <button type="button" className="button button-big button-chalk" onClick={() => setStep("goal")}>Back</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
