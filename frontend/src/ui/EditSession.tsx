import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, type Entry, type Status } from "../api";
import { dayName, weekStart } from "../dates";
import { usePlanRefresh, useUpdateEntry } from "../queries";
import { EFFORTS } from "../sessions";
import { Choice, Dialog, DisciplineTag, Field } from "./kit";
import { toast } from "./toast";

const STATUSES: { value: Status; label: string }[] = [
  { value: "planned", label: "Planned" },
  { value: "done", label: "Done" },
  { value: "skipped", label: "Skipped" },
];

/** Everything about one session: when, how long, how it went, and what to remember. */
export function EditSession({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const update = useUpdateEntry(weekStart(entry.planned_date));
  const refresh = usePlanRefresh();
  const [day, setDay] = useState(entry.planned_date);
  const [minutes, setMinutes] = useState(entry.minutes);
  const [status, setStatus] = useState(entry.status);
  const [effort, setEffort] = useState(entry.effort);
  const [note, setNote] = useState(entry.note);

  const remove = useMutation({
    mutationFn: () => api.delete(`/entries/${entry.id}`),
    onSuccess: async () => {
      await refresh();
      onClose();
      toast(`${entry.activity.title} removed from ${dayName(entry.planned_date)}.`, "info", {
        label: "Undo",
        run: () =>
          void api
            .post<Entry[]>("/entries", { activity_id: entry.activity.id, planned_date: entry.planned_date, minutes: entry.minutes, note: entry.note })
            .then(([added]) =>
              entry.status === "planned" ? added : api.patch(`/entries/${added.id}`, { status: entry.status, effort: entry.effort }),
            )
            .then(refresh)
            .catch((error: Error) => toast(error.message, "error")),
      });
    },
  });
  const save = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      { id: entry.id, planned_date: day, minutes, status, note, effort: status === "done" ? effort : null },
      {
        onSuccess: () => {
          toast("Session saved.");
          onClose();
        },
      },
    );
  };

  return (
    <Dialog title={entry.activity.title} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <p className="soft"><DisciplineTag value={entry.activity.discipline} /> {entry.activity.description}</p>
        <div className="form-row">
          <Field label="Day">
            {(p) => <input {...p} type="date" required value={day} onChange={(e) => setDay(e.target.value)} />}
          </Field>
          <Field label="Minutes">
            {(p) => (
              <input
                {...p} type="number" required min={1} max={600} className="input-short"
                value={minutes || ""} onChange={(e) => setMinutes(e.target.valueAsNumber || 0)}
              />
            )}
          </Field>
        </div>
        <Choice legend="Status" options={STATUSES} value={status} onChange={setStatus} />
        {status === "done" && (
          <Choice legend="How hard was it?" options={EFFORTS} value={effort ? String(effort) : null} onChange={(v) => setEffort(Number(v))} />
        )}
        <Field label="Diary note">
          {(p) => <textarea {...p} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        <div className="actions">
          <button className="button" disabled={update.isPending}>Save session</button>
          <button type="button" className="button button-quiet" disabled={remove.isPending} onClick={() => remove.mutate()}>Remove</button>
        </div>
      </form>
    </Dialog>
  );
}
