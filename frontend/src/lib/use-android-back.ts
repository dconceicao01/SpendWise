import { useCallback } from "react";
import { BackHandler } from "react-native";
import { useFocusEffect } from "expo-router";

/**
 * Handles Android's back button while the current route is on screen. Return
 * false from the handler to let the system leave the route or the app.
 */
export function useAndroidBack(onBack: () => boolean) {
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        onBack,
      );
      return () => subscription.remove();
    }, [onBack]),
  );
}
