import { useEffect, useSyncExternalStore } from "react";
import type { BudgetWorkspaceState } from "@/features/budget/workspace/useBudgetWorkspace";
import {
  requestBankPlace,
  requestedBankPlace,
  subscribeBankPlace,
} from "./open-request";

/** Shows what a tapped notification is about. */
export function useBankRequest(workspace: BudgetWorkspaceState) {
  const requested = useSyncExternalStore(
    subscribeBankPlace,
    requestedBankPlace,
    () => null,
  );
  const { isLoading } = workspace.data;
  useEffect(() => {
    if (!requested || isLoading) return;
    requestBankPlace(null);
    workspace.budgetForm.closeBudgetForm();
    workspace.actions.openDestination(
      requested === "list" ? "bank" : "profile",
    );
  }, [isLoading, requested, workspace]);
}
