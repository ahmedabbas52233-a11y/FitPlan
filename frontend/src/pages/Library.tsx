import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { Link } from "react-router";
import { api, type Activity, type ActivityPage, type Discipline } from "../api";
import { duration } from "../dates";
import { useCatalog, useLibraryRefresh, useSuggestions } from "../queries";
import { ActivityForm } from "../ui/ActivityForm";
import { AddSession } from "../ui/AddSession";
import { Confirm, Dialog, DISCIPLINE_NAMES, Figure, intensityName, LIBRARY_TABS, Loading, Problem, Tabs, usePageTitle } from "../ui/kit";
import { toast } from "../ui/toast";

const START = { q: "", discipline: "", intensity: "", max_minutes: "", show: "all", sort: "title", page: 1 };

export function Library() {
  usePageTitle("Library");
  const [filters, setFilters] = useState(START);
  const change = (next: Partial<typeof START>) => setFilters((f) => ({ ...f, page: 1, ...next }));
  const query = useDeferredValue(
    new URLSearchParams(Object.entries(filters).filter(([, v]) => v).map(([k, v]) => [k, String(v)])).toString(),
  );
  const { data, error, refetch } = useQuery({
    queryKey: ["activities", query],
    queryFn: () => api.get<ActivityPage>(`/activities?${query}`),
    placeholderData: keepPreviousData,
  });
  const { data: suggestions = [] } = useSuggestions();
  const { data: catalog } = useCatalog();

  const [selected, setSelected] = useState<Activity | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [planning, setPlanning] = useState<Activity | null>(null);
  const [building, setBuilding] = useState<{ activity?: Activity; start?: string } | null>(null);
  const [removing, setRemoving] = useState<Activity | null>(null);
  const refresh = useLibraryRefresh();

  const favourite = useMutation({
    mutationFn: (a: Activity) => (a.is_favourite ? api.delete(`/favourites/${a.id}`) : api.put<void>(`/favourites/${a.id}`)),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (a: Activity) => api.delete(`/activities/${a.id}`),
    onSuccess: async (_, a) => {
      setRemoving(null);
      setSelected(null);
      await refresh();
      toast(`${a.title} removed from your library.`);
    },
  });

  if (error && !data) return <Problem error={error} retry={refetch} />;
  if (!data || !catalog) return <Loading />;

  const filtered = Object.entries(START).some(([k, v]) => k !== "page" && k !== "sort" && filters[k as keyof typeof START] !== v);
  const blank = data.total === 0 && !filtered;
  const items = [...data.items, ...suggestions];
  const current = items.find((a) => a.id === selected?.id) ?? data.items[0] ?? null;
  const movement = catalog.movements.find((m) => m.key === (preview ?? current?.movement ?? "walk"))!;
  const sheet = preview ? null : current;

  const row = (a: Activity) => (
    <li key={a.id}>
      <button type="button" className="row" aria-pressed={current?.id === a.id} onClick={() => setSelected(a)}>
        <i className="dot" data-discipline={a.discipline} aria-hidden="true" />
        <span className="row-title">{a.title}</span>
        <span className="soft">{a.reason ?? intensityName(a.intensity)}</span>
        <span className="number">{duration(a.minutes)}</span>
      </button>
    </li>
  );

  return (
    <div className="library">
      <aside className="court library-stage">
        <Figure movement={movement.key} discipline={sheet?.discipline ?? movement.discipline} />
        <div className="library-sheet" aria-live="polite">
          <h2>{sheet?.title ?? movement.name}</h2>
          {sheet?.description && <p>{sheet.description}</p>}
          <ul className="cues">{movement.cues.map((cue) => <li key={cue}>{cue}</li>)}</ul>
          {sheet && (
            <div className="actions">
              <button type="button" className="button" onClick={() => setPlanning(sheet)}>Add to plan</button>
              <button type="button" className="button button-chalk" aria-pressed={sheet.is_favourite} disabled={favourite.isPending} onClick={() => favourite.mutate(sheet)}>
                {sheet.is_favourite ? "Remove favourite" : "Favourite"}
              </button>
              {sheet.is_mine && (
                <>
                  <button type="button" className="button button-chalk" onClick={() => setBuilding({ activity: sheet })}>Edit</button>
                  <button type="button" className="button button-chalk" onClick={() => setRemoving(sheet)}>Remove</button>
                </>
              )}
            </div>
          )}
        </div>
      </aside>

      <div className="library-list">
        <header className="page-head">
          <h1>Library</h1>
          <Tabs label="Library" items={LIBRARY_TABS} />
          <button type="button" className="button" onClick={() => setBuilding({})}>Build an activity</button>
        </header>

        {blank ? (
          <>
            <p className="lead">Nothing here yet. Choose a movement to build your first activity from it, or <Link to="/welcome" viewTransition>let FitPlan set up a whole week</Link>.</p>
            <ul className="rows">
              {catalog.movements.map((m) => (
                <li key={m.key} onMouseEnter={() => setPreview(m.key)} onMouseLeave={() => setPreview(null)}>
                  <button type="button" className="row" onFocus={() => setPreview(m.key)} onBlur={() => setPreview(null)} onClick={() => setBuilding({ start: m.key })}>
                    <i className="dot" data-discipline={m.discipline} aria-hidden="true" />
                    <span className="row-title">{m.name}</span>
                    <span className="soft">{DISCIPLINE_NAMES[m.discipline]}</span>
                    <span className="number">{duration(m.minutes)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
              <label className="grow">
                <span>Search</span>
                <input type="search" maxLength={80} value={filters.q} onChange={(e) => change({ q: e.target.value })} />
              </label>
              <label>
                <span>Discipline</span>
                <select value={filters.discipline} onChange={(e) => change({ discipline: e.target.value as Discipline })}>
                  <option value="">Any</option>
                  {catalog.disciplines.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
                </select>
              </label>
              <label>
                <span>Intensity</span>
                <select value={filters.intensity} onChange={(e) => change({ intensity: e.target.value })}>
                  <option value="">Any</option>
                  <option value="low">Low</option>
                  <option value="moderate">Moderate</option>
                  <option value="high">High</option>
                </select>
              </label>
              <label>
                <span>Length</span>
                <select value={filters.max_minutes} onChange={(e) => change({ max_minutes: e.target.value })}>
                  <option value="">Any</option>
                  {[10, 20, 30, 45].map((n) => <option key={n} value={n}>Up to {n} min</option>)}
                </select>
              </label>
              <label>
                <span>Show</span>
                <select value={filters.show} onChange={(e) => change({ show: e.target.value })}>
                  <option value="all">Everything</option>
                  <option value="favourites">Favourites</option>
                  <option value="mine">Built by me</option>
                </select>
              </label>
              <label>
                <span>Sort by</span>
                <select value={filters.sort} onChange={(e) => change({ sort: e.target.value })}>
                  <option value="title">Name</option>
                  <option value="shortest">Shortest</option>
                  <option value="longest">Longest</option>
                  <option value="newest">Newest</option>
                </select>
              </label>
            </form>

            {!filtered && filters.page === 1 && data.total > 3 && suggestions.length > 0 && (
              <section>
                <h2 className="list-title">Suggested for you</h2>
                <ul className="rows">{suggestions.map(row)}</ul>
              </section>
            )}
            <section>
              <h2 className="list-title">{data.total === 1 ? "1 activity" : `${data.total} activities`}</h2>
              {data.total === 0 ? (
                <p>
                  Nothing matches those filters.{" "}
                  <button type="button" className="link-button" onClick={() => setFilters(START)}>Clear them</button>
                </p>
              ) : (
                <ul className="rows">{data.items.map(row)}</ul>
              )}
              {data.pages > 1 && (
                <nav className="pager" aria-label="Pages">
                  <button type="button" className="button button-quiet" disabled={data.page <= 1} onClick={() => change({ page: data.page - 1 })}>Previous</button>
                  <span>Page {data.page} of {data.pages}</span>
                  <button type="button" className="button button-quiet" disabled={data.page >= data.pages} onClick={() => change({ page: data.page + 1 })}>Next</button>
                </nav>
              )}
            </section>
          </>
        )}
      </div>

      {planning && <AddSession activity={planning} onClose={() => setPlanning(null)} />}
      {building && (
        <Dialog title={building.activity ? "Edit activity" : "Build an activity"} onClose={() => setBuilding(null)} wide>
          <ActivityForm
            {...building}
            onSaved={(saved) => {
              setBuilding(null);
              setPreview(null);
              setSelected(saved);
            }}
          />
        </Dialog>
      )}
      {removing && (
        <Confirm title={`Remove ${removing.title}?`} action="Remove activity" busy={remove.isPending} onConfirm={() => remove.mutate(removing)} onClose={() => setRemoving(null)}>
          It leaves your library. Sessions you already planned or finished stay in your diary.
        </Confirm>
      )}
    </div>
  );
}
