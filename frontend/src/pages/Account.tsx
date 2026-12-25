import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { api, type User } from "../api";
import { forgetSavedPages } from "../offline";
import { useMe, usePlanRefresh } from "../queries";
import { saveSetting, useSetting } from "../settings";
import { Choice, Dialog, Field, Loading, usePageTitle } from "../ui/kit";
import { toast } from "../ui/toast";

const THEMES = [{ value: "auto", label: "Match device" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }] as const;
const MOTIONS = [{ value: "auto", label: "Match device" }, { value: "full", label: "Full" }, { value: "reduced", label: "Reduced" }] as const;

export function Account() {
  const { data: me, isPending } = useMe();
  const member = me && !me.is_guest;
  usePageTitle(member ? "Account" : "Settings");
  const client = useQueryClient();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const theme = useSetting("theme");
  const motion = useSetting("motion");

  const leave = async () => {
    await forgetSavedPages();
    await navigate("/", { viewTransition: true });
    client.clear();
  };
  const signOut = useMutation({ mutationFn: () => api.post<void>("/auth/logout"), onSuccess: leave });

  if (isPending) return <Loading />;
  return (
    <div className="page">
      <header className="page-head">
        <h1>{member ? "Account" : "Settings"}</h1>
        {member && <button type="button" className="button button-quiet" onClick={() => signOut.mutate()}>Sign out</button>}
      </header>

      {!member && (
        <section className="panel panel-court">
          <h2>{me ? "Keep this plan" : "Take your plan with you"}</h2>
          <p>{me ? "Your plan lives in this browser only. With an account it's safe if you clear your cookies, and it's on your phone too." : "With an account, your plan is on every device you use."}</p>
          <div className="actions">
            <Link to="/register" className="button" viewTransition>Create an account</Link>
            <Link to="/login" className="button button-chalk" viewTransition>Sign in</Link>
          </div>
        </section>
      )}

      {me && <Profile key={me.id} me={me} />}

      {member && <Reminder me={me} />}

      <section className="panel">
        <h2>Look and motion</h2>
        <Choice legend="Theme" options={THEMES} value={theme as "auto"} onChange={(v) => saveSetting("theme", v)} />
        <Choice legend="Motion" options={MOTIONS} value={motion as "auto"} onChange={(v) => saveSetting("motion", v)} />
        <p className="field-hint">Reduced motion holds the rings and figures still.</p>
      </section>

      {me && (
        <section className="panel">
          <h2>Your data</h2>
          <ul className="downloads">
            <li><a href="/api/export/plan.ics" download>Calendar file</a> <span className="soft">Upcoming sessions, for Google Calendar, Outlook or Apple Calendar</span></li>
            <li><a href="/api/export/sessions.csv" download>Spreadsheet</a> <span className="soft">Every session as a CSV file</span></li>
            <li><a href="/api/export/everything.json" download>Everything</a> <span className="soft">All your data as a JSON file</span></li>
          </ul>
        </section>
      )}
      {me?.role === "admin" && (
        <section className="panel panel-admin">
          <h2>Admin</h2>
          <Link to="/admin" className="button button-quiet" viewTransition>Open admin</Link>
        </section>
      )}
      {member && <ChangePassword />}
      {me && (
        <section className="panel">
          <h2>{member ? "Delete account" : "Delete this plan"}</h2>
          <p>Removes your sessions, diary and activities for good.</p>
          <button type="button" className="button button-danger" onClick={() => setDeleting(true)}>{member ? "Delete my account" : "Delete my plan"}</button>
        </section>
      )}
      {deleting && me && <DeleteDialog me={me} onClose={() => setDeleting(false)} onGone={leave} />}
    </div>
  );
}

