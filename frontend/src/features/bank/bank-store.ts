import { useCallback, useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { bankApi } from "./bank-api";
import type { BankOverview } from "./bank-types";

/** Every screen shows the same list, whichever of them changed it. */
let overview: BankOverview | null = null;
let version = 0;
const listeners = new Set<() => void>();

function publish(next: BankOverview | null) {
  version += 1;
  overview = next;
  listeners.forEach((listener) => listener());
}

/** Forgets the list when the person signs out. */
export function resetBank() {
  publish(null);
}

/** Runs a change, which answers with the updated list. */
export async function changeBank<T extends BankOverview>(
  operation: () => Promise<T>,
) {
  const next = await operation();
  publish(next);
  return next;
}

/** Reads the list. A slow answer never replaces what changed in the meantime. */
async function readBank(operation: () => Promise<BankOverview>) {
  const before = version;
  const next = await operation();
  if (before === version) publish(next);
  return next;
}

/** For the pages that can be the first to open. */
export function loadBank(accessToken: string) {
  return readBank(() => bankApi.overview(accessToken));
}

export function refreshBank(accessToken: string) {
  return readBank(() => bankApi.refresh(accessToken));
}

/** Null until it is known, so other screens work without it. */
export function useBankOverview() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => overview,
    () => null,
  );
  return current?.available ? current : null;
}

/** Loads the list and asks the bank for news, now and when the app comes back. */
export function useBankUpdates(accessToken: string) {
  const update = useCallback(async () => {
    try {
      const known = await loadBank(accessToken);
      const isConnected =
        known.available &&
        known.connections.some((connection) =>
          connection.accounts.some((account) => account.enabled),
        );
      if (isConnected) await refreshBank(accessToken);
    } catch {
      // The list stays as it was; the rest of the app does not depend on it.
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    const timer = setTimeout(() => void update(), 0);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void update();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [accessToken, update]);
}
