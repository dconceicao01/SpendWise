import { useEffect } from "react";
import { Redirect, useLocalSearchParams } from "expo-router";
import { setAppMode } from "@/features/modes/app-mode";
import { startAt } from "@/lib/app-place";

/** The addresses of the debts open the app in that screen. */
export function OpenDebts() {
  const { personId = "" } = useLocalSearchParams<{ personId?: string }>();
  useEffect(() => {
    startAt({ mode: "budget", place: { view: "debts", personId } });
    setAppMode("budget");
  }, [personId]);
  return <Redirect href="/" />;
}
