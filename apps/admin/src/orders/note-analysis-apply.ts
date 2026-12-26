import type {
  NoteAnalysisResult,
  OrderFurnitureInput,
  OrderServiceInput,
} from "@vega/domain";
import { createEmptyAddress, type OrderFormValue } from "./order-form-types.js";

export interface NoteAnalysisSelection {
  addresses: boolean;
  furniture: boolean;
  services: boolean;
  note: boolean;
}

function hasAddress(address: Partial<Record<"street" | "postalCode" | "city", string>>): boolean {
  return Boolean(address.street?.trim() || address.postalCode?.trim() || address.city?.trim());
}

function mergeFurniture(
  existing: OrderFurnitureInput[],
  additions: NoteAnalysisResult["furniture"]["items"],
): OrderFurnitureInput[] {
  const merged = [...existing];
  for (const item of additions) {
    const quantity = Math.max(1, Math.round(item.quantity));
    const existingIndex = item.catalogId === undefined
      ? -1
      : merged.findIndex((entry) => entry.catalogId === item.catalogId);
    if (existingIndex >= 0) {
      merged[existingIndex] = {
        ...merged[existingIndex]!,
        quantity: merged[existingIndex]!.quantity + quantity,
      };
      continue;
    }
    merged.push({
      name: item.name,
      quantity,
      ...(item.volume !== undefined ? { volume: item.volume } : {}),
      ...(item.category !== undefined ? { category: item.category } : {}),
      ...(item.catalogId !== undefined ? { catalogId: item.catalogId } : {}),
    });
  }
  return merged;
}

function mergeServices(
  existing: OrderServiceInput[],
  additions: OrderServiceInput[],
): OrderServiceInput[] {
  const merged = [...existing];
  for (const service of additions) {
    if (service.quantity <= 0) continue;
    const existingIndex = merged.findIndex(
      (entry) => entry.catalogId === service.catalogId && entry.kind === service.kind,
    );
    if (existingIndex >= 0 && service.catalogId !== undefined) {
      merged[existingIndex] = {
        ...merged[existingIndex]!,
        quantity: merged[existingIndex]!.quantity + service.quantity,
      };
      continue;
    }
    merged.push({ ...service });
  }
  return merged;
}

/**
 * Merges confirmed note-analysis suggestions onto the current order form value.
 * Only selected sections are applied; unmatched furniture stays in the note.
 */
export function applyNoteAnalysis(
  value: OrderFormValue,
  result: NoteAnalysisResult,
  selection: NoteAnalysisSelection,
): Partial<OrderFormValue> {
  const patch: Partial<OrderFormValue> = {};
  const details = { ...value.details };
  const furniture = { ...details.furniture };

  if (selection.addresses) {
    if (result.secondaryFrom && hasAddress(result.secondaryFrom)) {
      details.secondaryFrom = { ...createEmptyAddress(), ...result.secondaryFrom };
      details.showSecondaryFrom = true;
    }
    if (result.secondaryTo && hasAddress(result.secondaryTo)) {
      details.secondaryTo = { ...createEmptyAddress(), ...result.secondaryTo };
      details.showSecondaryTo = true;
    }
  }

  if (selection.furniture) {
    furniture.items = mergeFurniture(furniture.items, result.furniture.items);
    furniture.boxes = furniture.boxes + (result.furniture.boxes ?? 0);
    furniture.wardrobeBoxes = furniture.wardrobeBoxes + (result.furniture.wardrobeBoxes ?? 0);
    furniture.volume = furniture.volume + result.furniture.volume;
    if (result.furniture.unmatched.length > 0) furniture.volumeComplete = false;
  }

  if (selection.services) {
    details.extras = {
      ...details.extras,
      services: mergeServices(details.extras.services, result.services.extras?.services ?? []),
    };
    const from = { ...value.from };
    const to = value.to ? { ...value.to } : undefined;
    if (result.services.demontage !== undefined) from.demontage = result.services.demontage;
    if (result.services.packservice !== undefined) from.packservice = result.services.packservice;
    if (result.services.wardrobeWidth !== undefined) from.wardrobeWidth = result.services.wardrobeWidth;
    if (result.services.bedNumber !== undefined) from.bedNumber = result.services.bedNumber;
    if (result.services.kitchenWidth !== undefined) from.kitchenWidth = result.services.kitchenWidth;
    if (to && result.services.montage !== undefined) to.montage = result.services.montage;
    patch.from = from;
    if (to) patch.to = to;
  }

  details.furniture = furniture;
  patch.details = details;

  if (selection.note) {
    patch.note = result.shortenedNote;
  }

  return patch;
}
