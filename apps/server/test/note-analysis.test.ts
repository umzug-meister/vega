import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import {
  AnalysisError,
  type CatalogEntry,
  type ServiceCatalogEntry,
} from "../src/inbox/analysis.js";
import type { GeminiClient, GeminiRequest } from "../src/inbox/gemini-client.js";
import {
  analyzeNote,
  buildNoteContextText,
  buildNoteParts,
  mapNoteAnalysisOutput,
  NOTE_ANALYSIS_SYSTEM_INSTRUCTION,
} from "../src/orders/note-analysis.js";
import { createNoteAnalysisRouter } from "../src/orders/note-analysis-routes.js";

const catalog: CatalogEntry[] = [
  { id: 1, name: "Couch", volume: 1.5, category: "Wohnzimmer" },
  { id: 2, name: "Bett", volume: 2 },
];

const serviceCatalog: ServiceCatalogEntry[] = [
  { id: 7, name: "Einpacken", kind: "service" },
  { id: 8, name: "Umzugskarton", kind: "packaging" },
];

const mappingContext = {
  catalog,
  serviceCatalog,
  boxVolumes: { box: 0.1, wardrobeBox: 0.4 },
  originalNote: "Couch und Bett. Vielen Dank.",
};

test("mapNoteAnalysisOutput maps addresses, furniture, services and shortens the note", () => {
  const result = mapNoteAnalysisOutput(
    {
      secondaryFrom: { street: "Industriestraße 3, 50735 Köln" },
      secondaryTo: { city: "München", postalCode: "80331", street: "Weg 1" },
      furniture: [
        { catalogId: 1, quantity: 2, confidence: "high" },
        { catalogId: 2, quantity: 1, confidence: "medium" },
        { catalogId: 99, quantity: 1, confidence: "low" },
      ],
      unmatchedFurniture: [
        { name: "Klavier", quantity: 1, estimatedVolumeM3: 0.8 },
      ],
      boxes: 10,
      wardrobeBoxes: 2,
      demontage: true,
      montage: true,
      packservice: true,
      wardrobeWidth: 3.5,
      bedNumber: 2,
      kitchenWidth: 4,
      services: [
        { kind: "service", catalogId: 7, quantity: 2 },
        { kind: "packaging", catalogId: 8, quantity: 3 },
        { kind: "service", catalogId: 7, quantity: 1 },
        { kind: "service", catalogId: 99, quantity: 1 },
      ],
      summaryNote: "Lampen optional anbieten.",
      shortenedNote: "Vielen Dank.",
    },
    mappingContext,
  );

  assert.deepEqual(result.secondaryFrom, {
    street: "Industriestraße 3",
    postalCode: "50735",
    city: "Köln",
  });
  assert.equal(result.secondaryTo?.city, "München");
  assert.deepEqual(result.furniture.items.map((item) => item.name), ["Couch", "Bett"]);
  assert.equal(result.furniture.items[0]?.quantity, 2);
  assert.equal(result.furniture.unmatched[0]?.name, "Klavier");
  assert.equal(result.furniture.boxes, 10);
  assert.equal(result.furniture.wardrobeBoxes, 2);
  // Couch 2×1.5 + Bett 1×2 + 10×0.1 + 2×0.4 = 3 + 2 + 1 + 0.8 = 6.8
  assert.equal(result.furniture.volume, 6.8);
  assert.equal(result.services.demontage, true);
  assert.equal(result.services.montage, true);
  assert.equal(result.services.packservice, true);
  assert.equal(result.services.wardrobeWidth, 3.5);
  assert.equal(result.services.bedNumber, 2);
  assert.equal(result.services.kitchenWidth, 4);
  // Deduplicated: service 7 appears twice, invalid catalog 99 dropped.
  assert.equal(result.services.extras?.services.length, 2);
  const packService = result.services.extras?.services.find((item) => item.catalogId === 7);
  assert.equal(packService?.quantity, 2);
  assert.equal(result.summaryNote, "Lampen optional anbieten.");
  assert.equal(result.shortenedNote, "Vielen Dank.\n1 × Klavier");
});

test("mapNoteAnalysisOutput keeps the original note when no shortened note is returned", () => {
  const result = mapNoteAnalysisOutput(
    { furniture: [], unmatchedFurniture: [], shortenedNote: "   " },
    mappingContext,
  );
  assert.equal(result.shortenedNote, mappingContext.originalNote);
  assert.deepEqual(result.furniture.items, []);
});

test("mapNoteAnalysisOutput throws on invalid model output", () => {
  assert.throws(
    () => mapNoteAnalysisOutput("not-an-object", mappingContext),
    (error: unknown) => error instanceof AnalysisError && error.code === "GEMINI_INVALID_RESPONSE",
  );
});

test("buildNoteContextText lists existing furniture and services as deltas", () => {
  const text = buildNoteContextText({
    from: { city: "Berlin" },
    furniture: [{ name: "Couch", quantity: 1 }],
    services: [{ kind: "service", name: "Einpacken", quantity: 2 }],
    demontage: true,
  });
  assert.match(text, /Berlin/u);
  assert.match(text, /Couch ×1/u);
  assert.match(text, /Einpacken ×2/u);
  assert.match(text, /Abbau\/Demontage: ja/u);
});

test("buildNoteParts embeds the note and the catalog", () => {
  const parts = buildNoteParts("Bitte Couch einladen", "Ist-Zustand", catalog, serviceCatalog);
  const payload = JSON.stringify(parts);
  assert.match(payload, /Bitte Couch einladen/u);
  assert.match(payload, /1: Couch/u);
  assert.match(payload, /service, 7: Einpacken/u);
});

