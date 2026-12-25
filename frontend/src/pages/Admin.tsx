import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useRef, useState } from "react";
import { NavLink, Outlet } from "react-router";
import { api, type Activity, type Discipline } from "../api";
import { dayMonth, duration } from "../dates";
import { useLibraryRefresh, useMe } from "../queries";
import { ActivityForm } from "../ui/ActivityForm";
import { DisciplineBars, niceMax } from "../ui/charts";
import { Confirm, Dialog, DisciplineTag, Loading, Problem, usePageTitle } from "../ui/kit";
import { toast } from "../ui/toast";

export function AdminLayout() {
  usePageTitle("Admin");
  const { data: me, isPending } = useMe();
  if (isPending) return <Loading />;
  if (me?.role !== "admin") {
    return (
      <div className="page">
        <h1>Admins only</h1>
        <p className="lead">Sign in with an admin account to manage FitPlan.</p>
      </div>
    );
  }
  return (
    <div className="page page-wide">
      <header className="page-head">
        <h1>Admin</h1>
        <nav className="tabs" aria-label="Admin">
          <NavLink to="/admin" end>Overview</NavLink>
          <NavLink to="/admin/library">Shared library</NavLink>
          <NavLink to="/admin/members">Members</NavLink>
          <NavLink to="/admin/log">Log</NavLink>
        </nav>
      </header>
      <Outlet />
    </div>
  );
}

interface OverviewData {
  members: number;
  guests: number;
  active_week: number;
  shared_activities: number;
  statuses: Record<"done" | "planned" | "skipped", number>;
  done_per_day: { day: string; sessions: number }[];
  popular: { title: string; sessions: number }[];
  disciplines: { discipline: Discipline; sessions: number }[];
}

export function Overview() {
  const { data, error, refetch } = useQuery({ queryKey: ["admin", "overview"], queryFn: () => api.get<OverviewData>("/admin/overview") });
  if (error && !data) return <Problem error={error} retry={refetch} />;
  if (!data) return <Loading />;
  const total = data.done_per_day.reduce((sum, d) => sum + d.sessions, 0);
  const top = Math.max(...data.done_per_day.map((d) => d.sessions));
  const max = top <= 4 ? 4 : niceMax(top);
  const plural = (n: number) => (n === 1 ? "1 session" : `${n} sessions`);
  return (
    <>
      <dl className="facts">
        <div><dt>Members</dt><dd>{data.members}</dd></div>
        <div><dt>Guests</dt><dd>{data.guests}</dd></div>
        <div><dt>Moved in the last 7 days</dt><dd>{data.active_week}</dd></div>
        <div><dt>Shared activities</dt><dd>{data.shared_activities}</dd></div>
      </dl>
      <div className="charts">
        <figure className="chart">
          <figcaption>
            <h2>Sessions finished per day</h2>
            <p className="soft">{plural(total)} in the last 30 days.</p>
          </figcaption>
          <div className="bars bars-thin" role="img" aria-label={`${plural(total)} finished in the last 30 days, at most ${top} in a day.`}>
            {[max / 2, max].map((v) => <span key={v} className="grid-line" style={{ bottom: `${(v / max) * 100}%` }}><b>{v}</b></span>)}
            {data.done_per_day.map((d) => (
              <span key={d.day} className="bar" title={`${dayMonth(d.day)}: ${plural(d.sessions)}`}><i style={{ height: `${(d.sessions / max) * 100}%` }} /></span>
            ))}
          </div>
          <div className="bars-axis" aria-hidden="true">
            {data.done_per_day.map((d, i) => <span key={d.day}>{(29 - i) % 7 === 0 && dayMonth(d.day)}</span>)}
          </div>
        </figure>
        <DisciplineBars title="Planned by discipline" note="All sessions on every plan." data={data.disciplines.map((d) => ({ discipline: d.discipline, value: d.sessions }))} unit={plural} />
        <section className="chart">
          <h2>Most planned shared activities</h2>
          {data.popular.length ? (
            <ol className="ranking">{data.popular.map((p) => <li key={p.title}><span>{p.title}</span><span className="number">{p.sessions}</span></li>)}</ol>
          ) : (
            <p className="soft">Nobody has planned a shared activity yet.</p>
          )}
        </section>
        <section className="chart">
          <h2>How sessions end</h2>
          <ol className="ranking">
            <li><span>Done</span><span className="number">{data.statuses.done}</span></li>
            <li><span>Still planned</span><span className="number">{data.statuses.planned}</span></li>
            <li><span>Skipped</span><span className="number">{data.statuses.skipped}</span></li>
          </ol>
        </section>
      </div>
    </>
  );
}

