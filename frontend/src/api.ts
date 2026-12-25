export type Discipline = "cardio" | "strength" | "flexibility" | "balance" | "recovery";
export type Intensity = "low" | "moderate" | "high";
export type Status = "planned" | "done" | "skipped";

export interface User {
  id: number;
  name: string;
  email: string | null;
  role: "member" | "admin";
  is_guest: boolean;
  weekly_goal: number;
  email_verified: boolean;
  reminder_hour: number | null;
}

export interface ActivityInput {
  title: string;
  description: string;
  discipline: Discipline;
  movement: string;
  intensity: Intensity;
  minutes: number;
}

export interface Activity extends ActivityInput {
  id: number;
  is_mine: boolean;
  is_favourite: boolean;
  reason: string | null;
}

export interface ActivityPage {
  items: Activity[];
  total: number;
  page: number;
  pages: number;
}

export interface Movement {
  key: string;
  name: string;
  discipline: Discipline;
  minutes: number;
  intensity: Intensity;
  cues: string[];
  works: string;
  steps: string[];
  easier: string;
  harder: string;
}

export interface Catalog {
  disciplines: { key: Discipline; name: string }[];
  movements: Movement[];
}

export interface Entry {
  id: number;
  planned_date: string;
  status: Status;
  minutes: number;
  effort: number | null;
  note: string;
  activity: Pick<Activity, "id" | "title" | "description" | "discipline" | "movement" | "intensity">;
}

export interface ChangedWeek {
  added: number;
  week: Week;
}

export interface Week {
  start: string;
  today: string;
  goal: number;
  entries: Entry[];
  done_minutes: number;
  planned_minutes: number;
  percent: number;
  headline: string;
  detail: string;
  streak: number;
  last_week_minutes: number;
}

export interface Segment {
  discipline: Discipline;
  minutes: number;
  done: boolean;
}

export interface Progress {
  goal: number;
  totals: { sessions: number; minutes: number; skipped: number; goal_weeks: number; streak: number; best_streak: number };
  weeks: { start: string; minutes: number; disciplines: Partial<Record<Discipline, number>>; days: Segment[][] }[];
  heat: { day: string; minutes: number }[];
  mix: { discipline: Discipline; minutes: number }[];
  achievements: { title: string; detail: string; value: number; target: number; earned: boolean }[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isFile = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        "X-FitPlan": "1",
        "X-Timezone": Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...(body !== undefined && !isFile && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : isFile ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach FitPlan. Check your connection and try again.", 0);
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(data?.detail ?? "The server had a problem. Try again in a moment.", response.status, data?.fields);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body: unknown = {}) => request<T>("POST", path, body),
  put: <T>(path: string, body: unknown = {}) => request<T>("PUT", path, body),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  delete: <T = void>(path: string) => request<T>("DELETE", path),
};
