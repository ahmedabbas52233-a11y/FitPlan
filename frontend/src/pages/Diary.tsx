import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { Link } from "react-router";
import { api, type Entry } from "../api";
import { addDays, dayNumber, duration, fullDay, localToday, monthName, weekday } from "../dates";
import { EFFORTS, toSegments } from "../sessions";
import { EditSession } from "../ui/EditSession";
import { DayRing, Loading, Problem, PROGRESS_TABS, Tabs, usePageTitle } from "../ui/kit";

const firstOf = (day: string) => `${day.slice(0, 7)}-01`;

export function Diary() {
  usePageTitle("Diary");
  const today = localToday();
  const [month, setMonth] = useState(firstOf(today));
  const [chosen, setChosen] = useState(today);
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const [editing, setEditing] = useState<Entry | null>(null);

  const { data, error, refetch } = useQuery({
    queryKey: ["diary", month],
    queryFn: () => api.get<Entry[]>(`/diary?month=${month}`),
    placeholderData: keepPreviousData,
  });
  const found = useQuery({
    queryKey: ["diary", "search", q],
    queryFn: () => api.get<Entry[]>(`/diary?q=${encodeURIComponent(q)}`),
    enabled: q !== "",
    placeholderData: keepPreviousData,
  });

  if (error && !data) return <Problem error={error} retry={refetch} />;
  if (!data) return <Loading />;

  const after = firstOf(addDays(month, 32));
  const length = Math.round((Date.parse(after) - Date.parse(month)) / 86_400_000);
  const on = (day: string) => data.filter((e) => e.planned_date === day);
  const show = (to: string) => {
    setMonth(to);
    setChosen(to === firstOf(today) ? today : to);
  };
  const done = data.filter((e) => e.status === "done");
  const minutes = done.reduce((sum, e) => sum + e.minutes, 0);

  return (
    <div className="page page-wide">
      <header className="page-head">
        <h1>Diary</h1>
        <Tabs label="Progress" items={PROGRESS_TABS} />
      </header>
      <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="grow"><span>Search your notes and activities</span><input type="search" maxLength={80} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      </form>

      {q ? (
        <section>
          <h2 className="list-title" role="status">{found.data ? (found.data.length ? `${found.data.length === 50 ? "Latest 50" : found.data.length} found` : `Nothing matches “${q}”`) : "Searching"}</h2>
          {found.data && <Pages entries={found.data} dated onEdit={setEditing} />}
        </section>
      ) : (
        <div className="diary">
          <section aria-label={monthName(month)}>
            <div className="week-nav">
              <button type="button" className="icon-button" aria-label="Previous month" onClick={() => show(firstOf(addDays(month, -1)))}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>
              </button>
              <h2>{monthName(month)}</h2>
              <button type="button" className="icon-button" aria-label="Next month" onClick={() => show(after)}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg>
              </button>
            </div>
            <div className="month-names" aria-hidden="true">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}</div>
            <div className="month">
              {Array.from({ length }, (_, i) => {
                const day = addDays(month, i);
                const entries = on(day);
                const finished = entries.filter((e) => e.status === "done").length;
                return (
                  <button
                    key={day} type="button" style={i === 0 ? { gridColumnStart: weekday(day) + 1 } : undefined}
                    className={day === today ? "is-today" : undefined} aria-pressed={day === chosen} onClick={() => setChosen(day)}
                    aria-label={`${fullDay(day)}: ${entries.length ? `${finished} of ${entries.length} done` : "nothing"}`}
                  >
                    <DayRing segments={toSegments(entries)}>{dayNumber(day)}</DayRing>
                    {entries.some((e) => e.note) && <i className="has-note" />}
                  </button>
                );
              })}
            </div>
            <p className="soft">
              {done.length ? `${done.length === 1 ? "1 session" : `${done.length} sessions`} and ${duration(minutes)} finished this month. A dot marks a note.` : "Nothing finished this month."}
            </p>
          </section>
          <section className="diary-day" aria-live="polite">
            <h2>{fullDay(chosen)}</h2>
            {on(chosen).length ? (
              <Pages entries={on(chosen)} onEdit={setEditing} />
            ) : (
              <p>A blank page. <Link to={`/plan?week=${chosen}`} viewTransition>Open this week in your plan</Link></p>
            )}
          </section>
        </div>
      )}
      {editing && <EditSession entry={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Pages({ entries, dated, onEdit }: { entries: Entry[]; dated?: boolean; onEdit: (e: Entry) => void }) {
  return (
    <ul className="pages">
      {entries.map((e) => (
        <li key={e.id}>
          <i className="dot" data-discipline={e.activity.discipline} aria-hidden="true" />
          <div>
            <strong>{e.activity.title}</strong>
            <p className="soft">
              {dated && `${fullDay(e.planned_date)}. `}
              {duration(e.minutes)}, {e.status}
              {e.effort && `, felt ${EFFORTS[e.effort - 1].label.toLowerCase()}`}
            </p>
            {e.note && <p className="pages-note">{e.note}</p>}
          </div>
          <button type="button" className="link-button" aria-label={`${e.note ? "Edit" : "Add a note"}: ${e.activity.title} on ${fullDay(e.planned_date)}`} onClick={() => onEdit(e)}>{e.note ? "Edit" : "Add a note"}</button>
        </li>
      ))}
    </ul>
  );
}
