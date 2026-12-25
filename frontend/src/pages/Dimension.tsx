import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { Segment } from "../api";
import { useReducedMotion } from "../settings";
import type { Turn } from "../three/knot-math";
import { Choice, Knot, usePageTitle } from "../ui/kit";

const RINGS: Segment[][] = (["cardio", "strength", "recovery", "flexibility", "balance", "cardio", "strength"] as const).map(
  (discipline, i) => [{ discipline, minutes: 30 + (i % 3) * 15, done: true }],
);
const COLOURS = [{ value: "days", label: "By day" }, { value: "w", label: "By fourth coordinate" }] as const;
const FULL = Math.PI * 2;
const wrap = (a: number) => ((a % FULL) + FULL) % FULL;
type Dial = "xy" | "zw" | "fold";

/** A hands-on explanation of the shape behind every week. */
export function Dimension() {
  usePageTitle("The fourth dimension");
  const still = useReducedMotion();
  const turn = useRef<Turn>({ xy: 0.4, zw: 0.9 });
  const fold = useRef(1);
  const dials = { xy: useRef<HTMLInputElement>(null), zw: useRef<HTMLInputElement>(null), fold: useRef<HTMLInputElement>(null) };
  const [colour, setColour] = useState<(typeof COLOURS)[number]["value"]>("days");
  const [running, setRunning] = useState<"xy" | "zw" | null>("zw");
  const goal = useRef<number | null>(null); // where the fold is heading

  // The scene reads the refs on every frame, so moving a slider never re-renders the page.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const step = (time: number) => {
      const dt = Math.min(0.05, (time - last) / 1000);
      last = time;
      if (running && !still) turn.current[running] += dt * 0.5;
      if (goal.current !== null) {
        const gap = goal.current - fold.current;
        fold.current = still || Math.abs(gap) < 0.004 ? goal.current : fold.current + Math.sign(gap) * Math.min(Math.abs(gap), dt * 0.7);
        if (fold.current === goal.current) goal.current = null;
        if (still) dispatchEvent(new Event("knot-wake"));
      }
      for (const key of ["xy", "zw"] as const) {
        const dial = dials[key].current;
        if (dial && document.activeElement !== dial) dial.value = String((wrap(turn.current[key]) / FULL) * 360);
      }
      if (dials.fold.current) dials.fold.current.value = String(fold.current * 100);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [running, still]);

  const set = (dial: Dial, value: number) => {
    if (dial === "fold") {
      goal.current = null;
      fold.current = value / 100;
    } else {
      setRunning(null);
      turn.current[dial] = (value / 360) * FULL;
    }
    dispatchEvent(new Event("knot-wake"));
  };
  const show = (dial: "xy" | "zw" | null, to: number) => {
    setRunning(dial);
    goal.current = to;
    document.getElementById("dimension-scene")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const slider = (dial: Dial, label: string, max: number) => (
    <label>
      <span>{label}</span>
      <input ref={dials[dial]} type="range" min={0} max={max} defaultValue={0} onInput={(e) => set(dial, Number(e.currentTarget.value))} />
    </label>
  );

  return (
    <div className="court dimension">
      <div className="dimension-scene" id="dimension-scene">
        <Knot days={RINGS} turn={turn} fold={fold} showW={colour === "w"} size={0.98} rowAt={0} />
      </div>
      <div className="dimension-text">
        <h1>Your week lives in four dimensions</h1>
        <p>The rings are circles on a sphere, but the sphere has one more direction than space does. You see its shadow in 3D. Turn it yourself:</p>
        <div className="dials">
          {slider("zw", "Turn through the fourth dimension", 360)}
          {slider("xy", "Turn in ordinary space", 360)}
          {slider("fold", "From seven days to one knot", 100)}
        </div>
        <Choice legend="Colour the rings" options={COLOURS} value={colour} onChange={setColour} />
        <section>
          <h2>Inside becomes outside</h2>
          <p>An ordinary turn moves the whole knot like a wheel. A turn through the fourth dimension makes each ring swell, roll over and pass through the middle, and no ring ever cuts another.</p>
          <div className="actions">
            <button type="button" className="button button-chalk" onClick={() => show("xy", 1)}>Ordinary turn</button>
            <button type="button" className="button button-chalk" onClick={() => show("zw", 1)}>Fourth dimension</button>
          </div>
        </section>
        <section>
          <h2>Every day holds every other day</h2>
          <p>Any two of the seven rings are linked exactly once. You can't lift one out without cutting it, which is how a week works too.</p>
          <div className="actions">
            <button type="button" className="button button-chalk" onClick={() => show(null, 0)}>Untie it</button>
            <button type="button" className="button button-chalk" onClick={() => show("zw", 1)}>Tie it again</button>
          </div>
        </section>
        <section>
          <h2>For the curious</h2>
          <p>
            These are seven fibres of the Hopf fibration, which Heinz Hopf described in 1931. They lie on a Clifford torus, and stereographic projection carries them into 3D, where circles stay circles.{" "}
            <a href="https://en.wikipedia.org/wiki/Hopf_fibration" target="_blank" rel="noreferrer">Read more on Wikipedia</a>
          </p>
        </section>
        <Link to="/today" className="button button-big" viewTransition>Fill my own rings</Link>
      </div>
    </div>
  );
}
