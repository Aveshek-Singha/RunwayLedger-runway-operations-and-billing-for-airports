export type AirportTimeStyle = "datetime" | "date" | "time";

const STYLES: Record<AirportTimeStyle, Intl.DateTimeFormatOptions> = {
  datetime: { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  date: { day: "numeric", month: "short", year: "numeric" },
  time: { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
};

/** Shows a stored UTC instant in the Airport's time zone: `10 Dec 2026, 09:30`. */
export function formatAirportTime(iso: string, timeZone: string, style: AirportTimeStyle = "datetime"): string {
  return new Intl.DateTimeFormat("en-GB", { ...STYLES[style], timeZone }).format(new Date(iso));
}

function wallParts(epochMs: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(epochMs));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

/** How far the zone's wall clock is ahead of UTC at an instant, in milliseconds. */
function offsetMs(epochMs: number, timeZone: string): number {
  const wall = wallParts(epochMs, timeZone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return asUtc - Math.floor(epochMs / 1000) * 1000;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** The Airport's wall time for an instant, as a `datetime-local` input wants it: `2026-12-10T09:30`. */
export function toAirportWallTime(iso: string, timeZone: string): string {
  const wall = wallParts(new Date(iso).getTime(), timeZone);
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}`;
}

const WALL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** The UTC instant for a valid wall time that exists at the Airport. */
export function fromAirportWallTime(wall: string, timeZone: string): string | null {
  const match = WALL_TIME.exec(wall);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - offsetMs(guess, timeZone);
  const instant = guess - offsetMs(first, timeZone);
  const iso = new Date(instant).toISOString();
  return toAirportWallTime(iso, timeZone) === wall ? iso : null;
}

/** `UTC+06:00` for Asia/Dhaka. */
export function timeZoneOffsetLabel(timeZone: string, at: string | Date = new Date()): string {
  const part = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(new Date(at))
    .find((item) => item.type === "timeZoneName")?.value;
  if (!part || part === "GMT") return "UTC+00:00";
  return part.replace("GMT", "UTC");
}
