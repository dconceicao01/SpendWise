import wasmAsset from "zxing-wasm/reader/zxing_reader.wasm";

/**
 * Browsers without a QR reader of their own use a WebAssembly one, which would
 * otherwise be downloaded from a public CDN.
 */
export async function prepareReceiptReader(): Promise<void> {
  const { setZXingModuleOverrides } = await import("barcode-detector/ponyfill");
  const asset: unknown = wasmAsset;
  const url =
    typeof asset === "string" ? asset : (asset as { uri: string }).uri;
  setZXingModuleOverrides({ locateFile: () => url });
}

/** The browser drops the photo by itself: it is only ever held in memory. */
export function discardPhoto(uri: string): void {
  if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
}
