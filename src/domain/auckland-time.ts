export const AUCKLAND_TIME_ZONE = "Pacific/Auckland";

const date = new Intl.DateTimeFormat("en-NZ", { dateStyle: "medium", timeZone: AUCKLAND_TIME_ZONE });
const dateTime = new Intl.DateTimeFormat("en-NZ", { dateStyle: "medium", timeStyle: "short", timeZone: AUCKLAND_TIME_ZONE });
const inputTime = new Intl.DateTimeFormat("en-NZ", {
  timeZone: AUCKLAND_TIME_ZONE,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function formatAucklandDate(value: Date | string): string {
  return date.format(new Date(value));
}

export function formatAucklandDateTime(value: Date | string): string {
  return dateTime.format(new Date(value));
}

export function aucklandDateTimeInput(value: Date | string): string {
  const parts = Object.fromEntries(inputTime.formatToParts(new Date(value)).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function parseAucklandDateTimeInput(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error("Enter a valid Auckland date and time.");
  const wallTime = Date.parse(`${value}Z`);
  if (!Number.isFinite(wallTime)) throw new Error("Enter a valid Auckland date and time.");

  // Sample both sides so a daylight-saving change cannot hide a possible offset.
  const day = 86_400_000;
  const candidates = [wallTime - day, wallTime + day].map((sample) => {
    const offset = Date.parse(`${aucklandDateTimeInput(new Date(sample))}Z`) - sample;
    return wallTime - offset;
  });
  const matching = [...new Set(candidates)].filter((instant) => aucklandDateTimeInput(new Date(instant)) === value);
  if (matching.length !== 1) throw new Error("Choose an Auckland time that exists once. This time is invalid or falls within a daylight-saving change.");
  return new Date(matching[0]!);
}

export function aucklandDateInput(value: Date = new Date()): string {
  return aucklandDateTimeInput(value).slice(0, 10);
}

// Use UTC arithmetic as a calendar for date-only values such as delivery dates.
export function aucklandCalendarDay(value: Date): Date {
  return new Date(`${aucklandDateInput(value)}T00:00:00Z`);
}
