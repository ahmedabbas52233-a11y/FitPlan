import { useRef, useState, type ReactNode } from "react";
import type { Discipline, Progress } from "../api";
import { dayMonth, duration, fullDay, weekday, weekLabel } from "../dates";
import { DISCIPLINE_NAMES } from "./kit";

interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}

/** A tooltip that belongs to a chart. Marks report themselves on hover and on focus. */
function useTip() {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const show = (content: ReactNode) => (e: { currentTarget: Element }) => {
    const outer = box.current!.getBoundingClientRect();
    const mark = e.currentTarget.getBoundingClientRect();
    const x = mark.left + mark.width / 2 - outer.left;
    setTip({ x: Math.max(70, Math.min(outer.width - 70, x)), y: mark.top - outer.top, content });
  };
  const hide = () => setTip(null);
  return {
    box,
    on: (content: ReactNode) => ({ onMouseEnter: show(content), onMouseLeave: hide, onFocus: show(content), onBlur: hide }),
    element: tip && <div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.content}</div>,
  };
}

/** Round up to a scale whose four steps are easy to read. */
export function niceMax(value: number): number {
  const step = [5, 10, 15, 30, 60, 90, 120, 180, 240, 300, 600].find((s) => s * 4 >= value) ?? Math.ceil(value / 2400) * 600;
  return step * 4;
}

export function WeeklyBars({ progress, selected, onSelect }: { progress: Progress; selected?: number; onSelect?: (i: number) => void }) {
  const { weeks, goal } = progress;
  const tip = useTip();
  const max = niceMax(Math.max(goal, ...weeks.map((w) => w.minutes)));
  const at = (minutes: number) => `${(minutes / max) * 100}%`;
  return (
    <figure className="chart">
      <figcaption>
        <h2>Minutes per week</h2>
        <p className="soft">The last 12 weeks.{onSelect && " Choose a bar to see that week above."}</p>
      </figcaption>
      <div className="bars" ref={tip.box}>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className="grid-line" style={{ bottom: at((max / 4) * i) }}><b>{((max / 4) * i).toLocaleString("en")}</b></span>
        ))}
        <span className="goal-line" style={{ bottom: at(goal) }}><b>Goal {goal}</b></span>
        {weeks.map((w, i) => (
          <button
            key={w.start} type="button" className="bar" aria-pressed={selected === undefined ? undefined : i === selected}
            aria-label={`${weekLabel(w.start)}: ${w.minutes} minutes`}
            onClick={() => onSelect?.(i)}
            {...tip.on(<><strong>{duration(w.minutes)}</strong><br />{weekLabel(w.start)}<br />Goal {goal} min</>)}
          >
            <i style={{ height: at(w.minutes) }} />
          </button>
        ))}
        {tip.element}
      </div>
      <div className="bars-axis" aria-hidden="true">
        {weeks.map((w, i) => <span key={w.start}>{(weeks.length - 1 - i) % 3 === 0 && dayMonth(w.start)}</span>)}
      </div>
      <details>
        <summary>Show as a table</summary>
        <table>
          <thead><tr><th scope="col">Week</th><th scope="col">Minutes</th><th scope="col">Goal of {goal}</th></tr></thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.start}><td>{weekLabel(w.start)}</td><td>{w.minutes}</td><td>{w.minutes >= goal ? "Reached" : "Not reached"}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

const LEVELS = [1, 20, 40, 60]; // minutes at which a day steps up a shade
const level = (minutes: number) => LEVELS.filter((l) => minutes >= l).length;

export function HeatMap({ heat }: { heat: Progress["heat"] }) {
  const tip = useTip();
  const active = heat.filter((d) => d.minutes > 0).length;
  return (
    <figure className="chart">
      <figcaption>
        <h2>Days you moved</h2>
        <p className="soft">{active} of the last {heat.length} days.</p>
      </figcaption>
      <div className="heat-scroll">
        <div className="heat" ref={tip.box} role="img" aria-label={`You moved on ${active} of the last ${heat.length} days.`}>
          {heat.map((d) => (
            <i
              key={d.day} data-level={level(d.minutes)} style={{ gridRow: weekday(d.day) + 1 }}
              {...tip.on(<><strong>{d.minutes ? duration(d.minutes) : "Rest"}</strong><br />{fullDay(d.day)}</>)}
            />
          ))}
          {tip.element}
        </div>
      </div>
      <p className="heat-key soft">
        Rest {[0, 1, 2, 3, 4].map((l) => <i key={l} data-level={l} />)} 60 min or more
      </p>
    </figure>
  );
}

export function DisciplineBars({ data, unit, title, note }: {
  data: { discipline: Discipline; value: number }[];
  unit: (n: number) => string;
  title: string;
  note: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure className="chart">
      <figcaption>
        <h2>{title}</h2>
        <p className="soft">{note}</p>
      </figcaption>
      <dl className="hbars">
        {data.map((d) => (
          <div key={d.discipline}>
            <dt>{DISCIPLINE_NAMES[d.discipline]}</dt>
            <dd>
              <i data-discipline={d.discipline} style={{ width: `${(d.value / max) * 78}%` }} />
              <span>{unit(d.value)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}
