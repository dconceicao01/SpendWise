// https://docs.expo.dev/guides/customizing-metro/
import { getDefaultConfig } from "expo/metro-config";

const config = getDefaultConfig(import.meta.dirname);

// The QR code reader used by browsers without a built-in one is a WebAssembly
// file. Bundle it so that it is served by SpendWise and not by a public CDN.
if (!config.resolver.assetExts.includes("wasm")) {
  config.resolver.assetExts.push("wasm");
}

export default config;
