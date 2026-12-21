import assert from "node:assert/strict";
import test from "node:test";
import type { NoteAnalysisResult } from "@vega/domain";
import {
  applyNoteAnalysis,
  type NoteAnalysisSelection,
} from "../src/orders/note-analysis-apply.js";
import { createEmptyOrder } from "../src/orders/order-form-types.js";

const all: NoteAnalysisSelection = {
  addresses: true,
  furniture: true,
  services: true,
  note: true,
};

function result(overrides: Partial<NoteAnalysisResult> = {}): NoteAnalysisResult {
  return {
    furniture: { items: [], unmatched: [], volume: 0 },
    services: {},
    summaryNote: "",
    shortenedNote: "",
    ...overrides,
  };
}

test("applyNoteAnalysis merges furniture and deduplicates by catalog id", () => {
  const value = createEmptyOrder();
  value.details.furniture.items = [{ name: "Couch", quantity: 1, volume: 1.5, catalogId: 1 }];
  value.details.furniture.volume = 1.5;

  const patch = applyNoteAnalysis(
    value,
    result({
      furniture: {
        items: [
          { name: "Couch", quantity: 1, volume: 1.5, catalogId: 1 },
          { name: "Bett", quantity: 2, volume: 2, catalogId: 2 },
        ],
        unmatched: [{ name: "Klavier", quantity: 1, estimatedVolume: 0.8 }],
        volume: 4.5,
        boxes: 10,
      },
    }),
    all,
  );

  assert.equal(patch.details?.furniture.items.length, 2);
  assert.equal(patch.details?.furniture.items[0]?.quantity, 2);
  assert.equal(patch.details?.furniture.items[1]?.name, "Bett");
  assert.equal(patch.details?.furniture.boxes, 10);
  assert.equal(patch.details?.furniture.volume, 6);
  // Unmatched furniture makes the volume incomplete.
  assert.equal(patch.details?.furniture.volumeComplete, false);
});

test("applyNoteAnalysis enables additional addresses", () => {
  const value = createEmptyOrder();
  const patch = applyNoteAnalysis(
    value,
    result({
      secondaryFrom: { street: "Weg 1", postalCode: "10115", city: "Berlin" },
      secondaryTo: { city: "München" },
    }),
    all,
  );

  assert.equal(patch.details?.showSecondaryFrom, true);
  assert.equal(patch.details?.secondaryFrom?.city, "Berlin");
  assert.equal(patch.details?.secondaryFrom?.street, "Weg 1");
  assert.equal(patch.details?.showSecondaryTo, true);
  assert.equal(patch.details?.secondaryTo?.city, "München");
});

test("applyNoteAnalysis merges services onto address flags and extras", () => {
  const value = createEmptyOrder();
  value.to = createEmptyOrder().to;
  const patch = applyNoteAnalysis(
    value,
    result({
      services: {
        demontage: true,
        montage: true,
        packservice: true,
        wardrobeWidth: 3.5,
        bedNumber: 2,
        extras: {
          services: [
            { kind: "service", catalogId: 7, name: "Einpacken", quantity: 2 },
          ],
        },
      },
    }),
    all,
  );

  assert.equal(patch.from?.demontage, true);
  assert.equal(patch.from?.packservice, true);
  assert.equal(patch.from?.wardrobeWidth, 3.5);
  assert.equal(patch.from?.bedNumber, 2);
  assert.equal(patch.to?.montage, true);
  assert.equal(patch.details?.extras.services.length, 1);
  assert.equal(patch.details?.extras.services[0]?.quantity, 2);
});

test("applyNoteAnalysis replaces the note with the shortened version", () => {
  const value = createEmptyOrder();
  value.note = "Couch und Bett. Vielen Dank.";
  const patch = applyNoteAnalysis(
    value,
    result({ shortenedNote: "Vielen Dank." }),
    all,
  );
  assert.equal(patch.note, "Vielen Dank.");
});

test("applyNoteAnalysis only applies selected sections", () => {
  const value = createEmptyOrder();
  const patch = applyNoteAnalysis(
    value,
    result({
      secondaryFrom: { city: "Berlin" },
      furniture: { items: [{ name: "Bett", quantity: 1, volume: 2, catalogId: 2 }], unmatched: [], volume: 2 },
      shortenedNote: "Kurz",
    }),
    { addresses: true, furniture: false, services: false, note: false },
  );

  assert.equal(patch.details?.showSecondaryFrom, true);
  assert.equal(patch.details?.furniture.items.length, 0);
  assert.equal(patch.note, undefined);
});
