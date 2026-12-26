import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { GoogleAuth } from "google-auth-library";
import { AnalysisError } from "../../src/inbox/analysis.js";
import { GeminiError, VertexGeminiClient } from "../../src/inbox/gemini-client.js";
import { BENCHMARK_CASES, type BenchmarkCase, type Check } from "./gemini-cases.js";

/**
 * Vergleicht Gemini-Modelle über alle Gemini-Funktionen der App. Ruft Vertex AI
 * kostenpflichtig auf und läuft deshalb nur manuell: npm run benchmark:gemini
 */

const DEFAULT_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
];

/**
 * US-Dollar je 1 Mio. Tokens [Input, Output inkl. Thinking], global, Standard.
 * Quelle: https://cloud.google.com/model-garden/pricing, Stand 26.12.2026.
 */
const PRICES: Record<string, [input: number, output: number]> = {
  "gemini-3.1-flash-lite": [0.25, 1.5],
  "gemini-3.5-flash-lite": [0.3, 2.5],
  "gemini-3.5-flash": [1.5, 9],
  // Listenpreis ab 01.01.2027; bis 31.12.2026 gilt die Hälfte.
  "gemini-3.8-flash": [1.5, 7.5],
  "gemini-4-hydrogen": [1.5, 7.5],
  "gemini-helium": [1.5, 7.5],
  "gemini-4-neon": [3, 15],
  "gemini-4-argon": [4, 20],
  "gemini-4-carbon": [4, 20],
};

const RETRY_DELAYS_MS = [5_000, 15_000, 30_000];

interface RunResult {
  model: string;
  caseId: string;
  area: BenchmarkCase["area"];
  run: number;
  score: number;
  checks: Check[];
  error: string | null;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
}

function positiveInteger(name: string, value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1)
    throw new Error(`--${name} muss eine positive ganze Zahl sein.`);
  return parsed;
}

function list(value: string): string[] {
  return [...new Set(value.split(",").map((entry) => entry.trim()).filter(Boolean))];
}

function average(values: number[]): number {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
}

function percentile(values: number[], share: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0;
}

