import { QueryClient, useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { api, ApiError, type Activity, type Catalog, type Entry, type Progress, type User, type Week } from "./api";
import { toast } from "./ui/toast";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: "always", // offline, the service worker answers
      staleTime: 30_000,
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
    mutations: { networkMode: "always", onError: (error) => toast(error.message, "error") },
  },
});

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api.get<User | null>("/me") });
export const useCatalog = () =>
  useQuery({ queryKey: ["catalog"], queryFn: () => api.get<Catalog>("/catalog"), staleTime: Infinity });
export const useWeek = (start: string) =>
  useQuery({ queryKey: ["week", start], queryFn: () => api.get<Week>(`/week?start=${start}`), placeholderData: keepPreviousData });
export const useProgress = () => useQuery({ queryKey: ["progress"], queryFn: () => api.get<Progress>("/progress") });
export const useSuggestions = () =>
  useQuery({ queryKey: ["suggestions"], queryFn: () => api.get<Activity[]>("/suggestions") });

/** Everything that a change to a plan can affect. */
export function usePlanRefresh() {
  const client = useQueryClient();
  return () =>
    Promise.all(["week", "progress", "suggestions", "me", "entry", "diary"].map((key) => client.invalidateQueries({ queryKey: [key] })));
}

export function useLibraryRefresh() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      ["activities", "suggestions", "week", "me", "admin", "diary"].map((key) => client.invalidateQueries({ queryKey: [key] })),
    );
}

export type EntryChanges = Partial<Pick<Entry, "planned_date" | "status" | "minutes" | "note" | "effort">>;

/** Change a session. The board moves at once and slides back if the server refuses. */
export function useUpdateEntry(start: string) {
  const client = useQueryClient();
  const refresh = usePlanRefresh();
  const key = ["week", start];
  return useMutation({
    mutationFn: ({ id, ...changes }: EntryChanges & { id: number }) => api.patch<Entry>(`/entries/${id}`, changes),
    onMutate: async ({ id, ...changes }) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Week>(key);
      if (before) {
        const entries = before.entries.map((e) => (e.id === id ? { ...e, ...changes } : e));
        const done = entries.reduce((sum, e) => sum + (e.status === "done" ? e.minutes : 0), 0);
        client.setQueryData<Week>(key, {
          ...before,
          entries,
          done_minutes: done,
          percent: Math.min(100, Math.floor((done * 100) / before.goal)),
        });
      }
      return { before };
    },
    onError: (error, _, context) => {
      if (context?.before) client.setQueryData(key, context.before);
      toast(error.message, "error");
    },
    onSettled: refresh,
  });
}
