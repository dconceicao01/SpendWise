import { useEffect } from "react";
import { Redirect } from "expo-router";
import { setAppMode } from "@/features/modes/app-mode";

/** The address of the trips opens the app in the trips mode. */
export default function TripsScreen() {
  useEffect(() => setAppMode("trips"), []);
  return <Redirect href="/" />;
}
