import { useEffect, useRef } from "react";
import { setAppMode } from "@/features/modes/app-mode";
import { startAt } from "@/lib/app-place";
import { useBrowserHistory } from "@/lib/use-browser-history";
import type { BudgetForm } from "./useBudgetForm";
import type { Feedback } from "./useFeedback";
import type { Savings } from "./useSavings";
import type {
  Place,
  WorkspaceNavigationState,
} from "./useWorkspaceNavigationState";

function isSamePlace(left: Place, right: Place) {
  return (
    left.view === right.view &&
    (left.view !== "savings" || left.goalId === right.goalId) &&
    (left.view !== "debts" || left.personId === right.personId)
  );
}

/** Remembers the screens that were visited, so that it is possible to go back. */
export function useWorkspaceHistory({
  budgetForm,
  budgetId,
  feedback,
  navigation,
  savings,
}: {
  budgetForm: BudgetForm;
  budgetId: string;
  feedback: Feedback;
  navigation: WorkspaceNavigationState;
  savings: Savings;
}) {
  const {
    closeOpenForm,
    debtPersonId,
    setDebtPersonId,
    setShowAccountSettings,
    setWorkspaceView,
    showAccountSettings,
    workspaceView,
  } = navigation;
  const view = showAccountSettings ? "profile" : workspaceView;
  const goalId = view === "savings" ? savings.selectedSavingsGoalId : "";
  const personId = view === "debts" ? debtPersonId : "";
  const isForm =
    budgetForm.isCreatingBudget || Boolean(budgetForm.editingBudgetId);
  const visited = useRef<Place[]>([]);
  const current = useRef<Place>({ view, goalId, personId, isForm: false });
  const isGoingBack = useRef(false);

  useEffect(() => {
    const next: Place = { view, goalId, personId, isForm: false };
    if (view === "dashboard") {
      // Home is where going back ends, so older screens are forgotten.
      visited.current = [];
    } else if (!isGoingBack.current && !isSamePlace(current.current, next)) {
      visited.current.push(current.current);
    }
    isGoingBack.current = false;
    current.current = next;
  }, [goalId, personId, view]);

  function show(place: Place) {
    feedback.setMovementNotice(null);
    feedback.setFieldErrors({});
    setShowAccountSettings(place.view === "profile");
    if (place.view !== "profile") setWorkspaceView(place.view);
    savings.setSelectedSavingsGoalId(place.goalId);
    setDebtPersonId(place.personId);
  }

  useBrowserHistory(
    {
      mode: "budget",
      place: { view, goalId, personId, isForm },
      extra: { budgetId },
    },
    (saved) => {
      if (saved.mode !== "budget") {
        startAt(saved);
        setAppMode("trips");
        return;
      }
      if (isForm) budgetForm.closeBudgetForm();
      show(saved.place as Place);
    },
  );

  /** Returns false when there is no earlier screen to go back to. */
  function goBack(): boolean {
    if (isForm) {
      budgetForm.closeBudgetForm();
      return true;
    }
    if (view === "savings" && savings.showSavingsGoalForm) {
      savings.cancelSavingsGoalEdit();
      return true;
    }
    if (closeOpenForm.current?.()) return true;
    const previous = visited.current.pop();
    if (!previous) return false;
    isGoingBack.current = true;
    show(previous);
    return true;
  }

  return { goBack };
}
