import { useMutation } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { Activity, Movement } from "../api";
import { localToday } from "../dates";
import { useCatalog, useLibraryRefresh, usePlanRefresh } from "../queries";
import { activityFor, planOn } from "../sessions";
import { AddSession } from "../ui/AddSession";
import { Choice, DisciplineTag, Figure, intensityName, LIBRARY_TABS, Loading, Squad, Tabs, usePageTitle } from "../ui/kit";
import { NotFound } from "./Misc";

const wide = matchMedia("(min-width: 1000px)");
const medium = matchMedia("(min-width: 640px)");
const useColumns = () =>
  useSyncExternalStore(
    (listener) => {
      const queries = [wide, medium];
      queries.forEach((q) => q.addEventListener("change", listener));
      return () => queries.forEach((q) => q.removeEventListener("change", listener));
    },
    () => (wide.matches ? 4 : medium.matches ? 3 : 2),
  );

export function Movements() {
  usePageTitle("Movements");
  const { data: catalog } = useCatalog();
  const columns = useColumns();
  const [active, setActive] = useState<string | null>(null);
  if (!catalog) return <Loading />;
  return (
    <section className="court squad-page">
      <header className="page-head">
        <h1>Movements</h1>
        <Tabs label="Library" items={LIBRARY_TABS} />
      </header>
      <p>Twelve to build a week from. Choose one to see how it's done.</p>
      <div className="squad" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        <Squad movements={catalog.movements} columns={columns} active={active} />
        {catalog.movements.map((m) => (
          <Link
            key={m.key} to={`/movements/${m.key}`} viewTransition
            onMouseEnter={() => setActive(m.key)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(m.key)} onBlur={() => setActive(null)}
          >
            <strong>{m.name}</strong>
            <DisciplineTag value={m.discipline} />
          </Link>
        ))}
      </div>
    </section>
  );
}

const SPEEDS = [{ value: "0.4", label: "Slow" }, { value: "1", label: "Normal" }, { value: "0", label: "Hold" }] as const;

export function MovementGuide() {
  const { key } = useParams();
  const { data: catalog } = useCatalog();
  if (!catalog) return <Loading />;
  const index = catalog.movements.findIndex((m) => m.key === key);
  if (index < 0) return <NotFound />;
  const at = (i: number) => catalog.movements[(i + catalog.movements.length) % catalog.movements.length];
  return <Guide key={key} movement={at(index)} previous={at(index - 1)} next={at(index + 1)} />;
}

function Guide({ movement, previous, next }: { movement: Movement; previous: Movement; next: Movement }) {
  usePageTitle(movement.name);
  const navigate = useNavigate();
  const refreshPlan = usePlanRefresh();
  const refreshLibrary = useLibraryRefresh();
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]["value"]>("1");
  const [turn, setTurn] = useState(0);
  const [planning, setPlanning] = useState<Activity | null>(null);

  const find = async () => {
    const activity = await activityFor(movement);
    await refreshLibrary();
    return activity;
  };
  const plan = useMutation({ mutationFn: find, onSuccess: setPlanning });
  const begin = useMutation({
    mutationFn: async () => planOn(await find(), localToday()),
    onSuccess: async (entry) => {
      await refreshPlan();
      await navigate(`/session/${entry.id}`, { viewTransition: true });
    },
  });

  return (
    <article className="court guide">
      <div className="guide-scene">
        <Figure movement={movement.key} discipline={movement.discipline} progress={1} speed={Number(speed)} paused={speed === "0"} turn={turn} onTurn={setTurn} />
        <div className="guide-controls">
          <Choice legend="Speed" hideLegend options={SPEEDS} value={speed} onChange={setSpeed} />
          <label>
            <span>Turn</span>
            <input
              type="range" min={-180} max={180} value={Math.round((turn * 180) / Math.PI)}
              onChange={(e) => setTurn((Number(e.target.value) * Math.PI) / 180)}
            />
          </label>
        </div>
      </div>
      <div className="guide-text">
        <Link to="/movements" viewTransition>All movements</Link>
        <h1>{movement.name}</h1>
        <p className="guide-facts"><DisciplineTag value={movement.discipline} /> <span>{intensityName(movement.intensity)}</span> <span>Works {movement.works.toLowerCase()}</span></p>
        <div className="actions">
          <button type="button" className="button button-big" disabled={begin.isPending} onClick={() => begin.mutate()}>Start now</button>
          <button type="button" className="button button-big button-chalk" disabled={plan.isPending} onClick={() => plan.mutate()}>Add to plan</button>
        </div>
        <h2>How to do it</h2>
        <ol className="steps">{movement.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        <div className="guide-levels">
          <section><h2>Easier</h2><p>{movement.easier}</p></section>
          <section><h2>Harder</h2><p>{movement.harder}</p></section>
        </div>
        <p className="soft">Stop if something hurts.</p>
        <nav className="guide-nav" aria-label="Other movements">
          <Link to={`/movements/${previous.key}`} viewTransition>Previous: {previous.name}</Link>
          <Link to={`/movements/${next.key}`} viewTransition>Next: {next.name}</Link>
        </nav>
      </div>
      {planning && <AddSession activity={planning} onClose={() => setPlanning(null)} />}
    </article>
  );
}
