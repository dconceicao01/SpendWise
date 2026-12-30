import { requireOptionalNativeModule } from "expo";
import { Linking, Platform } from "react-native";

/** Only in the Android app. */
const mbWay = requireOptionalNativeModule<{ open(): boolean }>(
  "SpendwiseMbWay",
);

const playStore =
  "https://play.google.com/store/apps/details?id=pt.sibs.android.mbway";
const appStore = "https://apps.apple.com/app/id918126133";

/**
 * MB WAY publishes no link that opens it. Where the app can't be started
 * directly, its store page has an "Open" button. Null on a computer.
 */
function storePage() {
  if (Platform.OS === "android") return playStore;
  if (Platform.OS === "ios") return appStore;
  const userAgent = globalThis.navigator?.userAgent ?? "";
  if (/Android/i.test(userAgent)) return playStore;
  if (/iPhone|iPod/i.test(userAgent)) return appStore;
  return null;
}

export const canOpenMbWay = () => storePage() !== null;

export async function openMbWay() {
  if (mbWay?.open()) return;
  const page = storePage();
  if (page) await Linking.openURL(page);
}
