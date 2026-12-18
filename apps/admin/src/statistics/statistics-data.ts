export const SOURCE_NAMES = [
  "individuelle", "schnell", "check24", "gemini", "umzugruckzuck.de",
] as const;
export type Source = typeof SOURCE_NAMES[number];
export type Resolution = "day" | "week" | "month";
export interface Entry { day: string; source: string; count: number }
export interface Bucket { start: string; end: string; counts: Record<string, number> }

export const METRIC_NAMES = ["pictures", "furnitureList"] as const;
export type MetricName = typeof METRIC_NAMES[number];
export interface EngagementEntry { day: string; metric: string; count: number }
export interface EngagementSeriesPoint { start: string; end: string; total: number; value: number }

const SOURCE_CATEGORIES: Record<string, Source> = {
  individuelle: "individuelle",
  schnell: "schnell",
  check24: "check24",
  gemini: "gemini",
  "umzugruckzuck.de": "umzugruckzuck.de",
  UmzugRuckZuck: "umzugruckzuck.de",
  "umzugruckzuck24.de": "umzugruckzuck.de",
};

export function shiftDay(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export type PeriodPreset = "7" | "30" | "90" | "custom";
export const PERIOD_PRESETS: ReadonlyArray<{ value: PeriodPreset; label: string }> = [
  { value: "7", label: "7 Tage" },
  { value: "30", label: "30 Tage" },
  { value: "90", label: "90 Tage" },
  { value: "custom", label: "Zeitraum wählen" },
];

export function presetRange(preset: Exclude<PeriodPreset, "custom">, today: string, availableFrom: string): { from: string; to: string } {
  const start = shiftDay(today, -(Number(preset) - 1));
  return { from: start < availableFrom ? availableFrom : start, to: today };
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
    for (const entry of byDay.get(day) ?? []) {
      const category = SOURCE_CATEGORIES[entry.source];
      if (category)
        bucket.counts[category] = (bucket.counts[category] ?? 0) + entry.count;
    }
  }
  return [...grouped.values()];
}

export function engagementSeries(
  entries: Entry[],
  engagement: EngagementEntry[],
  from: string,
  to: string,
  resolution: Resolution,
  metric: MetricName,
): EngagementSeriesPoint[] {
  const totalByDay = new Map<string, number>();
  for (const entry of entries) {
    totalByDay.set(entry.day, (totalByDay.get(entry.day) ?? 0) + entry.count);
  }
  const metricByDay = new Map<string, number>();
  for (const entry of engagement) {
    if (entry.metric !== metric) continue;
    metricByDay.set(entry.day, (metricByDay.get(entry.day) ?? 0) + entry.count);
  }
  const grouped = new Map<string, EngagementSeriesPoint>();
  for (let day = from; day <= to; day = shiftDay(day, 1)) {
    const date = new Date(`${day}T00:00:00Z`);
    const key = resolution === "day" ? day
      : resolution === "month" ? `${day.slice(0, 7)}-01`
        : shiftDay(day, -((date.getUTCDay() + 6) % 7));
    let point = grouped.get(key);
    if (!point) {
      point = { start: day, end: day, total: 0, value: 0 };
      grouped.set(key, point);
    }
    point.end = day;
    point.total += totalByDay.get(day) ?? 0;
    point.value += metricByDay.get(day) ?? 0;
  }
  return [...grouped.values()];
}
