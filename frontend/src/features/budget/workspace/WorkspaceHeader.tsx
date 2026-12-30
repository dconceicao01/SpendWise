import { useState } from "react";
import { Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { ModeHeader } from "@/features/modes/ModeHeader";
import { BudgetPicker, BudgetPickerPanel } from "./BudgetPicker";
import { styles } from "./styles";
import type { WorkspaceView } from "./types";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

export function WorkspaceHeader({
  workspace,
  onOpenTrips,
  onSignOut,
  userEmail,
}: {
  workspace: BudgetWorkspaceState;
  onOpenTrips: (selectedBudgetId: string) => void;
  onSignOut: () => void;
  userEmail?: string;
}) {
  const { t } = useTranslation();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const { workspaceView } = workspace.navigation;
  const { selectedBudget, selectedBudgetId } = workspace.data;
  const { editingBudgetId, isCreatingBudget } = workspace.budgetForm;
  const isBudgetForm = isCreatingBudget || Boolean(editingBudgetId);
  const canPick = Boolean(selectedBudget) && !isBudgetForm;

  return (
    <>
      <ModeHeader
        mode="budget"
        title={
          canPick ? (
            <BudgetPicker
              isOpen={isPickerOpen}
              onToggle={() => setIsPickerOpen((current) => !current)}
              workspace={workspace}
            />
          ) : (
            t(isBudgetForm ? "budget.title" : "modes.budget")
          )
        }
        isForm={isBudgetForm || workspaceView === "add"}
        showProfile={!isBudgetForm}
        onChangeMode={() => onOpenTrips(selectedBudgetId)}
        onOpenProfile={() => workspace.actions.openDestination("profile")}
        onSignOut={onSignOut}
        userEmail={userEmail}
      />
      {canPick && isPickerOpen ? (
        <BudgetPickerPanel
          onClose={() => setIsPickerOpen(false)}
          workspace={workspace}
        />
      ) : null}
    </>
  );
}

const titles = {
  movement: "mobileNav.movements",
  add: "mobileNav.add",
  statistics: "dashboard.statisticsTitle",
  more: "mobileNav.more",
  bank: "bank.toConfirm",
  settlement: "settlement.title",
  debts: "debts.title",
  members: "more.members",
  savings: "savings.title",
  recurring: "more.recurring",
  invoices: "movement.invoiceListTitle",
  adjustments: "more.adjustments",
  budgets: "budget.title",
} as const satisfies Record<Exclude<WorkspaceView, "dashboard">, string>;

const mainViews: WorkspaceView[] = ["movement", "add", "statistics", "more"];

/** The name of the screen, with the way back for those opened from "More". */
export function ViewTitle({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const {
    debtPersonId,
    setDebtPersonId,
    workspaceView: view,
  } = workspace.navigation;
  const { selectedSavingsGoal, setSelectedSavingsGoalId } = workspace.savings;
  if (view === "dashboard") return null;

  const isPerson = view === "debts" && Boolean(debtPersonId);
  const isGoal = view === "savings" && Boolean(selectedSavingsGoal);
  const back = isPerson
    ? { title: t("debts.title"), onPress: () => setDebtPersonId("") }
    : isGoal
      ? {
          title: t("savings.title"),
          onPress: () => setSelectedSavingsGoalId(""),
        }
      : mainViews.includes(view)
        ? null
        : view === "bank"
          ? {
              title: t("mobileNav.home"),
              onPress: () => workspace.actions.openDestination("dashboard"),
            }
          : {
              title: t("mobileNav.more"),
              onPress: () => workspace.actions.openDestination("more"),
            };
  return (
    <>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("more.backTo", { title: back.title })}
          hitSlop={8}
          onPress={back.onPress}
          style={styles.backLink}
        >
          <Text style={styles.link}>‹ {back.title}</Text>
        </Pressable>
      ) : null}
      {/* People and goals show their own name. */}
      {!isPerson && !isGoal ? (
        <Text accessibilityRole="header" style={styles.viewTitle}>
          {t(titles[view])}
        </Text>
      ) : null}
    </>
  );
}
