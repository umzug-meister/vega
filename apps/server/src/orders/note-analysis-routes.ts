import { Router, type Response } from "express";
import type { AppConfig } from "../config.js";
import { getAppSettings } from "../settings/settings-service.js";
import { loadCatalogFromDb, loadServiceCatalogFromDb } from "../inbox/inbox-routes.js";
import { AnalysisError, type CatalogEntry, type ServiceCatalogEntry } from "../inbox/analysis.js";
import { GeminiError, VertexGeminiClient, type GeminiClient } from "../inbox/gemini-client.js";
import { analyzeNote, type NoteAnalysisContext } from "./note-analysis.js";

const ANALYSES_PER_HOUR = 10;
const NOTE_MAX_CHARS = 5000;

export interface NoteAnalysisRouterDeps {
  gemini: GeminiClient | null;
  loadCatalog?: () => Promise<CatalogEntry[]>;
  loadServiceCatalog?: () => Promise<ServiceCatalogEntry[]>;
  loadBoxVolumes?: () => Promise<{ box: number | null; wardrobeBox: number | null }>;
  now?: () => number;
}

const ERROR_MESSAGES: Record<string, string> = {
  GEMINI_AUTH_FAILED:
    "Die Anmeldung bei Google (Vertex AI) ist fehlgeschlagen. Bitte Service-Account und Rolle prüfen.",
  GEMINI_REQUEST_REJECTED:
    "Gemini hat die Anfrage abgelehnt. Bitte Projekt, Region und Modell prüfen.",
  GEMINI_TIMEOUT: "Gemini hat nicht rechtzeitig geantwortet.",
  CATALOG_EMPTY: "Der Möbelkatalog ist leer.",
};

function fail(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
}

function handleError(res: Response, error: unknown, next: (e: unknown) => void) {
  if (error instanceof GeminiError || error instanceof AnalysisError) {
    fail(res, error.status, error.code, ERROR_MESSAGES[error.code] ?? "Die Analyse konnte nicht verarbeitet werden.");
    return;
  }
  next(error);
}

interface NoteAnalysisBody {
  note?: unknown;
  context?: unknown;
}

function validateInput(value: unknown): { ok: true; note: string; context: NoteAnalysisContext } | { ok: false; message: string } {
  const body = typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
  const note = typeof body.note === "string" ? body.note : "";
  if (!note.trim() || note.length > NOTE_MAX_CHARS) {
    return { ok: false, message: "Die Notiz ist erforderlich (max. 5000 Zeichen)." };
  }
  const context = typeof body.context === "object" && body.context !== null && !Array.isArray(body.context)
    ? (body.context as NoteAnalysisContext)
    : {};
  return { ok: true, note, context };
}

/** Staff-only endpoint that proposes order deltas from the customer note via Gemini. */
export function createNoteAnalysisRouter(deps: NoteAnalysisRouterDeps): Router {
  const router = Router();
  const loadCatalog = deps.loadCatalog ?? loadCatalogFromDb;
  const loadServiceCatalog = deps.loadServiceCatalog ?? loadServiceCatalogFromDb;
  const loadBoxVolumes =
    deps.loadBoxVolumes ??
    (async () => {
      const settings = await getAppSettings();
      return { box: settings.boxCbm, wardrobeBox: settings.kleiderboxCbm };
    });
  const now = deps.now ?? Date.now;
  const analysisLog = new Map<string, number[]>();
  const runningAnalyses = new Set<string>();

  router.post("/analyze", async (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (!deps.gemini) {
      return fail(res, 503, "GEMINI_NOT_CONFIGURED", "Die KI-Analyse ist nicht aktiviert.");
    }
    const input = validateInput(req.body);
    if (!input.ok) return fail(res, 400, "INVALID_NOTE", input.message);

    const userId = String(res.locals.staffUser?.id ?? "unknown");
    const current = now();
    const recent = (analysisLog.get(userId) ?? []).filter((t) => current - t < 3_600_000);
    if (recent.length >= ANALYSES_PER_HOUR) {
      return fail(res, 429, "ANALYSIS_RATE_LIMITED", "Zu viele Analysen. Bitte später erneut versuchen.");
    }
    if (runningAnalyses.has(userId)) {
      return fail(res, 429, "ANALYSIS_BUSY", "Es läuft bereits eine Analyse.");
    }
    runningAnalyses.add(userId);
    analysisLog.set(userId, [...recent, current]);

    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });
    try {
      const result = await analyzeNote(
        {
          gemini: deps.gemini,
          loadCatalog,
          loadServiceCatalog,
          loadBoxVolumes,
        },
        { note: input.note, context: input.context },
        controller.signal,
      );
      res.json({ data: result });
    } catch (error) {
      handleError(res, error, next);
    } finally {
      runningAnalyses.delete(userId);
    }
  });

  return router;
}

export function createConfiguredNoteAnalysisRouter(
  config: Pick<AppConfig, "gemini">,
): Router {
  return createNoteAnalysisRouter({
    gemini: config.gemini ? new VertexGeminiClient(config.gemini) : null,
  });
}
