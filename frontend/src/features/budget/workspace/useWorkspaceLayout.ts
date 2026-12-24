import { Platform, useWindowDimensions } from "react-native";

export function useWorkspaceLayout() {
  const { width } = useWindowDimensions();
  return { isCompact: width < 600, isNative: Platform.OS !== "web" };
}
