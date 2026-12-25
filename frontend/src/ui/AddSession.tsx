import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState, type FormEvent } from "react";
import { api, type Activity, type ActivityPage, type Entry } from "../api";
import { duration, fullDay, localToday } from "../dates";
import { usePlanRefresh, useSuggestions } from "../queries";
import { ActivityForm } from "./ActivityForm";
import { Dialog, Field, intensityName } from "./kit";
import { toast } from "./toast";

interface Props {
  day?: string;
  activity?: Activity;
  onClose: () => void;
}

/** Put an activity on a day: pick one, or build one on the spot. */
export function AddSession({ day, activity, onClose }: Props) {
  const [chosen, setChosen] = useState<Activity | null>(activity ?? null);
  const [building, setBuilding] = useState(false);

  if (building) {
    return (
      <Dialog title="Build an activity" onClose={onClose} wide>
        <ActivityForm
          onSaved={(saved) => {
            setChosen(saved);
            setBuilding(false);
          }}
        />
      </Dialog>
    );
  }
  return (
    <Dialog title={chosen ? `Plan ${chosen.title}` : "Add a session"} onClose={onClose}>
      {chosen ? (
        <Schedule activity={chosen} day={day} onBack={activity ? undefined : () => setChosen(null)} onDone={onClose} />
      ) : (
        <Picker onPick={setChosen} onBuild={() => setBuilding(true)} />
      )}
    </Dialog>
  );
}

function Picker({ onPick, onBuild }: { onPick: (a: Activity) => void; onBuild: () => void }) {
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const { data: suggestions = [] } = useSuggestions();
  const { data } = useQuery({
    queryKey: ["activities", "picker", q],
    queryFn: () => api.get<ActivityPage>(`/activities?q=${encodeURIComponent(q)}`),
    placeholderData: keepPreviousData,
  });
  const suggested = new Set(suggestions.map((s) => s.id));
  const rest = (data?.items ?? []).filter((a) => q || !suggested.has(a.id));
  const empty = data && data.total === 0;

  const row = (a: Activity) => (
    <li key={a.id}>
      <button type="button" className="pick" onClick={() => onPick(a)}>
        <i className="dot" data-discipline={a.discipline} aria-hidden="true" />
        <span className="pick-title">{a.title}</span>
        <span className="soft">{!q && a.reason ? a.reason : intensityName(a.intensity)}</span>
        <span className="number">{duration(a.minutes)}</span>
      </button>
    </li>
  );

  return (
    <>
      {empty && !q ? (
        <p>Your library is empty. Build an activity from one of 12 movements and it's ready to plan.</p>
      ) : (
        <Field label="Find an activity">
          {(p) => <input {...p} type="search" value={search} maxLength={80} onChange={(e) => setSearch(e.target.value)} />}
        </Field>
      )}
      {empty && q && <p>Nothing matches “{q}”. Try another word, or build it.</p>}
      <ul className="picks">
        {!q && suggestions.map(row)}
        {rest.map(row)}
      </ul>
      {data && data.total > data.items.length && <p className="soft">Showing 12 of {data.total}. Search to narrow the list.</p>}
      <button type="button" className={empty ? "button" : "button button-quiet"} onClick={onBuild}>Build an activity</button>
    </>
  );
}

interface ScheduleProps {
  activity: Activity;
  day?: string;
  onBack?: () => void;
  onDone: () => void;
}

function Schedule({ activity, day, onBack, onDone }: ScheduleProps) {
  const refresh = usePlanRefresh();
  const [date, setDate] = useState(day ?? localToday());
  const [minutes, setMinutes] = useState(activity.minutes);
  const [weeks, setWeeks] = useState(1);
  const [note, setNote] = useState("");

  const add = useMutation({
    mutationFn: () =>
      api.post<Entry[]>("/entries", { activity_id: activity.id, planned_date: date, minutes, repeat_weeks: weeks, note }),
    onSuccess: async (entries) => {
      await refresh();
      toast(entries.length > 1 ? `${activity.title} planned for ${entries.length} weeks.` : `${activity.title} planned for ${fullDay(date)}.`);
      onDone();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate();
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <Field label="Day">
          {(p) => <input {...p} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <Field label="Minutes">
          {(p) => (
            <input
              {...p} type="number" required min={1} max={600} className="input-short"
              value={minutes || ""} onChange={(e) => setMinutes(e.target.valueAsNumber || 0)}
            />
          )}
        </Field>
        <Field label="Repeat">
          {(p) => (
            <select {...p} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
              <option value={1}>Just once</option>
              {[2, 4, 8, 12].map((n) => <option key={n} value={n}>Weekly for {n} weeks</option>)}
            </select>
          )}
        </Field>
      </div>
      <Field label="Note" hint="Optional. Where, when or with whom.">
        {(p) => <input {...p} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
      <div className="actions">
        <button className="button" disabled={add.isPending}>Add to plan</button>
        {onBack && <button type="button" className="button button-quiet" onClick={onBack}>Choose another</button>}
      </div>
    </form>
  );
}
