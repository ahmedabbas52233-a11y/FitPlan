import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { api, ApiError, type Segment, type User } from "../api";
import { forgetSavedPages } from "../offline";
import { useMe } from "../queries";
import { Field, Knot, usePageTitle } from "../ui/kit";
import { toast } from "../ui/toast";

const RINGS: Segment[][] = (["cardio", "strength", "recovery", "cardio", "balance", "strength", "flexibility"] as const).map(
  (discipline) => [{ discipline, minutes: 40, done: true }],
);

function Gate({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  usePageTitle(title);
  return (
    <div className="gate">
      <div className="court gate-scene"><Knot days={RINGS} size={0.95} /></div>
      <div className="gate-form">
        <h1>{title}</h1>
        {intro && <p className="lead">{intro}</p>}
        {children}
      </div>
    </div>
  );
}

const formValues = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
};
const fieldErrors = (error: Error | null) => (error instanceof ApiError ? error.fields : {});
const FormError = ({ error }: { error: Error | null }) =>
  error && Object.keys(fieldErrors(error)).length === 0 ? <p className="form-error" role="alert">{error.message}</p> : null;

function useEnter() {
  const client = useQueryClient();
  const navigate = useNavigate();
  return async (user: User) => {
    await forgetSavedPages();
    client.clear();
    client.setQueryData(["me"], user);
    await navigate("/today", { viewTransition: true });
  };
}

export function Login() {
  const enter = useEnter();
  const login = useMutation({
    mutationFn: (body: Record<string, string>) => api.post<User>("/auth/login", body),
    onSuccess: enter,
    onError: () => {},
  });
  return (
    <Gate title="Sign in" intro={<>New here? <Link to="/register">Create an account</Link></>}>
      <form className="form" onSubmit={(e) => login.mutate(formValues(e))}>
        <FormError error={login.error} />
        <Field label="Email" error={fieldErrors(login.error).email}>
          {(p) => <input {...p} name="email" type="email" autoComplete="email" required />}
        </Field>
        <Field label="Password">
          {(p) => <input {...p} name="password" type="password" autoComplete="current-password" required />}
        </Field>
        <div className="actions">
          <button className="button" disabled={login.isPending}>Sign in</button>
          <Link to="/forgot">Forgot your password?</Link>
        </div>
      </form>
    </Gate>
  );
}

export function Register() {
  const enter = useEnter();
  const { data: me } = useMe();
  const register = useMutation({
    mutationFn: (body: Record<string, string>) => api.post<User>("/auth/register", body),
    onSuccess: async (user) => {
      await enter(user);
      toast(`Welcome, ${user.name}.`);
    },
    onError: () => {},
  });
  const errors = fieldErrors(register.error);
  return (
    <Gate
      title="Create an account"
      intro={<>{me?.is_guest ? "The plan you started comes with you. " : "Your plan follows you to every device. "}Have one already? <Link to="/login">Sign in</Link></>}
    >
      <form className="form" onSubmit={(e) => register.mutate(formValues(e))}>
        <FormError error={register.error} />
        <Field label="Name" error={errors.name}>
          {(p) => <input {...p} name="name" autoComplete="name" maxLength={80} required />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => <input {...p} name="email" type="email" autoComplete="email" required />}
        </Field>
        <Field label="Password" hint="At least 10 characters. Three unrelated words work well." error={errors.password}>
          {(p) => <input {...p} name="password" type="password" autoComplete="new-password" minLength={10} required />}
        </Field>
        <button className="button" disabled={register.isPending}>Create account</button>
      </form>
    </Gate>
  );
}

export function Forgot() {
  const forgot = useMutation({ mutationFn: (body: Record<string, string>) => api.post<{ detail: string }>("/auth/forgot", body), onError: () => {} });
  return (
    <Gate title="Reset your password" intro={forgot.data?.detail ?? "Enter your email and we'll send a link that works for one hour."}>
      {forgot.data ? (
        <Link to="/login">Back to sign in</Link>
      ) : (
        <form className="form" onSubmit={(e) => forgot.mutate(formValues(e))}>
          <FormError error={forgot.error} />
          <Field label="Email" error={fieldErrors(forgot.error).email}>
            {(p) => <input {...p} name="email" type="email" autoComplete="email" required />}
          </Field>
          <button className="button" disabled={forgot.isPending}>Send reset link</button>
        </form>
      )}
    </Gate>
  );
}

export function Reset() {
  const navigate = useNavigate();
  const [token] = useState(() => location.hash.slice(1));
  const reset = useMutation({
    mutationFn: (body: Record<string, string>) => api.post<void>("/auth/reset", { token, password: body.password }),
    onSuccess: async () => {
      await navigate("/login", { viewTransition: true });
      toast("Password changed. Sign in with the new one.");
    },
    onError: () => {},
  });
  if (!token) {
    return <Gate title="This link is incomplete" intro="Open the whole link from the email, or ask for a new one."><Link to="/forgot">Send a new link</Link></Gate>;
  }
  return (
    <Gate title="Choose a new password" intro="This signs you out on every device.">
      <form className="form" onSubmit={(e) => reset.mutate(formValues(e))}>
        <FormError error={reset.error} />
        <Field label="New password" hint="At least 10 characters." error={fieldErrors(reset.error).password}>
          {(p) => <input {...p} name="password" type="password" autoComplete="new-password" minLength={10} required />}
        </Field>
        <button className="button" disabled={reset.isPending}>Change password</button>
      </form>
    </Gate>
  );
}

export function ConfirmEmail() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [token] = useState(() => location.hash.slice(1));
  // A button rather than an automatic request: mail scanners open links too.
  const confirm = useMutation({
    mutationFn: () => api.post<void>("/auth/confirm", { token }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["me"] });
      await navigate("/today", { viewTransition: true });
      toast("Email confirmed. Your reminders are on.");
    },
    onError: () => {},
  });
  return (
    <Gate title="Confirm your email" intro="One click and your daily reminders start.">
      <FormError error={confirm.error} />
      <button type="button" className="button" disabled={!token || confirm.isPending} onClick={() => confirm.mutate()}>Confirm my email</button>
    </Gate>
  );
}
