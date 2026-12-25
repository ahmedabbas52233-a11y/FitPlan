import type { Discipline } from "../api";

/** The court is dark in both themes, so 3D scenes always use these steps. */
export const COURT_COLORS: Record<Discipline, string> = {
  cardio: "#f0683f",
  strength: "#3f97e6",
  flexibility: "#c08f0c",
  balance: "#a679f0",
  recovery: "#2fae86",
};
export const CHALK = "#f3f8f4";
export const LINE = "#ffd43b";
export const court = (dark: boolean) => (dark ? "#07332f" : "#0a4a45");