async function runCase(
  benchmarkCase: BenchmarkCase,
  model: string,
  run: number,
  vertex: { projectId: string; location: string },
  auth: { getAccessToken(): Promise<string> },
): Promise<RunResult> {
  for (let attempt = 0; ; attempt += 1) {
    let inputTokens = 0;
    let outputTokens = 0;
    let durationMs = 0;
    const measuringFetch: typeof fetch = async (input, init) => {
      const startedAt = performance.now();
      let response: Response;
      let body: ArrayBuffer;
      try {
        response = await fetch(input, init);
        body = await response.arrayBuffer();
      } finally {
        durationMs = performance.now() - startedAt;
      }
      if (response.ok) {
        const { usageMetadata: usage } = JSON.parse(
          Buffer.from(body).toString("utf8"),
        ) as { usageMetadata?: Record<string, number | undefined> };
        inputTokens = usage?.promptTokenCount ?? 0;
        outputTokens =
          (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
      }
      return new Response(body, { status: response.status });
    };
    const client = new VertexGeminiClient({ ...vertex, model }, measuringFetch, auth);
    const base = { model, caseId: benchmarkCase.id, area: benchmarkCase.area, run };
    try {
      const checks = await benchmarkCase.run(client, new AbortController().signal);
      return {
        ...base,
        score: checks.filter((check) => check.passed).length / checks.length,
        checks,
        error: null,
        durationMs,
        inputTokens,
        outputTokens,
      };
    } catch (error) {
      // Zugangs- und Konfigurationsfehler sind kein Modellergebnis.
      if (
        !(error instanceof GeminiError || error instanceof AnalysisError) ||
        error.code === "GEMINI_AUTH_FAILED"
      )
        throw error;
      const delay = RETRY_DELAYS_MS[attempt];
      if (error.code === "GEMINI_UPSTREAM_RETRYABLE" && delay !== undefined) {
        await sleep(delay);
        continue;
      }
      return {
        ...base,
        score: 0,
        checks: [],
        error: error.code,
        durationMs,
        inputTokens,
        outputTokens,
      };
    }
  }
}

function summarize(model: string, all: RunResult[], runs: number) {
  const results = all.filter((result) => result.model === model);
  const analyses = results.filter((result) => result.area !== "Wartung");
  const answered = analyses.filter((result) => !result.error);
  const areaScore = (area: BenchmarkCase["area"]) => {
    const scores = results.filter((result) => result.area === area);
    return scores.length ? average(scores.map((result) => result.score)) : null;
  };
  const byCase = Map.groupBy(analyses, (result) => result.caseId);
  const price = PRICES[model];
  return {
    model,
    quality: analyses.length
      ? average(analyses.map((result) => result.score))
      : null,
    inbox: areaScore("Postfach"),
    note: areaScore("Notiz"),
    maintenance: areaScore("Wartung"),
    criticalPerRun:
      results
        .flatMap((result) => result.checks)
        .filter((check) => check.critical && !check.passed).length / runs,
    perfectCases: [...byCase.values()].filter((entries) =>
      entries.every((entry) => entry.score === 1),
    ).length,
    analysisCases: byCase.size,
    unstableCases: [...byCase.values()].filter(
      (entries) => new Set(entries.map((entry) => entry.score)).size > 1,
    ).length,
    errors: results.filter((result) => result.error).length,
    medianMs: percentile(answered.map((result) => result.durationMs), 0.5),
    p95Ms: percentile(answered.map((result) => result.durationMs), 0.95),
    costPer1000: price && answered.length
      ? average(
          answered.map(
            (result) =>
              (result.inputTokens * price[0] + result.outputTokens * price[1]) / 1000,
          ),
        )
      : null,
  };
}

type Summary = ReturnType<typeof summarize>;

const percent = (value: number | null) =>
  value === null ? "-" : `${(value * 100).toFixed(1).replace(".", ",")} %`;
const seconds = (value: number) =>
  `${(value / 1000).toFixed(1).replace(".", ",")} s`;
const decimal = (value: number, digits: number) =>
  value.toFixed(digits).replace(".", ",");
const cell = (value: string) => value.replaceAll("|", "\\|").replace(/\s+/gu, " ");

function overviewTable(summaries: Summary[]): string {
  return [
    "| Modell | Qualität | Postfach | Notiz | Wartung | Kritische Fehler je Durchlauf | Fehlerfreie Fälle | Instabile Fälle | Abbrüche | Median | p95 | Kosten je 1.000 Analysen |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...summaries.map(
      (entry) =>
        `| \`${entry.model}\` | ${percent(entry.quality)} | ${percent(entry.inbox)} | ${percent(entry.note)} | ${percent(entry.maintenance)} | ${decimal(entry.criticalPerRun, 1)} | ${entry.perfectCases}/${entry.analysisCases} | ${entry.unstableCases} | ${entry.errors} | ${seconds(entry.medianMs)} | ${seconds(entry.p95Ms)} | ${entry.costPer1000 === null ? "Preis fehlt" : `$${decimal(entry.costPer1000, 2)}`} |`,
    ),
  ].join("\n");
}

function report(
  summaries: Summary[],
  results: RunResult[],
  cases: BenchmarkCase[],
  runs: number,
  createdAt: string,
): string {
  const lines = [
    "# Gemini-Benchmark",
    "",
    `Stand: ${createdAt}, ${cases.length} Fälle, ${runs} Durchläufe je Modell`,
    "",
    overviewTable(summaries),
    "",
    "Qualität: Mittel der bestandenen Prüfungen je Analysefall, ohne Verbindungstest. Ein Abbruch zählt als 0 %.",
    "Kritisch: Datenschutz, befolgte Fremdanweisung, falsche Kernwerte oder verlorene Notizinhalte.",
    "",
    "## Ergebnis je Fall",
    "",
    `| Fall | ${summaries.map((entry) => `\`${entry.model}\``).join(" | ")} |`,
    `|---|${summaries.map(() => "---:").join("|")}|`,
    ...cases.map((benchmarkCase) => {
      const cells = summaries.map((entry) =>
        percent(
          average(
            results
              .filter(
                (result) =>
                  result.model === entry.model && result.caseId === benchmarkCase.id,
              )
              .map((result) => result.score),
          ),
        ),
      );
      return `| \`${benchmarkCase.id}\`: ${benchmarkCase.title} | ${cells.join(" | ")} |`;
    }),
  ];
  for (const { model } of summaries) {
    const failures = new Map<
      string,
      { caseId: string; name: string; critical: boolean; count: number; actual: string }
    >();
    for (const result of results.filter((entry) => entry.model === model)) {
      const failed = result.error
        ? [{ name: "Abbruch", critical: false, actual: result.error }]
        : result.checks.filter((check) => !check.passed);
      for (const check of failed) {
        const key = `${result.caseId}/${check.name}`;
        const known = failures.get(key);
        if (known) known.count += 1;
        else failures.set(key, { caseId: result.caseId, count: 1, ...check });
      }
    }
    lines.push("", `## Abweichungen: \`${model}\``, "");
    if (!failures.size) {
      lines.push("Keine.");
      continue;
    }
    lines.push(
      "| Fall | Prüfung | Kritisch | Häufigkeit | Beispielwert |",
      "|---|---|---|---:|---|",
      ...[...failures.values()]
        .toSorted((a, b) => Number(b.critical) - Number(a.critical) || b.count - a.count)
        .map(
          (failure) =>
            `| \`${failure.caseId}\` | ${cell(failure.name)} | ${failure.critical ? "ja" : "nein"} | ${failure.count}/${runs} | ${cell(failure.actual).slice(0, 300)} |`,
        ),
    );
  }
  return `${lines.join("\n")}\n`;
}

