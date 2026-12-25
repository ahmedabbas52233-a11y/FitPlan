import {
  DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, ApiError, type ChangedWeek, type Entry, type Status, type Week } from "../api";
import { addDays, dayName, dayNumber, dayShort, duration, fullDay, localToday, weekLabel, weekStart } from "../dates";
import { usePlanRefresh, useUpdateEntry, useWeek, type EntryChanges } from "../queries";
import { segmentsOf } from "../sessions";
import { AddSession } from "../ui/AddSession";
import { EditSession } from "../ui/EditSession";
import { Knot, Loading, Problem, Tick, usePageTitle } from "../ui/kit";
import { toast } from "../ui/toast";

const VALID_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function Plan() {
  usePageTitle("Plan");
  const [params, setParams] = useSearchParams();
  const asked = params.get("week");
  const start = weekStart(asked && VALID_DAY.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : localToday());
  const { data: week, error, refetch } = useWeek(start);
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const update = useUpdateEntry(start);

  if (error && !week) return <Problem error={error} retry={refetch} />;
  if (!week) return <Loading />;

  const go = (to: string) => setParams(to === weekStart(week.today) ? {} : { week: to });
  return (
    <>
      <WeekHero week={week} focus={focus} setFocus={setFocus} go={go} />
      <Toolbar week={week} onAdd={() => setAdding(week.start <= week.today && week.today <= addDays(week.start, 6) ? week.today : week.start)} />
      <Board week={week} focus={focus} setFocus={setFocus} onChange={(id, changes) => update.mutate({ id, ...changes })} onAdd={setAdding} onEdit={setEditing} />
      {adding && <AddSession day={adding} onClose={() => setAdding(null)} />}
      {editing && <EditSession entry={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

interface HeroProps {
  week: Week;
  focus: number | null;
  setFocus: (day: number | null) => void;
  /** Leave out to hide the arrows. */
  go?: (start: string) => void;
}

export function WeekHero({ week, focus, setFocus, go }: HeroProps) {
  const labels = useRef<(HTMLElement | null)[]>([]);
  const days = useMemo(() => segmentsOf(week), [week]);
  const change = week.done_minutes - week.last_week_minutes;
  const isNow = week.start === weekStart(week.today);

  return (
    <section className="court week-hero">
      <div className="week-hero-text">
        <nav className={go ? "week-nav" : "week-nav week-nav-plain"} aria-label="Week">
          {go && (
            <button type="button" className="icon-button" aria-label="Previous week" onClick={() => go(addDays(week.start, -7))}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>
            </button>
          )}
          <span>{weekLabel(week.start)}</span>
          {go && (
            <button type="button" className="icon-button" aria-label="Next week" onClick={() => go(addDays(week.start, 7))}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg>
            </button>
          )}
          {go && !isNow && <button type="button" className="link-button" onClick={() => go(weekStart(week.today))}>Go to this week</button>}
        </nav>
        <h1>{week.headline}</h1>
        <p>{week.detail}</p>
        <div className="goal">
          <p>
            <strong>{week.done_minutes}</strong> of {week.goal} minutes
          </p>
          <div className="goal-bar" role="progressbar" aria-label="Weekly goal" aria-valuenow={week.percent} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${week.percent}%` }} />
          </div>
        </div>
        <p className="week-facts">
          {week.streak > 0 && <span>{week.streak === 1 ? "1 day" : `${week.streak} days`} in a row</span>}
          {(week.done_minutes > 0 || week.last_week_minutes > 0) && (
            <span>
              {change === 0 ? "Level with the week before" : `${duration(Math.abs(change))} ${change > 0 ? "more" : "less"} than the week before`}
            </span>
          )}
        </p>
      </div>
      <div className="week-hero-knot">
        <Knot days={days} labels={labels} focus={focus} size={0.92} />
        {days.map((segments, i) => {
          const day = addDays(week.start, i);
          const done = segments.reduce((sum, s) => sum + (s.done ? s.minutes : 0), 0);
          const total = segments.reduce((sum, s) => sum + s.minutes, 0);
          return (
            <button
              key={i}
              ref={(el) => {
                labels.current[i] = el;
              }}
              type="button"
              className="ring-label"
              aria-label={`${dayShort(day)}: ${total ? `${done} of ${total} minutes done` : "nothing planned"}. Show this day.`}
              aria-pressed={focus === i}
              onClick={() => {
                setFocus(focus === i ? null : i);
                if (focus !== i) document.getElementById(`day-${i}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
              }}
            >
              {dayShort(day)}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Toolbar({ week, onAdd }: { week: Week; onAdd: () => void }) {
  const client = useQueryClient();
  const refresh = usePlanRefresh();
  const navigate = useNavigate();
  const over = addDays(week.start, 6) < week.today;
  const run = (path: string, none: string, some: (n: number) => string) => ({
    mutationFn: () => api.post<ChangedWeek>(path, { week: week.start }),
    onSuccess: async (result: ChangedWeek) => {
      client.setQueryData(["week", week.start], result.week);
      await refresh();
      toast(result.added ? some(result.added) : none);
    },
  });
  const count = (n: number) => (n === 1 ? "1 session" : `${n} sessions`);
  const auto = useMutation({
    ...run("/week/auto-plan", "This week already has enough planned for your goal.", (n) => `${count(n)} added. Move or swap any you like.`),
    onError: (error) => {
      // An empty library has nothing to plan with, and the setup fills it.
      if (error instanceof ApiError && error.status === 409) void navigate("/welcome", { viewTransition: true });
      else toast(error.message, "error");
    },
  });
  const copy = useMutation(run("/week/copy-last", "There is nothing new to copy from the week before.", (n) => `${count(n)} copied from the week before.`));

  return (
    <div className="toolbar">
      <button type="button" className="button" onClick={onAdd}>Add a session</button>
      <button type="button" className="button button-quiet" disabled={over || auto.isPending} onClick={() => auto.mutate()}>Plan my week for me</button>
      <button type="button" className="button button-quiet" disabled={copy.isPending} onClick={() => copy.mutate()}>Copy the week before</button>
    </div>
  );
}

interface BoardProps {
  week: Week;
  focus: number | null;
  setFocus: (day: number | null) => void;
  onChange: (id: number, changes: EntryChanges) => void;
  /** Without these two, sessions can be moved and ticked off but not added or opened. */
  onAdd?: (day: string) => void;
  onEdit?: (entry: Entry) => void;
}

export function Board({ week, focus, setFocus, onChange, onAdd, onEdit }: BoardProps) {
  const [held, setHeld] = useState<Entry | null>(null);
  // Mouse drags start after a few pixels; touch needs a short hold, so the page still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  const drop = ({ active, over }: DragEndEvent) => {
    setHeld(null);
    const entry = week.entries.find((e) => e.id === active.id);
    const day = over?.id as string | undefined;
    if (!entry || !day || day === entry.planned_date) return;
    if (entry.status === "done" && day > week.today) {
      toast("A finished session can't move to a later day.", "error");
      return;
    }
    onChange(entry.id, { planned_date: day });
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={({ active }) => setHeld(week.entries.find((e) => e.id === active.id) ?? null)}
      onDragEnd={drop}
      onDragCancel={() => setHeld(null)}
    >
      <section className="board" aria-label="Your week">
        {Array.from({ length: 7 }, (_, i) => {
          const day = addDays(week.start, i);
          return (
            <Lane
              key={day} index={i} day={day} today={week.today} focused={focus === i} onFocus={setFocus}
              entries={week.entries.filter((e) => e.planned_date === day)} onAdd={onAdd} onEdit={onEdit}
              onStatus={(entry, status) => onChange(entry.id, { status })}
            />
          );
        })}
      </section>
      <DragOverlay dropAnimation={null}>{held && <Card entry={held} today={week.today} lifted />}</DragOverlay>
    </DndContext>
  );
}

interface LaneProps {
  index: number;
  day: string;
  today: string;
  focused: boolean;
  entries: Entry[];
  onFocus: (day: number | null) => void;
  onAdd?: (day: string) => void;
  onEdit?: (entry: Entry) => void;
  onStatus: (entry: Entry, status: Status) => void;
}

function Lane({ index, day, today, focused, entries, onFocus, onAdd, onEdit, onStatus }: LaneProps) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  const minutes = entries.reduce((sum, e) => sum + (e.status === "skipped" ? 0 : e.minutes), 0);
  const classes = ["lane", day === today && "lane-today", isOver && "lane-over", focused && "lane-focus"].filter(Boolean).join(" ");
  return (
    <section
      ref={setNodeRef} id={`day-${index}`} className={classes} aria-label={fullDay(day)}
      onMouseEnter={() => onFocus(index)} onMouseLeave={() => onFocus(null)}
    >
      <header>
        <h2>
          <span className="lane-name">{dayShort(day)}</span> <span className="lane-number">{dayNumber(day)}</span>
        </h2>
        <span className="soft">{day === today && "Today"}{day === today && minutes > 0 && ", "}{minutes > 0 && duration(minutes)}</span>
      </header>
      <ul>
        {entries.map((entry) => (
          <DraggableCard key={entry.id} entry={entry} today={today} onEdit={onEdit} onStatus={onStatus} />
        ))}
      </ul>
      {onAdd && (
        <button type="button" className="lane-add" aria-label={`Add a session on ${dayName(day)}`} onClick={() => onAdd(day)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
        </button>
      )}
    </section>
  );
}

interface CardProps {
  entry: Entry;
  today: string;
  lifted?: boolean;
  onEdit?: (entry: Entry) => void;
  onStatus?: (entry: Entry, status: Status) => void;
}

function DraggableCard(props: CardProps) {
  // Dragging is a shortcut. The same change is a date field in the session's dialog,
  // so the card itself keeps plain buttons for keyboards and screen readers.
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: props.entry.id });
  return (
    <li ref={setNodeRef} {...listeners} className={isDragging ? "is-dragging" : undefined}>
      <Card {...props} />
    </li>
  );
}

function Card({ entry, today, lifted, onEdit, onStatus }: CardProps) {
  const { activity } = entry;
  const done = entry.status === "done";
  const later = entry.planned_date > today;
  return (
    <article
      className={`card card-${entry.status}${lifted ? " card-lifted" : ""}`}
      data-discipline={activity.discipline}
      // Longer sessions take up more of the day.
      style={{ minHeight: 84 + Math.min(entry.minutes, 90) * 0.9 }}
    >
      {onEdit || lifted ? (
        <button type="button" className="card-title" onClick={() => onEdit?.(entry)}>{activity.title}</button>
      ) : (
        <strong className="card-title card-title-plain">{activity.title}</strong>
      )}
      <p className="card-meta">
        {duration(entry.minutes)}
        {entry.status === "skipped" && ", skipped"}
      </p>
      {entry.note && <p className="card-note">{entry.note}</p>}
      <div className="card-foot">
        <Tick
          title={activity.title} done={done} disabled={later && !done} hint="You can tick this off on the day"
          onClick={() => onStatus?.(entry, done ? "planned" : "done")}
        />
        {!done && onEdit && (
          <Link to={`/session/${entry.id}`} className="card-start" aria-label={`Start ${activity.title}`} viewTransition>Start</Link>
        )}
      </div>
    </article>
  );
}
