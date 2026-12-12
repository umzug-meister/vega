export const SOURCE_NAMES = [
  "individuelle", "gemini", "check24", "umzugruckzuck.de", "schnell",
  "express", "Moebelliste", "UmzugRuckZuck", "umzugruckzuck24.de",
  "Unbekannt/Sonstige",
] as const;
export type Source = typeof SOURCE_NAMES[number];
export type Resolution = "day" | "week" | "month";
export interface Entry { day: string; source: string; count: number }
export interface Bucket { start: string; end: string; counts: Record<string, number> }

export function shiftDay(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function yearBefore(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year! - 1, month!, 0)).getUTCDate();
  return `${year! - 1}-${String(month).padStart(2, "0")}-${String(Math.min(date!, lastDay)).padStart(2, "0")}`;
}

export function groupEntries(entries: Entry[], from: string, to: string, resolution: Resolution): Bucket[] {
  const grouped = new Map<string, Bucket>();
  const byDay = new Map<string, Entry[]>();
  for (const entry of entries) {
    const list = byDay.get(entry.day) ?? [];
    list.push(entry);
    byDay.set(entry.day, list);
  }
  for (let day = from; day <= to; day = shiftDay(day, 1)) {
    const date = new Date(`${day}T00:00:00Z`);
    const key = resolution === "day" ? day
      : resolution === "month" ? `${day.slice(0, 7)}-01`
        : shiftDay(day, -((date.getUTCDay() + 6) % 7));
    let bucket = grouped.get(key);
    if (!bucket) {
      bucket = { start: day, end: day, counts: {} };
      grouped.set(key, bucket);
    }
    bucket.end = day;
    for (const entry of byDay.get(day) ?? [])
      bucket.counts[entry.source] = (bucket.counts[entry.source] ?? 0) + entry.count;
  }
  return [...grouped.values()];
}
