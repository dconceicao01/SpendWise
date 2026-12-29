import { useEffect, useState, useSyncExternalStore } from "react";
import { BudgetWorkspace } from "@/features/budget/BudgetWorkspace";
import {
  isAddRequested,
  subscribeAddRequest,
} from "@/features/widget/add-request";
import { TripsWorkspace } from "@/features/trips/TripsWorkspace";
import { startAt, storePlace } from "@/lib/app-place";
import { setAppMode, useAppMode } from "./app-mode";

/** What a signed-in person sees: their budgets or their trips. */
export function AppModes({
  accessToken,
  onSignOut,
  userEmail,
}: {
  accessToken: string;
  onSignOut: () => void;
  userEmail?: string;
}) {
  const mode = useAppMode();
  // Coming back from the trips opens the same budget again.
  const [budgetId, setBudgetId] = useState("");
  const addRequested = useSyncExternalStore(
    subscribeAddRequest,
    isAddRequested,
    () => false,
  );
  // The widget is about the budget, so its "+" leaves the trips.
  useEffect(() => {
    if (addRequested) setAppMode("budget");
  }, [addRequested]);

  function signOut() {
    // The next person to sign in starts from the first screen.
    storePlace(null);
    startAt(null);
    onSignOut();
  }

  if (mode === "trips")
    return (
      <TripsWorkspace
        accessToken={accessToken}
        onOpenBudgets={() => setAppMode("budget")}
        onSignOut={signOut}
        userEmail={userEmail}
      />
    );
  return (
    <BudgetWorkspace
      accessToken={accessToken}
      initialBudgetId={budgetId}
      onOpenTrips={(selectedBudgetId) => {
        setBudgetId(selectedBudgetId);
        setAppMode("trips");
      }}
      onSignOut={signOut}
      userEmail={userEmail}
    />
  );
}
