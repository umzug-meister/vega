import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Alert, Box, CircularProgress, FormControl, FormLabel, IconButton,
  Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, ToggleButton,
  ToggleButtonGroup, Tooltip, Typography,
} from "@mui/material";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import { apiRequest } from "../api/api-request.js";
import { AdminCard } from "../components/AdminCard.js";
import { engagementSeries, groupEntries, PERIOD_PRESETS, presetRange, SOURCE_NAMES, type Bucket, type EngagementEntry, type EngagementSeriesPoint, type Entry, type PeriodPreset, type Resolution } from "./statistics-data.js";

interface Statistics {
  today: string;
  availableFrom: string;
  firstRunAt: string | null;
  lastSuccessfulAt: string | null;
  lastScheduledDay: string | null;
  expectedScheduledDay: string;
  entries: Entry[];
  engagement: EngagementEntry[];
}

// Reihenfolge wie SOURCE_NAMES: individuelle, schnell, check24, gemini, umzugruckzuck.de
const colors = ["#F59E0B", "#16A34A", "#9333EA", "#DC2626", "#2563EB"];
const formatDay = (day: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", dateStyle: "short" }).format(new Date(`${day}T00:00:00Z`));
const period = (bucket: { start: string; end: string }) => bucket.start === bucket.end ? formatDay(bucket.start) : `${formatDay(bucket.start)} - ${formatDay(bucket.end)}`;

function BarChart({ buckets }: { buckets: Bucket[] }) {
  const width = 900, height = 260, left = 42, right = 12, top = 14, bottom = 32;
  const totals = buckets.map((bucket) => SOURCE_NAMES.reduce((sum, source) => sum + (bucket.counts[source] ?? 0), 0));
  const maximum = Math.max(1, ...totals);
  const y = (value: number) => height - bottom - value * (height - top - bottom) / maximum;
  const slotWidth = (width - left - right) / Math.max(1, buckets.length);
  const barWidth = Math.min(56, slotWidth * 0.68);
  return (
    <Box sx={{ width: "100%", overflowX: "auto" }}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Gestapelte Balken der erfassten Root-Aufträge nach Quelle. Die Werte stehen auch in der Tabelle." style={{ width: "100%", minWidth: 480, display: "block" }}>
        <line x1={left} x2={width - right} y1={y(0)} y2={y(0)} stroke="currentColor" />
        <text x={left - 6} y={y(maximum) + 4} textAnchor="end" fontSize="12" fill="currentColor">{maximum}</text>
        <text x={left - 6} y={y(0)} textAnchor="end" fontSize="12" fill="currentColor">0</text>
        {buckets.map((bucket, index) => {
          let cumulative = 0;
          const barX = left + slotWidth * index + (slotWidth - barWidth) / 2;
          const description = `${period(bucket)}: ${SOURCE_NAMES.map((source) => `${source}: ${bucket.counts[source] ?? 0}`).join(", ")}. Gesamt: ${totals[index] ?? 0}`;
          return (
            <Tooltip key={bucket.start} title={description}>
              <g>
                {SOURCE_NAMES.map((source, sourceIndex) => {
                  const count = bucket.counts[source] ?? 0;
                  const segmentY = y(cumulative + count);
                  const segmentHeight = y(cumulative) - segmentY;
                  cumulative += count;
                  return count > 0
                    ? <rect key={source} x={barX} y={segmentY} width={barWidth} height={segmentHeight} fill={colors[sourceIndex]} fillOpacity="0.88" />
                    : null;
                })}
                <rect x={left + slotWidth * index} y={top} width={slotWidth} height={height - top - bottom} fill="transparent" />
              </g>
            </Tooltip>
          );
        })}
        {buckets.length > 0 && <text x={left} y={height - 7} fontSize="12" fill="currentColor">{formatDay(buckets[0]!.start)}</text>}
        {buckets.length > 1 && <text x={width - right} y={height - 7} textAnchor="end" fontSize="12" fill="currentColor">{formatDay(buckets[buckets.length - 1]!.end)}</text>}
      </svg>
      <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap", mt: 1 }} aria-label="Legende der Quellen">
        {SOURCE_NAMES.map((source, index) => (
          <Stack key={source} direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
            <Box component="span" sx={{ width: 14, height: 14, borderRadius: 0.5, backgroundColor: colors[index], display: "inline-block" }} />
            <Typography variant="body2">{source}</Typography>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}

function EngagementSection({ title, description, points, withLabel, withoutLabel, color, lastDay }: {
  title: string;
  description: string;
  points: EngagementSeriesPoint[];
  withLabel: string;
  withoutLabel: string;
  color: string;
  lastDay: string | null;
}) {
  const width = 900, height = 240, left = 42, right = 12, top = 14, bottom = 32;
  const maximum = Math.max(1, ...points.map((point) => point.total));
  const y = (value: number) => height - bottom - value * (height - top - bottom) / maximum;
  const baseline = height - bottom;
  const slotWidth = (width - left - right) / Math.max(1, points.length);
  const xs = points.map((_, index) => left + (index + 0.5) * slotWidth);
  const valueYs = points.map((point) => y(point.value));
  const totalYs = points.map((point) => y(point.total));
  const withoutColor = "#CBD5E1";

  function areaPath(ys: number[]): string {
    if (ys.length === 0) return "";
    const n = ys.length;
    let d = `M ${xs[0]} ${baseline}`;
    for (let i = 0; i < n; i++) d += ` L ${xs[i]} ${ys[i]}`;
    d += ` L ${xs[n - 1]} ${baseline} Z`;
    return d;
  }
  function bandPath(lower: number[], upper: number[]): string {
    if (upper.length === 0) return "";
    const n = upper.length;
    let d = `M ${xs[0]} ${lower[0]}`;
    for (let i = 0; i < n; i++) d += ` L ${xs[i]} ${upper[i]}`;
    for (let i = n - 1; i >= 0; i--) d += ` L ${xs[i]} ${lower[i]}`;
    d += " Z";
    return d;
  }

  return (
    <Box>
      <Box sx={{ width: "100%", overflowX: "auto" }}>
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={description} style={{ width: "100%", minWidth: 480, display: "block" }}>
          <line x1={left} x2={width - right} y1={baseline} y2={baseline} stroke="currentColor" />
          <text x={left - 6} y={y(maximum) + 4} textAnchor="end" fontSize="12" fill="currentColor">{maximum}</text>
          <text x={left - 6} y={baseline} textAnchor="end" fontSize="12" fill="currentColor">0</text>
          {points.length > 0 && (
            <>
              <path d={bandPath(valueYs, totalYs)} fill={withoutColor} fillOpacity="0.7" />
              <path d={areaPath(valueYs)} fill={color} fillOpacity="0.85" />
            </>
          )}
          {points.length > 0 && <text x={left} y={height - 7} fontSize="12" fill="currentColor">{formatDay(points[0]!.start)}</text>}
          {points.length > 1 && <text x={width - right} y={height - 7} textAnchor="end" fontSize="12" fill="currentColor">{formatDay(points[points.length - 1]!.end)}</text>}
        </svg>
      </Box>
      <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap", mt: 1 }} aria-label={`Legende ${title}`}>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
          <Box component="span" sx={{ width: 14, height: 14, borderRadius: 0.5, backgroundColor: color, display: "inline-block" }} />
          <Typography variant="body2">{withLabel}</Typography>
        </Stack>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
          <Box component="span" sx={{ width: 14, height: 14, borderRadius: 0.5, backgroundColor: withoutColor, display: "inline-block" }} />
          <Typography variant="body2">{withoutLabel}</Typography>
        </Stack>
      </Stack>
      <Box component="details" sx={{ mt: 2 }}>
        <summary>Werte als Tabelle anzeigen</summary>
        <TableContainer>
          <Table size="small">
            <caption>{title}</caption>
            <TableHead><TableRow>
              <TableCell component="th" scope="col">Zeitraum</TableCell>
              <TableCell component="th" scope="col">Gesamt</TableCell>
              <TableCell component="th" scope="col">{withLabel}</TableCell>
              <TableCell component="th" scope="col">{withoutLabel}</TableCell>
            </TableRow></TableHead>
            <TableBody>{points.map((point) => (
              <TableRow key={point.start}>
                <TableCell component="th" scope="row">{period(point)}{lastDay && point.end >= lastDay ? " (vorläufig)" : ""}</TableCell>
                <TableCell>{point.total}</TableCell>
                <TableCell>{point.value}</TableCell>
                <TableCell>{point.total - point.value}</TableCell>
              </TableRow>
            ))}</TableBody>
          </Table>
        </TableContainer>
      </Box>
    </Box>
  );
}

export function OrderSourceStatisticsPage() {
  const [data, setData] = useState<Statistics | null>(null);
  const [error, setError] = useState("");
  const [preset, setPreset] = useState<PeriodPreset>("7");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [customRange, setCustomRange] = useState({ from: "", to: "" });
  const [resolution, setResolution] = useState<Resolution>("day");
  const periodGroupRef = useRef<HTMLDivElement>(null);
  const [periodWidth, setPeriodWidth] = useState<number>();
  useEffect(() => {
    const group = periodGroupRef.current;
    if (!data || !group) return;
    if (group.offsetWidth > 0) setPeriodWidth(group.offsetWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setPeriodWidth(group.offsetWidth));
    observer.observe(group);
    return () => observer.disconnect();
  }, [data]);
  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<Statistics>("/api/admin/order-source-statistics", "GET", undefined, { signal: controller.signal })
      .then((result) => {
        setData(result);
        const initialRange = presetRange("7", result.today, result.availableFrom);
        setFrom(initialRange.from); setTo(initialRange.to); setCustomRange(initialRange);
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Die Statistik konnte nicht geladen werden."); });
    return () => controller.abort();
  }, []);
  const range = useMemo(() => data ? preset === "custom" ? customRange : presetRange(preset, data.today, data.availableFrom) : { from: "", to: "" }, [data, preset, customRange]);
  const buckets = useMemo(() => data && range.from && range.to ? groupEntries(data.entries, range.from, range.to, resolution) : [], [data, range, resolution]);
  const picturesSeries = useMemo(() => data && range.from && range.to ? engagementSeries(data.entries, data.engagement, range.from, range.to, resolution, "pictures") : [], [data, range, resolution]);
  const furnitureSeries = useMemo(() => data && range.from && range.to ? engagementSeries(data.entries, data.engagement, range.from, range.to, resolution, "furnitureList") : [], [data, range, resolution]);
  const fieldWidth = periodWidth === undefined ? undefined : (periodWidth - 16) / 2;
  function selectPreset(next: PeriodPreset) {
    if (!data) return;
    setError("");
    setPreset(next);
    const nextRange = next === "custom" ? customRange : presetRange(next, data.today, data.availableFrom);
    setFrom(nextRange.from); setTo(nextRange.to);
  }
  function applyRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || !from || !to || from < data.availableFrom || to > data.today || from > to) {
      setError("Bitte einen gültigen Zeitraum innerhalb der verfügbaren 24 Monate wählen.");
      return;
    }
    setError("");
    setCustomRange({ from, to });
  }
  if (!data) return error ? <Alert severity="error">{error}</Alert> : <CircularProgress aria-label="Statistik wird geladen" />;
  const last = data.lastSuccessfulAt ? new Date(data.lastSuccessfulAt) : null;
  const lastDay = last ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(last) : null;
  return (
    <Stack spacing={2}>
      <Typography variant="h5" component="h1">Statistik</Typography>
      {last ? <Typography>Letzter erfolgreicher Lauf: {new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(last)} Uhr (Europe/Berlin). Tage ab {formatDay(lastDay!)} sind vorläufig.</Typography> : <Alert severity="warning">Die Statistik wurde noch nicht erstmals berechnet.</Alert>}
      {data.firstRunAt && <Typography variant="body2">Statistik erfasst seit {new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(data.firstRunAt))} Uhr.</Typography>}
      {data.lastScheduledDay && data.lastScheduledDay < data.expectedScheduledDay && <Alert severity="warning">Der geplante Lauf ist überfällig. Der angezeigte Datenstand wird beim nächsten verfügbaren Scheduler-Termin aktualisiert.</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      <AdminCard>
        <Stack direction={{ xs: "column", md: "row" }} spacing={{ xs: 2, md: 4 }} useFlexGap sx={{ alignItems: { md: "flex-end" }, flexWrap: "wrap" }}>
          <FormControl>
            <FormLabel id="statistics-period">Zeitraum</FormLabel>
            <ToggleButtonGroup
              ref={periodGroupRef}
              value={preset}
              exclusive
              size="small"
              aria-labelledby="statistics-period"
              onChange={(_event, value: PeriodPreset | null) => { if (value) selectPreset(value); }}
              sx={{ mt: 1, "& .MuiToggleButton-root": { minWidth: 70, height: 40 } }}
            >
              {PERIOD_PRESETS.map(({ value, label }) => (
                <ToggleButton key={value} value={value}>{label}</ToggleButton>
              ))}
            </ToggleButtonGroup>
          </FormControl>
          {preset === "custom" && (
            <Box component="form" onSubmit={applyRange}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2} useFlexGap sx={{ alignItems: { sm: "center" }, flexWrap: "wrap" }}>
                <TextField label="Von" type="date" value={from} onChange={(event) => setFrom(event.target.value)} required sx={{ width: fieldWidth, flexShrink: 0, "& .MuiInputBase-root": { height: 40 } }} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: data.availableFrom, max: data.today } }} />
                <TextField label="Bis" type="date" value={to} onChange={(event) => setTo(event.target.value)} required sx={{ width: fieldWidth, flexShrink: 0, "& .MuiInputBase-root": { height: 40 } }} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: data.availableFrom, max: data.today } }} />
                <Tooltip title="Zeitraum anzeigen">
                  <IconButton type="submit" aria-label="Zeitraum anzeigen" sx={{ mt: 0.5, bgcolor: "primary.main", color: "primary.contrastText", "&:hover": { bgcolor: "primary.dark" } }}>
                    <ArrowForwardIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
            </Box>
          )}
        </Stack>
        <FormControl sx={{ mt: 2 }}>
          <FormLabel id="statistics-resolution">Gruppierung</FormLabel>
          <ToggleButtonGroup
            value={resolution}
            exclusive
            size="small"
            aria-labelledby="statistics-resolution"
            onChange={(_event, value: Resolution | null) => { if (value) setResolution(value); }}
            sx={{ mt: 1, "& .MuiToggleButton-root": { minWidth: 70, height: 40 } }}
          >
            <ToggleButton value="day">Tag</ToggleButton>
            <ToggleButton value="week">Woche</ToggleButton>
            <ToggleButton value="month">Monat</ToggleButton>
          </ToggleButtonGroup>
        </FormControl>
      </AdminCard>
      {last && <AdminCard>
        <Typography variant="h6" component="h2">Erfasste Aufträge nach Quelle</Typography>
        <BarChart buckets={buckets} />
        <Box component="details" sx={{ mt: 2 }}>
          <summary>Werte als Tabelle anzeigen</summary>
          <TableContainer>
            <Table size="small">
              <caption>Erfasste Aufträge nach Zeitraum und Quelle</caption>
              <TableHead><TableRow><TableCell component="th" scope="col">Zeitraum</TableCell>{SOURCE_NAMES.map((source) => <TableCell key={source} component="th" scope="col">{source}</TableCell>)}<TableCell component="th" scope="col">Gesamt</TableCell></TableRow></TableHead>
              <TableBody>{buckets.map((bucket) => <TableRow key={bucket.start}><TableCell component="th" scope="row">{period(bucket)}{lastDay && bucket.end >= lastDay ? " (vorläufig)" : ""}</TableCell>{SOURCE_NAMES.map((source) => <TableCell key={source}>{bucket.counts[source] ?? 0}</TableCell>)}<TableCell>{SOURCE_NAMES.reduce((sum, source) => sum + (bucket.counts[source] ?? 0), 0)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </TableContainer>
        </Box>
      </AdminCard>}
      {last && <AdminCard>
        <Typography variant="h6" component="h2">Anfragen mit Bildern</Typography>
        <EngagementSection
          title="Anfragen mit Bildern"
          description="Anfragen mit Bildern im Verhältnis zur Gesamtzahl der Anfragen."
          points={picturesSeries}
          withLabel="Mit Bildern"
          withoutLabel="Ohne Bilder"
          color="#0EA5E9"
          lastDay={lastDay}
        />
      </AdminCard>}
      {last && <AdminCard>
        <Typography variant="h6" component="h2">Ausgefüllte Möbellisten</Typography>
        <EngagementSection
          title="Ausgefüllte Möbellisten"
          description="Ausgefüllte Möbellisten im Verhältnis zur Gesamtzahl der Anfragen."
          points={furnitureSeries}
          withLabel="Mit Möbelliste"
          withoutLabel="Ohne Möbelliste"
          color="#F97316"
          lastDay={lastDay}
        />
      </AdminCard>}
    </Stack>
  );
}
