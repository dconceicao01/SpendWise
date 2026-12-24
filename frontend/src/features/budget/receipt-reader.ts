import { File } from "expo-file-system";

/** Android and iOS read QR codes with the reader built into the app. */
export async function prepareReceiptReader(): Promise<void> {}

/** Deletes the copy of the chosen photo that the picker leaves in the cache. */
export function discardPhoto(uri: string): void {
  try {
    // The type checker resolves the web version of this class, without delete().
    (new File(uri) as File & { delete(): void }).delete();
  } catch {
    // The system clears the app's cache; a failed clean-up must not block entry.
  }
}
