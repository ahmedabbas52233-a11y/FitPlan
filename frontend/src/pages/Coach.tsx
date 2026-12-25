import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { api, type Discipline, type Entry } from "../api";
import { duration, localToday } from "../dates";
import { useCatalog, useLibraryRefresh, usePlanRefresh } from "../queries";
import { activityFor, planOn } from "../sessions";
import { Figure, usePageTitle } from "../ui/kit";
import { toast } from "../ui/toast";

interface Pick {
  activity_id: number | null;
  movement: string;
  title: string;
  discipline: Discipline;
  minutes: number;
  reason: string;
}
interface Answer {
  reply: string;
  picks: Pick[];
  source: "ai" | "rules" | "safety";
}

const IDEAS = ["20 minutes, but my legs are tired", "Stiff from sitting all day", "Something hard, I have energy", "Stressed, help me wind down"];

/** Say how you feel, get a session that fits. */
export function Coach() {
  usePageTitle("Coach");
  const navigate = useNavigate();
  const { data: catalog } = useCatalog();
  const { data: info } = useQuery({ queryKey: ["coach"], queryFn: () => api.get<{ ai: boolean }>("/coach"), staleTime: Infinity });
  const refreshPlan = usePlanRefresh();
  const refreshLibrary = useLibraryRefresh();
  const [message, setMessage] = useState("");
  const [shown, setShown] = useState(0);

  const ask = useMutation({
    mutationFn: (text: string) => api.post<Answer>("/coach", { message: text }),
    onSuccess: () => setShown(0),
  });
  const plan = useMutation({
    mutationFn: async ({ pick }: { pick: Pick; start: boolean }) => {
      // A movement nobody has added yet becomes an activity first.
      const activity = pick.activity_id
        ? { id: pick.activity_id }
        : await activityFor(catalog!.movements.find((m) => m.key === pick.movement)!);
      return planOn(activity, localToday(), pick.minutes);
    },
    onSuccess: async (entry: Entry, { start }) => {
      await Promise.all([refreshPlan(), refreshLibrary()]);
      if (start) await navigate(`/session/${entry.id}`, { viewTransition: true });
      else toast(`${entry.activity.title} is on today's list.`);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (message.trim()) ask.mutate(message.trim());
  };

  // On a phone the answer lands below the fold, so bring it into view.
  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ask.data) result.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [ask.data]);

  const answer = ask.data;
  const current = answer?.picks[shown];
  return (
    <section className="court coach">
      <div className="coach-scene">
        <Figure movement={current?.movement ?? "breathe"} discipline={current?.discipline ?? "recovery"} progress={current ? 1 : 0} />
      </div>
      <div className="coach-text">
        <h1>How are you today?</h1>
        <form className="form" onSubmit={submit}>
          <label htmlFor="coach">Say how you feel and how much time you have.</label>
          <textarea
            id="coach" rows={2} maxLength={400} required value={message} onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
            }}
          />
          <div className="coach-ideas">
            {IDEAS.map((idea) => (
              <button
                key={idea} type="button" className="chip"
                onClick={() => {
                  setMessage(idea);
                  ask.mutate(idea);
                }}
              >
                {idea}
              </button>
            ))}
          </div>
          <button className="button button-big" disabled={ask.isPending}>{ask.isPending ? "Thinking" : "Find a session"}</button>
        </form>

        <div className="coach-answer" ref={result} aria-live="polite">
          {answer && (
            <>
              <p className="coach-reply">{answer.reply}</p>
              {answer.picks.length > 0 && (
                <ul>
                  {answer.picks.map((p, i) => (
                    <li key={`${p.movement}-${p.title}`} onMouseEnter={() => setShown(i)} onFocus={() => setShown(i)}>
                      <i className="dot" data-discipline={p.discipline} aria-hidden="true" />
                      <div>
                        <strong>{p.title}, {duration(p.minutes)}</strong>
                        <p className="soft">{p.reason}</p>
                      </div>
                      <span className="agenda-actions">
                        <button type="button" className="link-button" disabled={plan.isPending} aria-label={`Start ${p.title}`} onClick={() => plan.mutate({ pick: p, start: true })}>Start</button>
                        <button type="button" className="link-button" disabled={plan.isPending} aria-label={`Add to today: ${p.title}`} onClick={() => plan.mutate({ pick: p, start: false })}>Add to today</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
        <p className="soft">
          {info?.ai
            ? "Your message, activity names and this week's minutes go to an AI service. Your name and notes don't. It can be wrong, so stop if something hurts."
            : "The coach is a set of simple rules, not a doctor. Stop if something hurts."}
        </p>
      </div>
    </section>
  );
}
