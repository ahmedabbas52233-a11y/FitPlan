import { lazy, Suspense, useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react";
import { NavLink } from "react-router";
import type { Discipline, Movement, Segment } from "../api";
import type { FigureProps } from "../three/Figure";
import type { KnotProps } from "../three/Knot";
import { SceneGuard } from "./SceneGuard";

// three.js is most of the download, so pages appear before it arrives.
const LazyKnot = lazy(() => import("../three/Knot"));
const LazySquad = lazy(() => import("../three/Squad"));
const LazyFigure = lazy(() => import("../three/Figure"));

export const Knot = (props: KnotProps) => (
  <SceneGuard>
    <Suspense fallback={null}>
      <LazyKnot {...props} />
    </Suspense>
  </SceneGuard>
);
export const Figure = (props: FigureProps) => (
  <SceneGuard>
    <Suspense fallback={null}>
      <LazyFigure {...props} />
    </Suspense>
  </SceneGuard>
);

export const Squad = (props: { movements: Movement[]; columns: number; active: string | null }) => (
  <SceneGuard>
    <Suspense fallback={null}>
      <LazySquad {...props} />
    </Suspense>
  </SceneGuard>
);

export const DISCIPLINE_NAMES: Record<Discipline, string> = {
  cardio: "Cardio",
  strength: "Strength",
  flexibility: "Flexibility",
  balance: "Balance",
  recovery: "Recovery",
};

export const DisciplineTag = ({ value }: { value: Discipline }) => (
  <span className="tag">
    <i className="dot" data-discipline={value} aria-hidden="true" />
    {DISCIPLINE_NAMES[value]}
  </span>
);

export const intensityName = (value: string) => `${value[0].toUpperCase()}${value.slice(1)} intensity`;

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | FitPlan`;
  }, [title]);
}

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}

/** A native modal dialog: focus trapping, Escape and the backdrop come from the browser. */
export function Dialog({ title, onClose, children, wide }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "dialog dialog-wide" : "dialog"}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 id={heading}>{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

interface ConfirmProps {
  title: string;
  children: ReactNode;
  action: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export const Confirm = ({ title, children, action, busy, onConfirm, onClose }: ConfirmProps) => (
  <Dialog title={title} onClose={onClose}>
    <p>{children}</p>
    <div className="actions">
      <button type="button" className="button button-danger" disabled={busy} onClick={onConfirm}>{action}</button>
      <button type="button" className="button button-quiet" onClick={onClose}>Cancel</button>
    </div>
  </Dialog>
);

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
}

export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-describedby": note ? `${id}-note` : undefined, "aria-invalid": error ? true : undefined })}
      {note && <p id={`${id}-note`} className={error ? "field-error" : "field-hint"}>{note}</p>}
    </div>
  );
}

interface ChoiceProps<T extends string> {
  legend: string;
  hideLegend?: boolean;
  options: readonly { value: T; label: string; discipline?: Discipline }[];
  value: T | null;
  onChange: (value: T) => void;
}

/** Radio buttons drawn as one segmented control. */
export function Choice<T extends string>({ legend, hideLegend, options, value, onChange }: ChoiceProps<T>) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend className={hideLegend ? "visually-hidden" : undefined}>{legend}</legend>
      <div className="choice-row">
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>
              {o.discipline && <i className="dot" data-discipline={o.discipline} aria-hidden="true" />}
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The ring that stands for a session or a goal: an outline that fills as it is done. */
export function Ring({ value, className = "", ...rest }: { value: number } & ComponentProps<"svg">) {
  const share = Math.max(0, Math.min(1, value));
  return (
    <svg viewBox="0 0 32 32" className={`ring ${className}`} aria-hidden="true" {...rest}>
      <circle cx="16" cy="16" r="12" className="ring-track" />
      <circle cx="16" cy="16" r="12" pathLength={100} className="ring-fill" strokeDasharray={`${share * 100} 100`} opacity={share ? 1 : 0} />
    </svg>
  );
}

interface TickProps {
  title: string;
  done: boolean;
  disabled?: boolean;
  hint?: string;
  onClick: () => void;
}

/** The ring that marks a session as done. */
export const Tick = ({ title, done, disabled, hint, onClick }: TickProps) => (
  <button
    type="button" className="tick" disabled={disabled} aria-pressed={done} title={disabled ? hint : undefined}
    aria-label={done ? `Mark ${title} as not done` : `Mark ${title} as done`} onClick={onClick}
  >
    <Ring value={done ? 1 : 0} />
    {done && <svg viewBox="0 0 16 16" className="tick-mark" aria-hidden="true"><path d="M4.500 8.500l2.500 2.500 4.500-5.500" /></svg>}
  </button>
);

/** A day drawn as in the knot: one arc per session, solid when it is done. */
export function DayRing({ segments, children }: { segments: Segment[]; children?: ReactNode }) {
  const total = segments.reduce((sum, s) => sum + s.minutes, 0);
  const gap = segments.length > 1 ? 5 : 0;
  let start = 0;
  return (
    <span className="day-ring">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="16.500" className="ring-track" strokeWidth="1.500" />
        {segments.map((s, i) => {
          const share = (s.minutes / total) * 100;
          const offset = start;
          start += share;
          return (
            <circle
              key={i} cx="20" cy="20" r="16.500" pathLength={100} data-discipline={s.discipline}
              className={s.done ? "day-arc is-done" : "day-arc"}
              strokeDasharray={`${Math.max(1, share - gap)} 100`} strokeDashoffset={-offset - gap / 2}
            />
          );
        })}
      </svg>
      {children && <span>{children}</span>}
    </span>
  );
}

export const Tabs = ({ label, items }: { label: string; items: { to: string; name: string }[] }) => (
  <nav className="tabs" aria-label={label}>
    {items.map((i) => <NavLink key={i.to} to={i.to} end viewTransition>{i.name}</NavLink>)}
  </nav>
);
export const LIBRARY_TABS = [{ to: "/library", name: "Activities" }, { to: "/movements", name: "Movements" }];
export const PROGRESS_TABS = [{ to: "/progress", name: "Overview" }, { to: "/diary", name: "Diary" }];

export const Loading = () => (
  <div className="loading" role="status">
    <Ring value={0.3} />
    <span className="visually-hidden">Loading</span>
  </div>
);

export const Problem = ({ error, retry }: { error: Error; retry?: () => void }) => (
  <div className="problem" role="alert">
    <p>{error.message}</p>
    {retry && <button type="button" className="button button-quiet" onClick={retry}>Try again</button>}
  </div>
);
