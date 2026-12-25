export type StoredChoice = "mode" | "trip";

export async function readChoice(choice: StoredChoice): Promise<string | null> {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(`spendwise.${choice}`);
}

export async function writeChoice(
  choice: StoredChoice,
  value: string,
): Promise<void> {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(`spendwise.${choice}`, value);
  }
}
