import { useEffect, useRef } from "react";
import type { MovementTab, WorkspaceView } from "./types";
import type { BudgetForm } from "./useBudgetForm";
import type { Feedback } from "./useFeedback";
import type { Savings } from "./useSavings";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";

type Place = {
  view: WorkspaceView | "profile";
  tab: MovementTab;
  goalId: string;
};

function isSamePlace(left: Place, right: Place) {
  return (
    left.view === right.view &&
    (left.view !== "movement" || left.tab === right.tab) &&
    (left.view !== "savings" || left.goalId === right.goalId)
  );
}

/** Remembers the screens that were visited, so that it is possible to go back. */
export function useWorkspaceHistory({
  budgetForm,
  feedback,
  navigation,
  savings,
}: {
  budgetForm: BudgetForm;
  feedback: Feedback;
  navigation: WorkspaceNavigationState;
  savings: Savings;
}) {
  const {
    setShowAccountSettings,
    setTab,
    setWorkspaceView,
    showAccountSettings,
    tab,
    workspaceView,
  } = navigation;
  const view = showAccountSettings ? "profile" : workspaceView;
  const goalId = savings.selectedSavingsGoal?.id ?? "";
  const visited = useRef<Place[]>([]);
  const current = useRef<Place>({ view, tab, goalId });
  const isGoingBack = useRef(false);

  useEffect(() => {
    const next: Place = { view, tab, goalId };
    if (view === "dashboard") {
      // Home is where going back ends, so older screens are forgotten.
      visited.current = [];
    } else if (!isGoingBack.current && !isSamePlace(current.current, next)) {
      visited.current.push(current.current);
    }
    isGoingBack.current = false;
    current.current = next;
  }, [goalId, tab, view]);

  /** Returns false when there is no earlier screen to go back to. */
  function goBack(): boolean {
    if (budgetForm.isCreatingBudget || budgetForm.editingBudgetId) {
      budgetForm.closeBudgetForm();
      return true;
    }
    if (view === "savings" && savings.showSavingsGoalForm) {
      savings.cancelSavingsGoalEdit();
      return true;
    }
    const previous = visited.current.pop();
    if (!previous) return false;
    isGoingBack.current = true;
    feedback.setMovementNotice(null);
    feedback.setFieldErrors({});
    setShowAccountSettings(previous.view === "profile");
    if (previous.view !== "profile") setWorkspaceView(previous.view);
    setTab(previous.tab);
    savings.setSelectedSavingsGoalId(previous.goalId);
    return true;
  }

  return { goBack };
}
