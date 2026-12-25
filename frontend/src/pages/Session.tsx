import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { api, type Entry } from "../api";
import { dayName, duration, localToday, weekday, weekStart } from "../dates";
import { useCatalog, usePlanRefresh, useWeek } from "../queries";
import { EFFORTS, segmentsOf } from "../sessions";
import { Choice, Field, Figure, Knot, Loading, Problem, usePageTitle } from "../ui/kit";
import { toast, Toasts } from "../ui/toast";

interface Clock {
  /** Milliseconds counted before the last pause. */
  banked: number;
  /** When the clock last started, or null while paused. */
  since: number | null;
}

const elapsed = (c: Clock) => c.banked + (c.since === null ? 0 : Date.now() - c.since);

/** The clock counts from timestamps and survives a reload, a locked phone or a sleeping tab. */
function useClock(id: string) {
  const key = `fitplan-session-${id}`;
  const [clock, setClock] = useState<Clock>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (saved && typeof saved.banked === "number") return saved;
    } catch {
      // Unreadable or blocked storage: start from zero.
    }
    return { banked: 0, since: null };
  });
  const [, tick] = useState(0);
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(clock));
    } catch {
      // The clock still runs, it just won't survive a reload.
    }
    if (clock.since === null) return;
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, [clock, key]);
  return {
    running: clock.since !== null,
    ms: elapsed(clock),
    start: () => setClock((c) => (c.since === null ? { ...c, since: Date.now() } : c)),
    pause: () => setClock((c) => ({ banked: elapsed(c), since: null })),
    forget: () => {
      try {
        sessionStorage.removeItem(key);
      } catch {
        // Nothing was stored.
      }
    },
  };
}

