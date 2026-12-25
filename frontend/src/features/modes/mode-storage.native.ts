import * as SecureStore from "expo-secure-store";

export type StoredChoice = "mode" | "trip";

export async function readChoice(choice: StoredChoice): Promise<string | null> {
  return SecureStore.getItemAsync(`spendwise.${choice}`);
}

export async function writeChoice(
  choice: StoredChoice,
  value: string,
): Promise<void> {
  await SecureStore.setItemAsync(`spendwise.${choice}`, value);
}
