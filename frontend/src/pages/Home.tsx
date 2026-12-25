import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import type { Segment } from "../api";
import { useCatalog, useMe } from "../queries";
import { DISCIPLINE_NAMES, DisciplineTag, Figure, Knot, usePageTitle } from "../ui/kit";

/** An example week, labelled as one on the page. */
const EXAMPLE: Segment[][] = [
  [{ discipline: "cardio", minutes: 35, done: true }],
  [{ discipline: "strength", minutes: 20, done: true }, { discipline: "flexibility", minutes: 10, done: true }],
  [{ discipline: "recovery", minutes: 15, done: true }],
  [{ discipline: "cardio", minutes: 45, done: true }],
  [{ discipline: "balance", minutes: 20, done: true }],
  [{ discipline: "strength", minutes: 25, done: true }, { discipline: "cardio", minutes: 20, done: true }],
  [{ discipline: "flexibility", minutes: 20, done: true }],
];
const PLANNED = EXAMPLE.map((day) => day.map((s) => ({ ...s, done: false })));
const EMPTY: Segment[][] = EXAMPLE.map(() => []);

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

export function Home() {
  usePageTitle("Plan your week of movement");
  const { data: me } = useMe();
  const story = useRef<HTMLElement>(null);
  const fold = useRef(1);
  const narrow = useSyncExternalStore(watchScreen, () => narrowScreen.matches);
  const [stage, setStage] = useState(0);

  // Scrolling is the timeline: the knot opens into seven days, fills up, and ties itself again.
  useEffect(() => {
    const update = () => {
      const section = story.current;
      if (!section) return;
      const p = -section.getBoundingClientRect().top / innerHeight; // in screens
      fold.current = p < 2.4 ? 1 - smooth((p - 0.15) / 0.75) : smooth((p - 2.45) / 0.55);
      setStage(p < 0.5 ? 0 : p < 1.45 ? 1 : p < 2.1 ? 2 : 3);
    };
    update();
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    return () => {
      removeEventListener("scroll", update);
      removeEventListener("resize", update);
    };
  }, []);

  return (
    <div className="home">
      <section className="story" ref={story}>
        <div className="story-stage">
          <Knot days={[EXAMPLE, EMPTY, PLANNED, EXAMPLE][stage]} fold={fold} offset={narrow ? TALL : WIDE} size={0.9} />
        </div>
        <div className="story-hero">
          <h1>Seven days, tied together</h1>
          <p>
            FitPlan turns your week of movement into seven linked rings. Plan a session, do it, and that day's ring fills.
          </p>
          <div className="actions">
            <Link to={me ? "/today" : "/welcome"} className="button button-big" viewTransition>{me ? "Go to today" : "Plan my week"}</Link>
            <Link to="/example" className="button button-big button-chalk" viewTransition>See an example</Link>
          </div>
          <p className="story-hint">Example week. Drag it: the rings turn through a <Link to="/fourth-dimension" viewTransition>fourth dimension</Link>.</p>
        </div>
        <div className="story-step">
          <h2>Untie it, and it's just a week</h2>
          <p>Each ring is one day, Monday to Sunday. No account needed to start.</p>
        </div>
        <div className="story-step">
          <h2>Give each day something small</h2>
          <p>Place sessions yourself, or let FitPlan build a week that reaches your goal and rests you after the hard days.</p>
        </div>
        <div className="story-step">
          <h2>Do them, and it holds</h2>
          <p>Finished sessions fill their ring. Skip one, move one: the rest of the week stays linked.</p>
        </div>
      </section>
      <Movements />
      <Tour />
      <section className="closing">
        <h2>Start with ten minutes</h2>
        <p>Pick a day and one movement. Your plan is saved in this browser until you want an account.</p>
        <Link to={me ? "/today" : "/welcome"} className="button button-big" viewTransition>{me ? "Go to today" : "Plan my week"}</Link>
      </section>
    </div>
  );
}

const STOPS = [
  { to: "/today", title: "Today", text: "What's next, what's left, and one button to start." },
  { to: "/plan", title: "Your week", text: "Drag sessions between days, or let FitPlan fill the gaps." },
  { to: "/diary", title: "Diary", text: "A month of rings, with the notes you left yourself." },
  { to: "/coach", title: "Coach", text: "Say how you feel, and it finds a session that fits." },
  { to: "/breathe", title: "Breathe", text: "One, three or five minutes, paced by the rings." },
];

function Tour() {
  return (
    <section className="tour">
      <h2>One place for the whole week</h2>
      <ul>
        {STOPS.map((s) => (
          <li key={s.to}>
            <Link to={s.to} viewTransition>{s.title}</Link>
            <p>{s.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Beside the words on a wide screen, above them on a phone. */
const WIDE: [number, number] = [0.23, 0];
const TALL: [number, number] = [0, 0.2];
const narrowScreen = matchMedia("(max-width: 800px)");
const watchScreen = (listener: () => void) => {
  narrowScreen.addEventListener("change", listener);
  return () => narrowScreen.removeEventListener("change", listener);
};

function Movements() {
  const { data } = useCatalog();
  const [key, setKey] = useState("star_jump");
  const movements = data?.movements ?? [];
  const current = movements.find((m) => m.key === key);

  return (
    <section className="try" id="movements">
      <div className="try-figure">{current && <Figure movement={current.key} discipline={current.discipline} progress={1} />}</div>
      <div className="try-text">
        <h2>Someone to move with</h2>
        <p>Every session has a figure that shows the movement and a circle that counts your time. Pick one to see it.</p>
        <div className="try-list">
          {(Object.keys(DISCIPLINE_NAMES) as (keyof typeof DISCIPLINE_NAMES)[]).map((discipline) => (
            <div key={discipline} className="try-group">
              <DisciplineTag value={discipline} />
              <div>
                {movements.filter((m) => m.discipline === discipline).map((m) => (
                  <button key={m.key} type="button" className="chip" aria-pressed={m.key === key} onClick={() => setKey(m.key)}>
                    {m.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {current && <Link to={`/movements/${current.key}`} viewTransition>See how to do {current.name.toLowerCase()}</Link>}
        {current && <ul className="cues">{current.cues.map((cue) => <li key={cue}>{cue}</li>)}</ul>}
      </div>
    </section>
  );
}
