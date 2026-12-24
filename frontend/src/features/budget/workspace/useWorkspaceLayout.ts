import { Platform, useWindowDimensions } from "react-native";

export function useWorkspaceLayout() {
  const { width } = useWindowDimensions();
  const isCompact = width < 600;
  const isNative = Platform.OS !== "web";
  return { isCompact, isNative, hasBottomMenu: isNative || isCompact };
}
