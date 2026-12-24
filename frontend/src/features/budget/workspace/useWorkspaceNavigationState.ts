import { useState } from "react";
import type { MovementTab, WorkspaceView } from "./types";

export function useWorkspaceNavigationState() {
  const [workspaceView, setWorkspaceView] =
    useState<WorkspaceView>("dashboard");
  const [tab, setTab] = useState<MovementTab>("income");
  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [showVirtualNotice, setShowVirtualNotice] = useState(false);
  const [showIncomeSchedules, setShowIncomeSchedules] = useState(false);
  const [showExpenseSchedules, setShowExpenseSchedules] = useState(false);
  const [showPeriodBreakdown, setShowPeriodBreakdown] = useState(false);
  const [showAnnualBreakdown, setShowAnnualBreakdown] = useState(false);
  const [showAllDashboardCategories, setShowAllDashboardCategories] =
    useState(false);
  return {
    workspaceView,
    setWorkspaceView,
    tab,
    setTab,
    showAccountSettings,
    setShowAccountSettings,
    showVirtualNotice,
    setShowVirtualNotice,
    showIncomeSchedules,
    setShowIncomeSchedules,
    showExpenseSchedules,
    setShowExpenseSchedules,
    showPeriodBreakdown,
    setShowPeriodBreakdown,
    showAnnualBreakdown,
    setShowAnnualBreakdown,
    showAllDashboardCategories,
    setShowAllDashboardCategories,
  };
}

export type WorkspaceNavigationState = ReturnType<
  typeof useWorkspaceNavigationState
>;