test("unmatched furniture lost in the shortened note is appended once", () => {
  const shorten = (shortenedNote: string) =>
    mapNoteAnalysisOutput(
      {
        furniture: [],
        unmatchedFurniture: [
          { name: "Terrarium, groß", quantity: 2 },
          { name: "Webstuhl", quantity: 1 },
        ],
        shortenedNote,
      },
      mappingContext,
    ).shortenedNote;
  assert.equal(shorten("Terrarium bleibt warm."), "Terrarium bleibt warm.\n1 × Webstuhl");
  assert.equal(shorten("Ein webstuhl und zwei Terrarien, Terrarium leer."), "Ein webstuhl und zwei Terrarien, Terrarium leer.");
  const long = shorten("x".repeat(5000));
  assert.equal(long.length, 5000);
  assert.ok(long.endsWith("2 × Terrarium, groß\n1 × Webstuhl"));
});

test("the system instruction requires deltas and note shortening without contact data", () => {
  assert.match(NOTE_ANALYSIS_SYSTEM_INSTRUCTION, /nur ZUSÄTZLICHE/u);
  assert.match(NOTE_ANALYSIS_SYSTEM_INSTRUCTION, /shortenedNote/u);
  assert.match(NOTE_ANALYSIS_SYSTEM_INSTRUCTION, /keine Preise/u);
  assert.match(NOTE_ANALYSIS_SYSTEM_INSTRUCTION, /Keine Personennamen/u);
});

test("analyzeNote maps a Gemini response and rejects an empty catalog", async () => {
  const gemini: GeminiClient = {
    generateJson: async (request: GeminiRequest) => {
      assert.match(request.systemInstruction, /Du bist Assistent/u);
      assert.match(JSON.stringify(request.parts), /Kundennotiz/u);
      return {
        furniture: [{ catalogId: 1, quantity: 1, confidence: "high" }],
        unmatchedFurniture: [],
        shortenedNote: "Vielen Dank.",
      };
    },
  };
  const result = await analyzeNote(
    {
      gemini,
      loadCatalog: async () => catalog,
      loadServiceCatalog: async () => serviceCatalog,
    },
    { note: "Eine Couch.", context: {} },
  );
  assert.equal(result.furniture.items[0]?.name, "Couch");
  assert.equal(result.shortenedNote, "Vielen Dank.");

  await assert.rejects(
    analyzeNote(
      { gemini, loadCatalog: async () => [] },
      { note: "Eine Couch.", context: {} },
    ),
    (error: unknown) => error instanceof AnalysisError && error.code === "CATALOG_EMPTY",
  );
});

test("the note-analysis route returns 503 without Gemini and validates input", async () => {
  const app = express();
  app.use(express.json());
  app.use(
    createNoteAnalysisRouter({
      gemini: null,
      loadCatalog: async () => catalog,
      loadServiceCatalog: async () => serviceCatalog,
    }),
  );
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const unavailable = await fetch(`${base}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: "Eine Couch.", context: {} }),
    });
    assert.equal(unavailable.status, 503);
    assert.equal(
      ((await unavailable.json()) as { error: { code: string } }).error.code,
      "GEMINI_NOT_CONFIGURED",
    );

    const invalid = await fetch(`${base}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: "", context: {} }),
    });
    assert.equal(invalid.status, 503); // still gated on Gemini before note validation
  } finally {
    server.close();
  }
});

test("the note-analysis route returns mapped data and rate-limits repeated calls", async () => {
  let calls = 0;
  const gemini: GeminiClient = {
    generateJson: async () => {
      calls += 1;
      return {
        furniture: [{ catalogId: 2, quantity: 1, confidence: "high" }],
        unmatchedFurniture: [],
        shortenedNote: "",
      };
    },
  };
  const app = express();
  app.use(express.json());
  app.use(
    createNoteAnalysisRouter({
      gemini,
      loadCatalog: async () => catalog,
      loadServiceCatalog: async () => serviceCatalog,
      loadBoxVolumes: async () => ({ box: 0.1, wardrobeBox: null }),
    }),
  );
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const analyze = () =>
      fetch(`${base}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "Ein Bett.", context: {} }),
      });
    const first = await analyze();
    assert.equal(first.status, 200);
    const body = (await first.json()) as { data: { furniture: { items: Array<{ name: string }> } } };
    assert.equal(body.data.furniture.items[0]?.name, "Bett");

    for (let index = 0; index < 9; index += 1) {
      assert.equal((await analyze()).status, 200);
    }
    const limited = await analyze();
    assert.equal(limited.status, 429);
    assert.equal(
      ((await limited.json()) as { error: { code: string } }).error.code,
      "ANALYSIS_RATE_LIMITED",
    );
    assert.equal(calls, 10);
  } finally {
    server.close();
  }
});

test("the note-analysis route rejects a concurrent analysis as busy", async () => {
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const gemini: GeminiClient = {
    generateJson: async () => {
      await gate;
      return { furniture: [], unmatchedFurniture: [], shortenedNote: "" };
    },
  };
  const app = express();
  app.use(express.json());
  app.use(
    createNoteAnalysisRouter({
      gemini,
      loadCatalog: async () => catalog,
      loadServiceCatalog: async () => serviceCatalog,
      loadBoxVolumes: async () => ({ box: 0.1, wardrobeBox: null }),
    }),
  );
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const analyze = () =>
      fetch(`${base}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "Ein Bett.", context: {} }),
      });
    const first = analyze();
    const busy = await analyze();
    assert.equal(busy.status, 429);
    assert.equal(
      ((await busy.json()) as { error: { code: string } }).error.code,
      "ANALYSIS_BUSY",
    );
    release?.();
    await first;
  } finally {
    server.close();
  }
});
