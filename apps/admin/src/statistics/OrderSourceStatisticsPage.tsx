import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Alert, Box, Button, Checkbox, CircularProgress, FormControl, FormControlLabel,
  FormGroup, FormLabel, Radio, RadioGroup, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Tooltip, Typography,
} from "@mui/material";
import { apiRequest } from "../api/api-request.js";
import { AdminCard } from "../components/AdminCard.js";
import { groupEntries, shiftDay, SOURCE_NAMES, yearBefore, type Bucket, type Entry, type Resolution, type Source } from "./statistics-data.js";

interface Statistics {
  today: string;
  availableFrom: string;
  firstRunAt: string | null;
  lastSuccessfulAt: string | null;
  lastScheduledDay: string | null;
  expectedScheduledDay: string;
  entries: Entry[];
}

const colors = ["#075985", "#9a3412", "#3f6212", "#6b21a8", "#0f766e", "#a16207", "#9f1239", "#1d4ed8", "#4b5563", "#52525b"];
const formatDay = (day: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", dateStyle: "short" }).format(new Date(`${day}T00:00:00Z`));
const period = (bucket: Bucket) => bucket.start === bucket.end ? formatDay(bucket.start) : `${formatDay(bucket.start)} - ${formatDay(bucket.end)}`;

function AreaChart({ buckets, visible }: { buckets: Bucket[]; visible: Source[] }) {
  const width = 900, height = 260, left = 42, right = 12, top = 14, bottom = 32;
  const totals = buckets.map((bucket) => visible.reduce((sum, source) => sum + (bucket.counts[source] ?? 0), 0));
  const maximum = Math.max(1, ...totals);
  const x = (index: number) => left + (width - left - right) * (buckets.length === 1 ? 0.5 : index / (buckets.length - 1));
  const y = (value: number) => height - bottom - value * (height - top - bottom) / maximum;
  const cumulative = buckets.map(() => 0);
  const paths = visible.map((source) => {
    const lower = [...cumulative];
    buckets.forEach((bucket, index) => { cumulative[index] = (cumulative[index] ?? 0) + (bucket.counts[source] ?? 0); });
    const upperPoints = buckets.length === 1
      ? [`${left},${y(cumulative[0] ?? 0)}`, `${width - right},${y(cumulative[0] ?? 0)}`]
      : buckets.map((_bucket, index) => `${x(index)},${y(cumulative[index] ?? 0)}`);
    const lowerPoints = buckets.length === 1
      ? [`${width - right},${y(lower[0] ?? 0)}`, `${left},${y(lower[0] ?? 0)}`]
      : buckets.map((_bucket, index) => `${x(index)},${y(lower[index] ?? 0)}`).reverse();
    return { source, points: [...upperPoints, ...lowerPoints].join(" ") };
  });
  return (
    <Box sx={{ width: "100%", overflowX: "auto" }}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Gestapelte Anzahl erfasster Root-Aufträge nach Quelle. Die Werte stehen auch in der Tabelle." style={{ width: "100%", minWidth: 480, display: "block" }}>
        <line x1={left} x2={width - right} y1={y(0)} y2={y(0)} stroke="currentColor" />
        <text x={left - 6} y={y(maximum) + 4} textAnchor="end" fontSize="12" fill="currentColor">{maximum}</text>
        <text x={left - 6} y={y(0)} textAnchor="end" fontSize="12" fill="currentColor">0</text>
        {paths.map(({ source, points }) => <polygon key={source} points={points} fill={colors[SOURCE_NAMES.indexOf(source)]} fillOpacity="0.8" />)}
        {buckets.map((bucket, index) => {
          const itemWidth = (width - left - right) / Math.max(1, buckets.length);
          const description = `${period(bucket)}: ${visible.map((source) => `${source}: ${bucket.counts[source] ?? 0}`).join(", ")}. Gesamt: ${totals[index] ?? 0}`;
          return <Tooltip key={bucket.start} title={description}><rect x={Math.max(left, x(index) - itemWidth / 2)} y={top} width={itemWidth} height={height - top - bottom} fill="transparent" /></Tooltip>;
        })}
        {buckets.length > 0 && <text x={left} y={height - 7} fontSize="12" fill="currentColor">{formatDay(buckets[0]!.start)}</text>}
        {buckets.length > 1 && <text x={width - right} y={height - 7} textAnchor="end" fontSize="12" fill="currentColor">{formatDay(buckets[buckets.length - 1]!.end)}</text>}
      </svg>
    </Box>
  );
}

export function OrderSourceStatisticsPage() {
  const [data, setData] = useState<Statistics | null>(null);
  const [error, setError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [range, setRange] = useState({ from: "", to: "" });
  const [resolution, setResolution] = useState<Resolution>("week");
  const [visible, setVisible] = useState<Source[]>([...SOURCE_NAMES]);
  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<Statistics>("/api/admin/order-source-statistics", "GET", undefined, { signal: controller.signal })
      .then((result) => {
        setData(result);
        const start = shiftDay(yearBefore(result.today), 1);
        setFrom(start); setTo(result.today); setRange({ from: start, to: result.today });
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Die Statistik konnte nicht geladen werden."); });
    return () => controller.abort();
  }, []);
  const buckets = useMemo(() => data && range.from && range.to ? groupEntries(data.entries, range.from, range.to, resolution) : [], [data, range, resolution]);
  function applyRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || !from || !to || from < data.availableFrom || to > data.today || from > to) {
      setError("Bitte einen gültigen Zeitraum innerhalb der verfügbaren 24 Monate wählen.");
      return;
    }
    setError("");
    setRange({ from, to });
  }
  if (!data) return error ? <Alert severity="error">{error}</Alert> : <CircularProgress aria-label="Statistik wird geladen" />;
  const last = data.lastSuccessfulAt ? new Date(data.lastSuccessfulAt) : null;
  const lastDay = last ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(last) : null;
  return (
    <Stack spacing={2}>
      <Typography variant="h5" component="h1">Auftragsquellen</Typography>
      <Alert severity="info">Nur nachweisbare Root-Aufträge werden gezählt. Bereits gelöschte oder nicht eindeutig erkennbare Altaufträge fehlen möglicherweise. Die Quelle entspricht dem Wert bei der ersten Erfassung.</Alert>
      {last ? <Typography>Letzter erfolgreicher Lauf: {new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(last)} Uhr (Europe/Berlin). Tage ab {formatDay(lastDay!)} sind vorläufig.</Typography> : <Alert severity="warning">Die Statistik wurde noch nicht erstmals berechnet.</Alert>}
      {data.firstRunAt && <Typography variant="body2">Statistik erfasst seit {new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(data.firstRunAt))} Uhr.</Typography>}
      {data.lastScheduledDay && data.lastScheduledDay < data.expectedScheduledDay && <Alert severity="warning">Der geplante Lauf ist überfällig. Der angezeigte Datenstand wird beim nächsten verfügbaren Scheduler-Termin aktualisiert.</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      <AdminCard>
        <Box component="form" onSubmit={applyRange}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" } }}>
            <TextField label="Von" type="date" value={from} onChange={(event) => setFrom(event.target.value)} required slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: data.availableFrom, max: data.today } }} />
            <TextField label="Bis" type="date" value={to} onChange={(event) => setTo(event.target.value)} required slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: data.availableFrom, max: data.today } }} />
            <Button type="submit" variant="contained">Zeitraum anzeigen</Button>
          </Stack>
        </Box>
        <FormControl sx={{ mt: 2 }}>
          <FormLabel id="statistics-resolution">Gruppierung</FormLabel>
          <RadioGroup row aria-labelledby="statistics-resolution" value={resolution} onChange={(event) => setResolution(event.target.value as Resolution)}>
            <FormControlLabel value="day" control={<Radio />} label="Tag" />
            <FormControlLabel value="week" control={<Radio />} label="Woche" />
            <FormControlLabel value="month" control={<Radio />} label="Monat" />
          </RadioGroup>
        </FormControl>
      </AdminCard>
      {last && <AdminCard>
        <Typography variant="h6" component="h2">Erfasste Aufträge nach Quelle</Typography>
        <AreaChart buckets={buckets} visible={visible} />
        <FormControl component="fieldset" sx={{ mt: 1 }}>
          <FormLabel component="legend">Quellen einblenden</FormLabel>
          <FormGroup row>
            {SOURCE_NAMES.map((source, index) => <FormControlLabel key={source} control={<Checkbox checked={visible.includes(source)} onChange={(event) => setVisible((previous) => event.target.checked ? SOURCE_NAMES.filter((item) => item === source || previous.includes(item)) : previous.filter((item) => item !== source))} sx={{ color: colors[index], "&.Mui-checked": { color: colors[index] } }} />} label={source} />)}
          </FormGroup>
        </FormControl>
        <Box component="details" sx={{ mt: 2 }}>
          <summary>Werte als Tabelle anzeigen</summary>
          <TableContainer>
            <Table size="small">
              <caption>Erfasste Aufträge nach Zeitraum und eingeblendeter Quelle</caption>
              <TableHead><TableRow><TableCell component="th" scope="col">Zeitraum</TableCell>{visible.map((source) => <TableCell key={source} component="th" scope="col">{source}</TableCell>)}<TableCell component="th" scope="col">Gesamt</TableCell></TableRow></TableHead>
              <TableBody>{buckets.map((bucket) => <TableRow key={bucket.start}><TableCell component="th" scope="row">{period(bucket)}{lastDay && bucket.end >= lastDay ? " (vorläufig)" : ""}</TableCell>{visible.map((source) => <TableCell key={source}>{bucket.counts[source] ?? 0}</TableCell>)}<TableCell>{visible.reduce((sum, source) => sum + (bucket.counts[source] ?? 0), 0)}</TableCell></TableRow>)}</TableBody>
            </Table>
          </TableContainer>
        </Box>
      </AdminCard>}
    </Stack>
  );
}
