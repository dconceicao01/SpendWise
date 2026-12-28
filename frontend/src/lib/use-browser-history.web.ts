import { useEffect, useRef } from "react";
import { startAt, storePlace, type SavedPlace } from "./app-place";

const stateKey = "spendwisePlace";

function isSameScreen(left: SavedPlace, right: SavedPlace) {
  return (
    left.mode === right.mode &&
    JSON.stringify(left.place) === JSON.stringify(right.place)
  );
}

/**
 * Adds each screen to the browser's history, so that Back and Forward move
 * between screens and a refresh stays on the same one. The address does not
 * change. Pass null while the screen is still being decided.
 */
export function useBrowserHistory(
  current: SavedPlace | null,
  restore: (place: SavedPlace) => void,
) {
  const latestRestore = useRef(restore);
  useEffect(() => {
    latestRestore.current = restore;
  });

  const serialized = current ? JSON.stringify(current) : "";
  useEffect(() => {
    if (!serialized) return;
    startAt(null);
    const next = JSON.parse(serialized) as SavedPlace;
    storePlace(next);
    const { state } = window.history;
    const entry = state?.[stateKey] as SavedPlace | undefined;
    // The router keeps its own data in the same state.
    const nextState = { ...state, [stateKey]: next };
    if (!entry || isSameScreen(entry, next))
      window.history.replaceState(nextState, "");
    else window.history.pushState(nextState, "");
  }, [serialized]);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const entry = event.state?.[stateKey] as SavedPlace | undefined;
      if (entry) latestRestore.current(entry);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
}
