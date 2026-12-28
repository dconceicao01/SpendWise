import { Platform } from "react-native";

/** A screen inside the app, as plain data that the browser can keep. */
export type SavedPlace = {
  mode: string;
  place: Record<string, unknown>;
  /** Kept for when the page is refreshed. Changing it is not a new screen. */
  extra?: Record<string, unknown>;
};

const storageKey = "spendwise.place";

function readStored(): SavedPlace | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  try {
    const stored = window.sessionStorage.getItem(storageKey);
    return stored ? (JSON.parse(stored) as SavedPlace) : null;
  } catch {
    return null;
  }
}

/** Where to start: after a refresh, or from an address such as /debts. */
let startingPlace = readStored();

export function startAt(place: SavedPlace | null) {
  startingPlace = place;
}

export function getStartingPlace(mode: string): SavedPlace | null {
  return startingPlace?.mode === mode ? startingPlace : null;
}

/** Lasts as long as the browser tab, so that a refresh stays on the screen. */
export function storePlace(place: SavedPlace | null) {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  try {
    if (place) window.sessionStorage.setItem(storageKey, JSON.stringify(place));
    else window.sessionStorage.removeItem(storageKey);
  } catch {
    // Without storage, a refresh opens the first screen.
  }
}