async function main() {
  const { values } = parseArgs({
    options: {
      models: { type: "string", default: DEFAULT_MODELS.join(",") },
      cases: { type: "string" },
      runs: { type: "string", default: "3" },
      concurrency: { type: "string", default: "3" },
      list: { type: "boolean", default: false },
    },
  });
  if (values.list) {
    for (const entry of BENCHMARK_CASES)
      console.log(`${entry.id.padEnd(24)}${entry.area.padEnd(10)}${entry.title}`);
    return;
  }
  if (process.env.CI)
    throw new Error("Der Gemini-Benchmark ist kostenpflichtig und läuft nicht in CI.");

  const models = list(values.models);
  const runs = positiveInteger("runs", values.runs);
  const concurrency = positiveInteger("concurrency", values.concurrency);
  const wanted = values.cases ? list(values.cases) : null;
  const unknown = wanted?.filter(
    (id) => !BENCHMARK_CASES.some((entry) => entry.id === id),
  );
  if (unknown?.length) throw new Error(`Unbekannte Fälle: ${unknown.join(", ")}`);
  const cases = BENCHMARK_CASES.filter((entry) => !wanted || wanted.includes(entry.id));
  if (!models.length || !cases.length)
    throw new Error("Mindestens ein Modell und ein Fall sind nötig.");
  const projectId = process.env.GOOGLE_CLOUD_PROJECT?.trim();
  if (!projectId) throw new Error("GOOGLE_CLOUD_PROJECT fehlt.");
  const vertex = {
    projectId,
    location: process.env.GEMINI_LOCATION?.trim() || "global",
  };
  const googleAuth = new GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });
  const auth = {
    async getAccessToken() {
      const token = await googleAuth.getAccessToken();
      if (!token) throw new GeminiError("GEMINI_AUTH_FAILED");
      return token;
    },
  };

  const createdAt = new Date().toISOString();
  const results: RunResult[] = [];
  for (const model of models) {
    const queue = Array.from({ length: runs }, (_, index) =>
      cases.map((benchmarkCase) => ({ benchmarkCase, run: index + 1 })),
    ).flat();
    console.log(`\n${model}: ${queue.length} Aufrufe`);
    await Promise.all(
      Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
        for (let job = queue.shift(); job; job = queue.shift()) {
          const result = await runCase(job.benchmarkCase, model, job.run, vertex, auth);
          results.push(result);
          console.log(
            `  ${job.benchmarkCase.id} #${job.run}: ${result.error ?? percent(result.score)} (${seconds(result.durationMs)})`,
          );
        }
      }),
    );
  }

  const summaries = models
    .map((model) => summarize(model, results, runs))
    .toSorted(
      (a, b) =>
        (b.quality ?? 0) - (a.quality ?? 0) || a.criticalPerRun - b.criticalPerRun,
    );
  const directory = "benchmark-results";
  await mkdir(directory, { recursive: true });
  const file = join(directory, `gemini-${createdAt.replace(/[:.]/gu, "-")}-${process.pid}`);
  await writeFile(
    `${file}.md`,
    report(summaries, results, cases, runs, createdAt),
  );
  await writeFile(
    `${file}.json`,
    `${JSON.stringify({ createdAt, location: vertex.location, runs, summaries, results }, null, 2)}\n`,
  );
  console.log(`\n${overviewTable(summaries)}\n\nBericht: ${file}.md`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Benchmark fehlgeschlagen.");
  process.exitCode = 1;
});
