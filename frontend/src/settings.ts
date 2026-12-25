import { useSyncExternalStore } from "react";

export type Theme = "auto" | "light" | "dark";
export type Motion = "auto" | "full" | "reduced";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const prefersReduced = matchMedia("(prefers-reduced-motion: reduce)");
const prefersDark = matchMedia("(prefers-color-scheme: dark)");
prefersReduced.addEventListener("change", notify);
prefersDark.addEventListener("change", notify);

const root = document.documentElement;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function saveSetting(name: "theme" | "motion", value: string) {
  if (value === "auto") delete root.dataset[name];
  else root.dataset[name] = value;
  try {
    localStorage.setItem(`fitplan-${name}`, value);
  } catch {
    // Private windows may refuse storage. The choice still holds for this visit.
  }
  notify();
}

export const useSetting = (name: "theme" | "motion") =>
  useSyncExternalStore(subscribe, () => root.dataset[name] ?? "auto");

export const useReducedMotion = () =>
  useSyncExternalStore(subscribe, () =>
    root.dataset.motion ? root.dataset.motion === "reduced" : prefersReduced.matches,
  );

export const useIsDark = () =>
  useSyncExternalStore(subscribe, () => (root.dataset.theme ? root.dataset.theme === "dark" : prefersDark.matches));
