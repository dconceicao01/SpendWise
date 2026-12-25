import type { AppMode } from "./app-mode";

export type ModeColors = { strong: string; soft: string; border: string };

/** Each mode has its own color, so that it is clear where an expense goes. */
export const modeColors: Record<AppMode, ModeColors> = {
  budget: { strong: "#285c3c", soft: "#e6f0e7", border: "#bcd3c0" },
  trips: { strong: "#1f5a8c", soft: "#e4eef7", border: "#b5cce0" },
};
