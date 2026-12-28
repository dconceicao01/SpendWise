import { useCallback, useRef, useState } from "react";
import type { MovementFilter } from "@/features/budget/movement-list";
import type { Destination, MovementTab, WorkspaceView } from "./types";

/** What identifies a screen, to be able to go back to it. */
export type Place = {
  view: Destination;
  goalId: string;
  personId: string;
  isForm: boolean;
};

export function useWorkspaceNavigationState(initial?: Partial<Place>) {
  const [workspaceView, setView] = useState<WorkspaceView>(
    initial?.view && initial.view !== "profile" ? initial.view : "dashboard",
  );
  const [tab, setTab] = useState<MovementTab>(
    initial?.view === "adjustments" ? "adjustment" : "expense",
  );
  const [movementFilter, setMovementFilter] = useState<MovementFilter>("all");
  const [debtPersonId, setDebtPersonId] = useState(initial?.personId ?? "");
  const [showAccountSettings, setShowAccountSettings] = useState(
    initial?.view === "profile",
  );
  const [showPeriodBreakdown, setShowPeriodBreakdown] = useState(false);
  const [showAnnualBreakdown, setShowAnnualBreakdown] = useState(false);
  const [showAllDashboardCategories, setShowAllDashboardCategories] =
    useState(false);
  /** Lets a screen close its open form before going back leaves it. */
  const closeOpenForm = useRef<(() => boolean) | null>(null);

  const registerCloseForm = useCallback((close: (() => boolean) | null) => {
    closeOpenForm.current = close;
  }, []);

  function setWorkspaceView(view: WorkspaceView) {
    if (view === "adjustments") setTab("adjustment");
    else if (view === "add" && workspaceView !== "add") setTab("expense");
    setView(view);
  }
  return {
    workspaceView,
    setWorkspaceView,
    tab,
    setTab,
    movementFilter,
    setMovementFilter,
    debtPersonId,
    setDebtPersonId,
    showAccountSettings,
    setShowAccountSettings,
    showPeriodBreakdown,
    setShowPeriodBreakdown,
    showAnnualBreakdown,
    setShowAnnualBreakdown,
    showAllDashboardCategories,
    setShowAllDashboardCategories,
    closeOpenForm,
    registerCloseForm,
  };
}

export type WorkspaceNavigationState = ReturnType<
  typeof useWorkspaceNavigationState
>;
