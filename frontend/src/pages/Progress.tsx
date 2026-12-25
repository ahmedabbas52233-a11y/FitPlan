import { useState } from "react";
import { Link } from "react-router";
import { duration, weekLabel } from "../dates";
import { useProgress } from "../queries";
import { DisciplineBars, HeatMap, WeeklyBars } from "../ui/charts";
import { Knot, Loading, Problem, PROGRESS_TABS, Ring, Tabs, usePageTitle } from "../ui/kit";

export function Progress() {
  usePageTitle("Progress");
  const { data, error, refetch } = useProgress();
  const [chosen, setChosen] = useState<number | null>(null);
  if (error && !data) return <Problem error={error} retry={refetch} />;
  if (!data) return <Loading />;

  const { totals, weeks } = data;
  const last = weeks.length - 1;
  const index = chosen ?? last;
  const week = weeks[index];

  return (
    <>
      <section className="court time-hero">
        <div className="time-hero-text">
          <h1>{totals.sessions ? `${duration(totals.minutes)} of moving` : "Your story starts here"}</h1>
          {totals.sessions ? (
            <p>
              {totals.sessions === 1 ? "One session" : `${totals.sessions} sessions`} finished, with a best run of{" "}
              {totals.best_streak === 1 ? "1 day" : `${totals.best_streak} days`}.
              {totals.goal_weeks > 0 && ` You reached your goal in ${totals.goal_weeks === 1 ? "1 week" : `${totals.goal_weeks} weeks`}.`}
            </p>
          ) : (
            <p>Finish a session and it shows up here. <Link to="/plan">Plan one now</Link></p>
          )}
          <div className="scrub">
            <label htmlFor="scrub">Travel through your weeks</label>
            <input
              id="scrub" type="range" min={0} max={last} value={index} onChange={(e) => setChosen(Number(e.target.value))}
              aria-valuetext={`${weekLabel(week.start)}, ${week.minutes} minutes`}
            />
            <p>
              <strong>{index === last ? "This week" : weekLabel(week.start)}</strong>, {duration(week.minutes)}
            </p>
          </div>
        </div>
        <div className="time-hero-knot"><Knot days={week.days} size={0.95} /></div>
      </section>

      <div className="under-hero"><Tabs label="Progress" items={PROGRESS_TABS} /></div>
      <div className="charts">
        <WeeklyBars progress={data} selected={index} onSelect={setChosen} />
        <DisciplineBars title="What you do" note="Minutes finished in each discipline." data={data.mix.map((m) => ({ discipline: m.discipline, value: m.minutes }))} unit={duration} />
        <HeatMap heat={data.heat} />
        <section className="chart">
          <h2>Milestones</h2>
          <ul className="milestones">
            {data.achievements.map((a) => (
              <li key={a.title} className={a.earned ? "is-earned" : undefined}>
                <Ring value={a.value / a.target} />
                <div>
                  <strong>{a.title}</strong>
                  <p className="soft">{a.earned ? a.detail : `${a.detail}. ${a.value} of ${a.target} so far.`}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
