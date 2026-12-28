import { useEffect } from "react";
import { startAt, type SavedPlace } from "./app-place";

/** Apps have no browser history; Android's back button has its own hook. */
export function useBrowserHistory(
  _current: SavedPlace | null,
  _restore: (place: SavedPlace) => void,
) {
  useEffect(() => startAt(null), []);
}