function Profile({ me }: { me: User }) {
  const client = useQueryClient();
  const refresh = usePlanRefresh();
  const [name, setName] = useState(me.name);
  const [goal, setGoal] = useState(me.weekly_goal);
  const save = useMutation({
    mutationFn: () => api.patch<User>("/me", { ...(!me.is_guest && { name }), weekly_goal: goal }),
    onSuccess: async (user) => {
      client.setQueryData(["me"], user);
      await refresh();
      toast("Saved.");
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <section className="panel">
      <h2>{me.is_guest ? "Weekly goal" : "You"}</h2>
      {me.email && <p className="soft">Signed in as {me.email}</p>}
      <form className="form" onSubmit={submit}>
        <div className="form-row">
          {!me.is_guest && (
            <Field label="Name">{(p) => <input {...p} required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          )}
          <Field label={me.is_guest ? "Minutes per week" : "Weekly goal in minutes"} hint="The WHO suggests 150 to 300 minutes of moderate activity a week for adults.">
            {(p) => (
              <input
                {...p} type="number" required min={10} max={2000} className="input-short"
                value={goal || ""} onChange={(e) => setGoal(e.target.valueAsNumber || 0)}
              />
            )}
          </Field>
        </div>
        <button className="button" disabled={save.isPending}>Save</button>
      </form>
    </section>
  );
}

const HOURS = Array.from({ length: 17 }, (_, i) => i + 5);

function Reminder({ me }: { me: User }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (hour: number | null) => api.put<User>("/me/reminder", { hour }),
    onSuccess: (user) => {
      client.setQueryData(["me"], user);
      if (user.reminder_hour === null) toast("Reminders are off.");
      else if (user.email_verified) toast(`Reminders are on, at ${user.reminder_hour}:00.`);
      else toast("Check your email for a link to confirm the address.");
    },
  });
  return (
    <section className="panel">
      <h2>Reminders</h2>
      <p>One email on days that have something planned. Nothing on rest days.</p>
      <Field label="Send it at" hint={me.reminder_hour !== null && !me.email_verified ? `Waiting for you to confirm ${me.email}. Choose a time again for a new link.` : undefined}>
        {(p) => (
          <select {...p} value={me.reminder_hour ?? ""} disabled={save.isPending} onChange={(e) => save.mutate(e.target.value === "" ? null : Number(e.target.value))}>
            <option value="">Never</option>
            {HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
          </select>
        )}
      </Field>
    </section>
  );
}

function ChangePassword() {
  const [round, setRound] = useState(0);
  const change = useMutation({
    mutationFn: (body: object) => api.post<void>("/auth/password", body),
    onSuccess: () => {
      setRound((r) => r + 1); // empties the form
      toast("Password changed. Other devices are signed out.");
    },
  });
  return (
    <section className="panel">
      <h2>Password</h2>
      <form
        key={round} className="form"
        onSubmit={(e) => {
          e.preventDefault();
          change.mutate(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <div className="form-row">
          <Field label="Current password">{(p) => <input {...p} name="current" type="password" autoComplete="current-password" required />}</Field>
          <Field label="New password" hint="At least 10 characters.">
            {(p) => <input {...p} name="password" type="password" autoComplete="new-password" minLength={10} required />}
          </Field>
        </div>
        <button className="button button-quiet" disabled={change.isPending}>Change password</button>
      </form>
    </section>
  );
}

function DeleteDialog({ me, onClose, onGone }: { me: User; onClose: () => void; onGone: () => void }) {
  const remove = useMutation({
    mutationFn: (password: string) => api.post<void>("/me/delete", { password }),
    onSuccess: () => {
      onClose();
      onGone();
      toast("Everything is deleted.");
    },
  });
  return (
    <Dialog title={me.is_guest ? "Delete this plan?" : "Delete your account?"} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          remove.mutate(String(new FormData(e.currentTarget).get("password") ?? ""));
        }}
      >
        <p>This can't be undone. Download your data first if you want a copy.</p>
        {!me.is_guest && (
          <Field label="Password">{(p) => <input {...p} name="password" type="password" autoComplete="current-password" required />}</Field>
        )}
        <div className="actions">
          <button className="button button-danger" disabled={remove.isPending}>Delete everything</button>
          <button type="button" className="button button-quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}
