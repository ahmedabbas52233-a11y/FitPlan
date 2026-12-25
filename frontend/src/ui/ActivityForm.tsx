import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, ApiError, type Activity, type ActivityInput, type Discipline, type Intensity } from "../api";
import { useCatalog, useLibraryRefresh } from "../queries";
import { Choice, DISCIPLINE_NAMES, Field } from "./kit";
import { toast } from "./toast";

interface Props {
  /** An activity to edit, or nothing to build a new one. */
  activity?: Activity;
  /** The movement to start from. */
  start?: string;
  /** Admins edit the shared library; everyone else edits their own. */
  shared?: boolean;
  onSaved: (activity: Activity) => void;
}

const DISCIPLINES = (Object.keys(DISCIPLINE_NAMES) as Discipline[]).map((value) => ({
  value,
  label: DISCIPLINE_NAMES[value],
  discipline: value,
}));
const INTENSITIES: { value: Intensity; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "moderate", label: "Moderate" },
  { value: "high", label: "High" },
];

export function ActivityForm({ activity, start, shared, onSaved }: Props) {
  const { data: catalog } = useCatalog();
  const refresh = useLibraryRefresh();
  const movements = catalog?.movements ?? [];
  const first = movements.find((m) => m.key === (start ?? "walk"));
  const [touched, setTouched] = useState(false);
  const [form, setForm] = useState<ActivityInput>(() =>
    activity
      ? {
          title: activity.title, description: activity.description, discipline: activity.discipline,
          movement: activity.movement, intensity: activity.intensity, minutes: activity.minutes,
        }
      : {
          title: first?.name ?? "Walk", description: "", discipline: first?.discipline ?? "cardio",
          movement: first?.key ?? "walk", intensity: first?.intensity ?? "low", minutes: first?.minutes ?? 30,
        },
  );
  const change = (changes: Partial<ActivityInput>) => setForm((f) => ({ ...f, ...changes }));

  const pickMovement = (key: string) => {
    const m = movements.find((item) => item.key === key)!;
    // Follow the movement until the person has typed a title of their own.
    const follow = !activity && !touched;
    change({ movement: key, ...(follow && { title: m.name, discipline: m.discipline, intensity: m.intensity, minutes: m.minutes }) });
  };

  const path = shared ? "/admin/activities" : "/activities";
  const save = useMutation({
    mutationFn: () => (activity ? api.put<Activity>(`${path}/${activity.id}`, form) : api.post<Activity>(path, form)),
    onSuccess: async (saved) => {
      await refresh();
      toast(activity ? "Activity saved." : `${saved.title} is in ${shared ? "the shared library" : "your library"}.`);
      onSaved(saved);
    },
  });
  const errors = save.error instanceof ApiError ? save.error.fields : {};
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <form className="form" onSubmit={submit}>
      <fieldset className="movements">
        <legend>Movement</legend>
        <div className="movement-grid">
          {movements.map((m) => (
            <label key={m.key}>
              <input type="radio" name="movement" checked={form.movement === m.key} onChange={() => pickMovement(m.key)} />
              <span>
                <i className="dot" data-discipline={m.discipline} aria-hidden="true" />
                {m.name}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="form-row">
        <Field label="Name" error={errors.title}>
          {(p) => (
            <input
              {...p} required maxLength={120} value={form.title}
              onChange={(e) => {
                setTouched(true);
                change({ title: e.target.value });
              }}
            />
          )}
        </Field>
        <Field label="Minutes" error={errors.minutes}>
          {(p) => (
            <input
              {...p} type="number" required min={1} max={600} className="input-short"
              value={form.minutes || ""} onChange={(e) => change({ minutes: e.target.valueAsNumber || 0 })}
            />
          )}
        </Field>
      </div>
      <Choice legend="Discipline" options={DISCIPLINES} value={form.discipline} onChange={(discipline) => change({ discipline })} />
      <Choice legend="Intensity" options={INTENSITIES} value={form.intensity} onChange={(intensity) => change({ intensity })} />
      <Field label="Notes on how you do it" hint="Optional. A route, sets and reps, or what to bring." error={errors.description}>
        {(p) => (
          <textarea {...p} rows={2} maxLength={1000} value={form.description} onChange={(e) => change({ description: e.target.value })} />
        )}
      </Field>
      <button className="button" disabled={save.isPending}>{activity ? "Save activity" : "Add to library"}</button>
    </form>
  );
}