/** Keep the phone awake while a session runs. Not every browser can. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let over = false;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((l) => (over ? void l.release() : (lock = l))).catch(() => {});
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, [active]);
}

const clockFace = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function Session() {
  const { id = "" } = useParams();
  const { data: entry, error, refetch } = useQuery({ queryKey: ["entry", id], queryFn: () => api.get<Entry>(`/entries/${id}`) });
  usePageTitle(entry?.activity.title ?? "Session");
  return (
    <main className="court session">
      <Link to="/today" className="session-exit" viewTransition>Leave session</Link>
      {error ? <Problem error={error} retry={refetch} /> : entry ? (
        entry.status === "done" ? <Finished key={entry.id} entry={entry} /> : <Guided key={entry.id} entry={entry} />
      ) : (
        <Loading />
      )}
      <Toasts />
    </main>
  );
}

function Guided({ entry }: { entry: Entry }) {
  const { data: catalog } = useCatalog();
  const clock = useClock(String(entry.id));
  const [finishing, setFinishing] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  useWakeLock(clock.running);

  const goal = entry.minutes * 60_000;
  const progress = Math.min(1, clock.ms / goal);
  const complete = clock.ms >= goal;
  const cues = catalog?.movements.find((m) => m.key === entry.activity.movement)?.cues ?? [];
  const cue = cues[Math.floor(clock.ms / 15_000) % Math.max(1, cues.length)];

  const told = useRef(false);
  useEffect(() => {
    if (complete && clock.running && !told.current) {
      told.current = true;
      setAnnouncement("Time's up. Finish when you're ready.");
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [complete, clock.running]);

  const started = clock.ms > 0;
  return (
    <>
      <div className="session-figure">
        <Figure movement={entry.activity.movement} discipline={entry.activity.discipline} progress={progress} paused={started && !clock.running} />
      </div>
      <div className="session-panel">
        <h1>{entry.activity.title}</h1>
        {finishing ? (
          <Finish entry={entry} suggested={started ? Math.max(1, Math.round(clock.ms / 60_000)) : entry.minutes} forget={clock.forget} onBack={() => setFinishing(false)} />
        ) : (
          <>
            <p className="session-clock" role="timer">
              {complete ? `+${clockFace(clock.ms - goal)}` : clockFace(goal - clock.ms)}
            </p>
            <p className="session-cue">{complete ? "You did all of it. Finish when you're ready." : cue}</p>
            <p className="visually-hidden" role="status">{announcement}</p>
            <div className="actions">
              {clock.running ? (
                <button type="button" className="button button-big button-chalk" onClick={clock.pause}>Pause</button>
              ) : (
                <button type="button" className="button button-big" onClick={clock.start}>{started ? "Resume" : "Start"}</button>
              )}
              <button
                type="button" className={`button button-big ${complete ? "" : "button-chalk"}`}
                onClick={() => {
                  clock.pause();
                  setFinishing(true);
                }}
              >
                {started ? "Finish" : "I already did it"}
              </button>
            </div>
            {entry.activity.description && <p className="session-about">{entry.activity.description}</p>}
          </>
        )}
      </div>
    </>
  );
}

interface FinishProps {
  entry: Entry;
  suggested: number;
  forget: () => void;
  onBack: () => void;
}

function Finish({ entry, suggested, forget, onBack }: FinishProps) {
  const refresh = usePlanRefresh();
  const [minutes, setMinutes] = useState(Math.min(600, suggested));
  const [effort, setEffort] = useState<string | null>(null);
  const [note, setNote] = useState(entry.note);
  const save = useMutation({
    mutationFn: () => api.post<Entry>(`/entries/${entry.id}/complete`, { minutes, effort: effort ? Number(effort) : null, note }),
    onSuccess: async () => {
      forget();
      if (entry.planned_date > localToday()) toast("Moved to today, because that's when you did it.");
      await refresh(); // the session comes back as done, and the page moves on to the result
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <form className="form" onSubmit={submit}>
      <Choice legend="How hard was it?" options={EFFORTS} value={effort} onChange={setEffort} />
      <Field label="Minutes">
        {(p) => (
          <input
            {...p} type="number" required min={1} max={600} className="input-short"
            value={minutes || ""} onChange={(e) => setMinutes(e.target.valueAsNumber || 0)}
          />
        )}
      </Field>
      <Field label="Diary note" hint="Optional.">
        {(p) => <textarea {...p} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <div className="actions">
        <button className="button button-big" disabled={save.isPending}>Save session</button>
        <button type="button" className="button button-big button-chalk" onClick={onBack}>Keep going</button>
      </div>
    </form>
  );
}

/** What the session did for the week, shown on the ring it filled. */
function Finished({ entry }: { entry: Entry }) {
  const { data: week } = useWeek(weekStart(entry.planned_date));
  if (!week) return <Loading />;
  const reached = week.done_minutes >= week.goal;
  const tipped = reached && week.done_minutes - entry.minutes < week.goal;
  const next = week.entries.find((e) => e.planned_date === entry.planned_date && e.planned_date <= week.today && e.status === "planned");
  return (
    <>
      <div className="session-figure"><Knot days={segmentsOf(week)} focus={tipped ? null : weekday(entry.planned_date)} push={tipped ? 3 : 1.6} /></div>
      <div className="session-panel">
        <h1>{tipped ? "Goal reached" : `${dayName(entry.planned_date)} just got stronger`}</h1>
        <p className="session-cue">
          {entry.activity.title}, {duration(entry.minutes)}. That makes {week.done_minutes} of {week.goal} minutes this week.
        </p>
        <div className="goal-bar"><i style={{ width: `${week.percent}%` }} /></div>
        <div className="actions">
          {next && <Link to={`/session/${next.id}`} className="button button-big" viewTransition>Next: {next.activity.title}</Link>}
          <Link to="/today" className={`button button-big ${next ? "button-chalk" : ""}`} viewTransition>Back to today</Link>
          <Link to="/plan" className="button button-big button-chalk" viewTransition>See my week</Link>
        </div>
      </div>
    </>
  );
}
