import { useState } from "react";
import { BudgetWorkspace } from "@/features/budget/BudgetWorkspace";
import { TripsWorkspace } from "@/features/trips/TripsWorkspace";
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

  if (mode === "trips")
    return (
      <TripsWorkspace
        accessToken={accessToken}
        onOpenBudgets={() => setAppMode("budget")}
        onSignOut={onSignOut}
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
      onSignOut={onSignOut}
      userEmail={userEmail}
    />
  );
}