export function SharedLibrary() {
  const refresh = useLibraryRefresh();
  const { data, error, refetch } = useQuery({ queryKey: ["admin", "activities"], queryFn: () => api.get<Activity[]>("/admin/activities") });
  const [editing, setEditing] = useState<Activity | "new" | null>(null);
  const [removing, setRemoving] = useState<Activity | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const remove = useMutation({
    mutationFn: (a: Activity) => api.delete(`/admin/activities/${a.id}`),
    onSuccess: async (_, a) => {
      setRemoving(null);
      await refresh();
      toast(`${a.title} removed.`);
    },
  });
  const upload = useMutation({
    mutationFn: (chosen: File) => {
      const body = new FormData();
      body.append("file", chosen);
      return api.post<{ added: number; skipped: number }>("/admin/activities/import", body);
    },
    onSuccess: async ({ added, skipped }) => {
      await refresh();
      toast(`${added} imported.${skipped ? ` ${skipped} already existed.` : ""}`);
    },
  });
  if (error && !data) return <Problem error={error} retry={refetch} />;
  if (!data) return <Loading />;
  return (
    <section>
      <div className="toolbar toolbar-flat">
        <button type="button" className="button" onClick={() => setEditing("new")}>Add an activity</button>
        <button type="button" className="button button-quiet" disabled={upload.isPending} onClick={() => file.current?.click()}>Import a CSV file</button>
        <input
          ref={file} type="file" accept=".csv,text/csv" hidden
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen) upload.mutate(chosen);
            e.target.value = "";
          }}
        />
      </div>
      <p className="soft">Everyone can plan these. A CSV file needs the columns title, discipline, movement, intensity and minutes. A description column is optional.</p>
      {data.length === 0 ? (
        <p className="lead">The shared library is empty. Add the first activity and everyone can plan it.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead><tr><th scope="col">Name</th><th scope="col">Discipline</th><th scope="col">Intensity</th><th scope="col">Length</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id}>
                  <th scope="row">{a.title}</th>
                  <td><DisciplineTag value={a.discipline} /></td>
                  <td>{a.intensity[0].toUpperCase() + a.intensity.slice(1)}</td>
                  <td>{duration(a.minutes)}</td>
                  <td className="cell-actions">
                    <button type="button" className="link-button" aria-label={`Edit ${a.title}`} onClick={() => setEditing(a)}>Edit</button>
                    <button type="button" className="link-button" aria-label={`Remove ${a.title}`} onClick={() => setRemoving(a)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <Dialog title={editing === "new" ? "Add a shared activity" : "Edit activity"} onClose={() => setEditing(null)} wide>
          <ActivityForm shared activity={editing === "new" ? undefined : editing} onSaved={() => setEditing(null)} />
        </Dialog>
      )}
      {removing && (
        <Confirm title={`Remove ${removing.title}?`} action="Remove activity" busy={remove.isPending} onConfirm={() => remove.mutate(removing)} onClose={() => setRemoving(null)}>
          Nobody can plan it any more. Sessions already on people's plans stay.
        </Confirm>
      )}
    </section>
  );
}

interface Member {
  id: number;
  name: string;
  email: string;
  role: "member" | "admin";
  is_disabled: boolean;
  created_at: string;
  last_seen_at: string;
}

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const exactly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Members() {
  const { data: me } = useMe();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const { data, error, refetch } = useQuery({
    queryKey: ["admin", "members", q],
    queryFn: () => api.get<Member[]>(`/admin/members?q=${encodeURIComponent(q)}`),
  });
  const change = useMutation({
    mutationFn: ({ id, ...body }: { id: number; role?: string; is_disabled?: boolean }) => api.patch<Member>(`/admin/members/${id}`, body),
    onSuccess: async (m) => {
      await client.invalidateQueries({ queryKey: ["admin"] });
      await client.invalidateQueries({ queryKey: ["me"] });
      toast(`${m.name}: ${m.is_disabled ? "disabled" : m.role}.`);
    },
  });
  return (
    <section>
      <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="grow"><span>Search by name or email</span><input type="search" maxLength={80} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      </form>
      {error && !data ? (
        <Problem error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : data.length === 0 ? (
        <p>No members match “{q}”.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Joined</th><th scope="col">Last seen</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {data.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.name}</th>
                  <td>{m.email}</td>
                  <td>{m.is_disabled ? "Disabled" : m.role === "admin" ? "Admin" : "Member"}</td>
                  <td>{when.format(new Date(m.created_at))}</td>
                  <td>{when.format(new Date(m.last_seen_at))}</td>
                  <td className="cell-actions">
                    <button type="button" className="link-button" disabled={change.isPending} onClick={() => change.mutate({ id: m.id, role: m.role === "admin" ? "member" : "admin" })}>
                      {m.role === "admin" ? "Remove admin" : "Make admin"}
                    </button>
                    {m.id !== me?.id && (
                      <button type="button" className="link-button" disabled={change.isPending} onClick={() => change.mutate({ id: m.id, is_disabled: !m.is_disabled })}>
                        {m.is_disabled ? "Enable" : "Disable"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const ACTIONS: Record<string, string> = {
  "account.created": "Created an account", "account.deleted": "Deleted an account", login: "Signed in", "login.failed": "Failed to sign in",
  "password.reset": "Reset their password", "password.changed": "Changed their password", "library.added": "Added an activity",
  "library.edited": "Edited an activity", "library.removed": "Removed an activity", "library.imported": "Imported activities",
  "member.admin": "Made an admin", "member.member": "Removed an admin", "member.disabled": "Disabled a member", "member.enabled": "Enabled a member",
};

export function Log() {
  const { data, error, refetch } = useQuery({
    queryKey: ["admin", "log"],
    queryFn: () => api.get<{ id: number; at: string; who: string; action: string; detail: string }[]>("/admin/audit"),
  });
  if (error && !data) return <Problem error={error} retry={refetch} />;
  if (!data) return <Loading />;
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">Detail</th></tr></thead>
        <tbody>
          {data.map((e) => <tr key={e.id}><td>{exactly.format(new Date(e.at))}</td><td>{e.who}</td><td>{ACTIONS[e.action] ?? e.action}</td><td>{e.detail}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}
