import { useSyncExternalStore } from "react";
import { readChoice, writeChoice } from "./mode-storage";

export type AppMode = "budget" | "trips";

let mode: AppMode = "budget";
const listeners = new Set<() => void>();

function update(next: AppMode) {
  if (mode === next) return;
  mode = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Opens the app in the mode that was used last on this device. */
export async function initializeAppMode() {
  if ((await readChoice("mode")) === "trips") update("trips");
}

export function setAppMode(next: AppMode) {
  update(next);
  // Without storage the app still works; it just opens in the budget mode.
  void writeChoice("mode", next).catch(() => undefined);
}

export function useAppMode(): AppMode {
  return useSyncExternalStore(
    subscribe,
    () => mode,
    () => "budget",
  );
}

export async function readLastTrip(): Promise<string | null> {
  return readChoice("trip").catch(() => null);
}

export function rememberLastTrip(tripId: string) {
  void writeChoice("trip", tripId).catch(() => undefined);
}
