import { useSyncExternalStore } from "react";

const STORAGE_KEY = "vega.worldClocksEnabled";
const CHANGE_EVENT = "vega-world-clocks-preference";
const DEFAULT_ENABLED = true;
let fallbackEnabled: boolean | undefined;

function readEnabled(): boolean {
  if (fallbackEnabled !== undefined) return fallbackEnabled;
  if (typeof window === "undefined") return DEFAULT_ENABLED;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === null ? DEFAULT_ENABLED : stored !== "false";
  } catch {
    return DEFAULT_ENABLED;
  }
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Stores the preference for this browser and notifies mounted components. */
export function setWorldClocksEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "true" : "false");
    fallbackEnabled = undefined;
  } catch {
    // Private mode: keep the chosen value for this tab until it is reloaded.
    fallbackEnabled = enabled;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useWorldClocksEnabled(): boolean {
  return useSyncExternalStore(subscribe, readEnabled, () => DEFAULT_ENABLED);
}
