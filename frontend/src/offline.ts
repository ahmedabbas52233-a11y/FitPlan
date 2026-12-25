import { useSyncExternalStore } from "react";

export function startOfflineSupport() {
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => {}));
  }
}

/** Saved pages belong to one person. Forget them whenever somebody signs in or out. */
export async function forgetSavedPages() {
  if ("caches" in window) await caches.delete("fitplan-data").catch(() => false);
}

export const useOnline = () =>
  useSyncExternalStore(
    (listener) => {
      addEventListener("online", listener);
      addEventListener("offline", listener);
      return () => {
        removeEventListener("online", listener);
        removeEventListener("offline", listener);
      };
    },
    () => navigator.onLine,
  );
