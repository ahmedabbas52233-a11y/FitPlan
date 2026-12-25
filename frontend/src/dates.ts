/** Calendar days travel as "YYYY-MM-DD". Arithmetic stays in UTC so clock changes can't shift a day. */
const DAY = 86_400_000;

const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);

export const addDays = (iso: string, days: number) => new Date(parse(iso).getTime() + days * DAY).toISOString().slice(0, 10);

export const localToday = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
};

export const weekday = (iso: string) => (parse(iso).getUTCDay() + 6) % 7;
export const weekStart = (iso: string) => addDays(iso, -weekday(iso));

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
  return (iso: string) => format.format(parse(iso));
};

export const dayName = formatter({ weekday: "long" });
export const dayShort = formatter({ weekday: "short" });
export const dayNumber = formatter({ day: "numeric" });
export const dayMonth = formatter({ day: "numeric", month: "short" });
export const fullDay = formatter({ weekday: "long", day: "numeric", month: "long" });

export const monthName = formatter({ month: "long", year: "numeric" });

export const weekLabel = (start: string) => `${dayMonth(start)} to ${dayMonth(addDays(start, 6))}`;

export function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
}
