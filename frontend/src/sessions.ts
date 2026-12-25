import { api, type Activity, type ActivityPage, type Entry, type Movement, type Segment, type Week } from "./api";
import { weekday } from "./dates";

export const EFFORTS = [
  { value: "1", label: "Easy" },
  { value: "2", label: "Light" },
  { value: "3", label: "Steady" },
  { value: "4", label: "Hard" },
  { value: "5", label: "All out" },
];

/** What a ring draws for these sessions. Skipped ones leave no mark. */
export const toSegments = (entries: Entry[]): Segment[] =>
  entries
    .filter((e) => e.status !== "skipped")
    .map((e) => ({ discipline: e.activity.discipline, minutes: e.minutes, done: e.status === "done" }));

/** A week as seven days of ring segments, Monday first. */
export const segmentsOf = (week: Week): Segment[][] =>
  Array.from({ length: 7 }, (_, i) => toSegments(week.entries.filter((e) => weekday(e.planned_date) === i)));

/** Put an activity on a day and return the new session. */
export const planOn = async (activity: Pick<Activity, "id">, day: string, minutes?: number) =>
  (await api.post<Entry[]>("/entries", { activity_id: activity.id, planned_date: day, minutes }))[0];

/** The person's activity for a movement, built from the movement's defaults when they have none yet. */
export async function activityFor(movement: Movement): Promise<Activity> {
  for (let page = 1, pages = 1; page <= pages; page++) {
    const found = await api.get<ActivityPage>(`/activities?discipline=${movement.discipline}&page=${page}`);
    const match = found.items.find((a) => a.movement === movement.key);
    if (match) return match;
    pages = found.pages;
  }
  const { name, key, discipline, intensity, minutes } = movement;
  return api.post<Activity>("/activities", { title: name, movement: key, discipline, intensity, minutes });
}
