import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api, type Entry, type Segment } from "../api";
import { localToday } from "../dates";
import { useCatalog, useLibraryRefresh, usePlanRefresh } from "../queries";
import { activityFor, planOn } from "../sessions";
import { Choice, Knot, usePageTitle } from "../ui/kit";

/** Seconds to breathe in, hold, breathe out and hold. */
type Pattern = "long" | "even" | "box";
const PATTERNS: Record<Pattern, { label: string; beats: number[] }> = {
  long: { label: "Long out", beats: [4, 0, 6, 0] },
  even: { label: "Even", beats: [5, 0, 5, 0] },
  box: { label: "Box", beats: [4, 4, 4, 4] },
};
const PHASES = ["Breathe in", "Hold", "Breathe out", "Hold"];
const LENGTHS = [{ value: "1", label: "1 min" }, { value: "3", label: "3 min" }, { value: "5", label: "5 min" }] as const;
const RINGS: Segment[][] = Array.from({ length: 7 }, () => [{ discipline: "recovery", minutes: 40, done: true }]);

const SMALL = 0.62;
const LARGE = 1.05;

/** Where a moment falls in the pattern: the phase, seconds left in it, and how full the lungs are. */
export function breathAt(seconds: number, beats: number[]) {
  let t = seconds % beats.reduce((a, b) => a + b, 0);
  let phase = 0;
  while (t >= beats[phase]) t -= beats[phase++];
  const share = t / beats[phase];
  const eased = 0.5 - 0.5 * Math.cos(share * Math.PI);
  return { phase, left: Math.ceil(beats[phase] - t), full: [eased, 1, 1 - eased, 0][phase] };
}

export function Breathe() {
  usePageTitle("Breathe");
  const [pattern, setPattern] = useState<Pattern>("long");
  const [minutes, setMinutes] = useState<(typeof LENGTHS)[number]["value"]>("1");
  const [state, setState] = useState<"ready" | "going" | "done">("ready");
  const [now, setNow] = useState({ phase: 0, left: 0 });
  const swell = useRef(SMALL + 0.2);

  useEffect(() => {
    if (state !== "going") return;
    const { beats } = PATTERNS[pattern];
    const cycle = beats.reduce((a, b) => a + b, 0);
    // End on a finished breath, not in the middle of one.
    const total = Math.round((Number(minutes) * 60) / cycle) * cycle;
    const began = performance.now();
    let frame = 0;
    const step = () => {
      const t = (performance.now() - began) / 1000;
      if (t >= total) {
        setState("done");
        return;
      }
      const { phase, left, full } = breathAt(t, beats);
      swell.current = SMALL + (LARGE - SMALL) * full;
      setNow((n) => (n.phase === phase && n.left === left ? n : { phase, left }));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [state, pattern, minutes]);

  const { data: catalog } = useCatalog();
  const refreshPlan = usePlanRefresh();
  const refreshLibrary = useLibraryRefresh();
  const keep = useMutation({
    mutationFn: async () => {
      const activity = await activityFor(catalog!.movements.find((m) => m.key === "breathe")!);
      const entry = await planOn(activity, localToday(), Number(minutes));
      return api.post<Entry>(`/entries/${entry.id}/complete`, { minutes: Number(minutes) });
    },
    onSuccess: () => Promise.all([refreshPlan(), refreshLibrary()]),
  });

  return (
    <section className="court breathe">
      <div className="breathe-scene"><Knot days={RINGS} swell={swell} interactive={state !== "going"} /></div>
      <div className="breathe-text">
        {state === "going" ? (
          <>
            {/* Announce the phase, not every second. */}
            <h1 aria-live="polite">{PHASES[now.phase]}</h1>
            <p className="breathe-count" aria-hidden="true">{now.left}</p>
            <button type="button" className="button button-chalk" onClick={() => setState("ready")}>Stop</button>
          </>
        ) : state === "done" ? (
          <>
            <h1>That's it</h1>
            <p>{keep.isSuccess ? "It's in your diary." : "Notice how you feel before you move on."}</p>
            <div className="actions">
              {!keep.isSuccess && <button type="button" className="button" disabled={keep.isPending || !catalog} onClick={() => keep.mutate()}>Add to my diary</button>}
              <button
                type="button" className="button button-chalk"
                onClick={() => {
                  keep.reset();
                  setState("ready");
                }}
              >
                Go again
              </button>
              <Link to="/today" className="button button-chalk" viewTransition>Back to today</Link>
            </div>
          </>
        ) : (
          <>
            <h1>Breathe with the rings</h1>
            <p>In as they grow, out as they shrink. Breathe normally if you feel dizzy.</p>
            <Choice legend="Pattern" options={(Object.keys(PATTERNS) as Pattern[]).map((value) => ({ value, label: PATTERNS[value].label }))} value={pattern} onChange={setPattern} />
            <p className="soft">
              {PATTERNS[pattern].beats.flatMap((s, i) => (s ? [`${PHASES[i].toLowerCase()} for ${s}`] : [])).join(", ").replace(/^b/, "B")} seconds.
            </p>
            <Choice legend="Time" options={LENGTHS} value={minutes} onChange={setMinutes} />
            <button type="button" className="button button-big" onClick={() => setState("going")}>Start</button>
          </>
        )}
      </div>
    </section>
  );
}
