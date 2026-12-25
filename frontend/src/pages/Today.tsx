import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Activity, Entry } from "../api";
import { addDays, dayName, dayShort, duration, fullDay, localToday, weekStart } from "../dates";
import { useMe, usePlanRefresh, useSuggestions, useUpdateEntry, useWeek } from "../queries";
import { planOn, segmentsOf, toSegments } from "../sessions";
import { AddSession } from "../ui/AddSession";
import { EditSession } from "../ui/EditSession";
import { DayRing, Figure, Knot, Loading, Problem, Tick, usePageTitle } from "../ui/kit";

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 5 ? "Still up" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
};

export function Today() {
  usePageTitle("Today");
  const today = localToday();
  const start = weekStart(today);
  const { data: me } = useMe();
  const { data: week, error, refetch } = useWeek(start);
  const { data: suggestions, isPending } = useSuggestions();
  const update = useUpdateEntry(start);
  const refresh = usePlanRefresh();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Entry | null>(null);
  const days = useMemo(() => (week ? segmentsOf(week) : []), [week]);

  const startNow = useMutation({
    mutationFn: (a: Activity) => planOn(a, today),
    onSuccess: async (entry) => {
      await refresh();
      await navigate(`/session/${entry.id}`, { viewTransition: true });
    },
  });

  if (error && !week) return <Problem error={error} retry={refetch} />;
  if (!week || isPending) return <Loading />;

  const mine = week.entries.filter((e) => e.planned_date === today && e.status !== "skipped");
  const left = mine.filter((e) => e.status === "planned");
  const next = left[0];
  // Something other than what is already on today's list.
  const others = (suggestions ?? []).filter((a) => !mine.some((e) => e.activity.id === a.id));
  const missed = week.entries.filter((e) => e.planned_date < today && e.status === "planned");
  const isNew = !week.entries.length && !suggestions?.length;
  const minutesLeft = left.reduce((sum, e) => sum + e.minutes, 0);
  const name = me && !me.is_guest ? `, ${me.name.split(" ")[0]}` : "";

  return (
    <>
      <section className="court today-hero">
        <div className="today-text">
          <p>{fullDay(today)}</p>
          <h1>{greeting()}{name}</h1>
          {isNew ? (
            <>
              <p className="today-line">Tell FitPlan what you like, and it builds your first week. It takes a minute.</p>
              <div className="actions">
                <Link to="/welcome" className="button button-big" viewTransition>Set up my week</Link>
                <Link to="/example" className="button button-big button-chalk" viewTransition>See an example</Link>
              </div>
            </>
          ) : next ? (
            <>
              <p className="today-line">
                {left.length === 1 ? "One session" : `${left.length} sessions`} to go, {duration(minutesLeft)} in all. First up: {next.activity.title}.
              </p>
              <div className="actions"><Link to={`/session/${next.id}`} className="button button-big" viewTransition>Start {next.activity.title}</Link></div>
            </>
          ) : (
            <>
              <p className="today-line">{mine.length ? "Everything for today is done. The rest of the day is yours." : "Nothing planned today. Rest counts, or do something small."}</p>
              <div className="actions">
                <button type="button" className="button button-big" onClick={() => setAdding(true)}>Add a session</button>
                <Link to="/breathe" className="button button-big button-chalk" viewTransition>Breathe for a minute</Link>
              </div>
            </>
          )}
        </div>
        <div className="today-scene">
          {next ? <Figure movement={next.activity.movement} discipline={next.activity.discipline} progress={mine.length ? 1 - left.length / mine.length : 0} /> : <Knot days={days} />}
        </div>
      </section>

      <div className="today-body">
        <section>
          <div className="page-head">
            <h2>Today</h2>
            {(next || mine.length > 0) && <button type="button" className="button button-quiet" onClick={() => setAdding(true)}>Add a session</button>}
          </div>
          {mine.length ? (
            <ul className="agenda">
              {mine.map((e) => (
                <li key={e.id} data-discipline={e.activity.discipline}>
                  <Tick title={e.activity.title} done={e.status === "done"} onClick={() => update.mutate({ id: e.id, status: e.status === "done" ? "planned" : "done" })} />
                  <button type="button" className="agenda-title" onClick={() => setEditing(e)}>{e.activity.title}</button>
                  <span className="soft">{duration(e.minutes)}</span>
                  {e.status !== "done" && <Link to={`/session/${e.id}`} aria-label={`Start ${e.activity.title}`} viewTransition>Start</Link>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="soft">No sessions today.</p>
          )}
        </section>

        <section>
          <div className="page-head">
            <h2>This week</h2>
            <Link to="/plan" viewTransition>Open the plan</Link>
          </div>
          <ol className="ring-row">
            {Array.from({ length: 7 }, (_, i) => {
              const day = addDays(start, i);
              const segments = toSegments(week.entries.filter((e) => e.planned_date === day));
              const done = segments.filter((s) => s.done).length;
              return (
                <li key={day} className={day === today ? "is-today" : undefined}>
                  <DayRing segments={segments}>{dayShort(day)}</DayRing>
                  <span className="visually-hidden">{dayName(day)}: {segments.length ? `${done} of ${segments.length} done` : "rest"}</span>
                </li>
              );
            })}
          </ol>
          <p className="soft">
            {week.done_minutes} of {week.goal} minutes done
            {week.streak > 1 && `, ${week.streak} days in a row`}.
          </p>
        </section>

        {missed.length > 0 && (
          <section>
            <h2>Left from earlier this week</h2>
            <ul className="agenda">
              {missed.map((e) => (
                <li key={e.id} data-discipline={e.activity.discipline}>
                  <i className="dot" data-discipline={e.activity.discipline} aria-hidden="true" />
                  <span className="agenda-title">{e.activity.title}</span>
                  <span className="soft">{dayName(e.planned_date)}, {duration(e.minutes)}</span>
                  <span className="agenda-actions">
                    <button type="button" className="link-button" aria-label={`Move to today: ${e.activity.title}`} onClick={() => update.mutate({ id: e.id, planned_date: today })}>Move to today</button>
                    <button type="button" className="link-button" aria-label={`Skip ${e.activity.title}`} onClick={() => update.mutate({ id: e.id, status: "skipped" })}>Skip</button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {others.length > 0 && (
          <section>
            <div className="page-head">
              <h2>In the mood for something else?</h2>
              <Link to="/coach" viewTransition>Ask the coach</Link>
            </div>
            <ul className="agenda">
              {others.map((a) => (
                <li key={a.id} data-discipline={a.discipline}>
                  <i className="dot" data-discipline={a.discipline} aria-hidden="true" />
                  <span className="agenda-title">{a.title}</span>
                  <span className="soft">{duration(a.minutes)}. {a.reason}</span>
                  <button type="button" className="link-button" disabled={startNow.isPending} aria-label={`Start now: ${a.title}`} onClick={() => startNow.mutate(a)}>Start now</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {adding && <AddSession day={today} onClose={() => setAdding(false)} />}
      {editing && <EditSession entry={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
