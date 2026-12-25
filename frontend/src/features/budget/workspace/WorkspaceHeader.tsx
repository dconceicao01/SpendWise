import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Svg, { Circle, Path } from "react-native-svg";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { AppModeSwitch } from "@/features/modes/AppModeSwitch";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { useWorkspaceLayout } from "./useWorkspaceLayout";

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
  const { isCompact, hasBottomMenu } = useWorkspaceLayout();
  const { setShowVirtualNotice, showVirtualNotice, workspaceView } =
    workspace.navigation;
  const { budgets } = workspace.data;
  const { editingBudgetId, isCreatingBudget, startCreatingBudget } =
    workspace.budgetForm;

  return (
    <>
      {/* Hidden in forms, where changing mode would lose what was typed. */}
      {!isCreatingBudget &&
      !editingBudgetId &&
      workspaceView !== "newExpense" ? (
        <AppModeSwitch
          current="budget"
          onChange={() => onOpenTrips(workspace.data.selectedBudgetId)}
        />
      ) : null}
      <View style={[styles.header, isCompact && styles.headerCompact]}>
        <View>
          {!hasBottomMenu ? (
            <Text style={styles.eyebrow}>SPENDWISE</Text>
          ) : null}
          <Text
            accessibilityRole="header"
            style={[styles.brand, isCompact && styles.brandCompact]}
          >
            {workspaceView === "dashboard"
              ? t("mobileNav.home")
              : workspaceView === "newExpense"
                ? t("movement.saveExpense")
                : workspaceView === "movement"
                  ? t("mobileNav.movements")
                  : workspaceView === "statistics"
                    ? t("dashboard.statisticsTitle")
                    : workspaceView === "invoices"
                      ? t("movement.invoiceListTitle")
                      : workspaceView === "savings"
                        ? t("savings.title")
                        : t("budget.title")}
          </Text>
        </View>
        <View
          style={[
            styles.headerActions,
            isCompact && styles.headerActionsCompact,
          ]}
        >
          <LanguageSwitcher />
          {!hasBottomMenu && budgets.length > 0 && !editingBudgetId ? (
            <Pressable
              accessibilityRole="button"
              onPress={startCreatingBudget}
              style={styles.headerCreateButton}
            >
              <Text style={styles.link}>{t("budget.new")}</Text>
            </Pressable>
          ) : null}
          {hasBottomMenu && !isCreatingBudget && !editingBudgetId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("mobileNav.profile")}
              onPress={() => workspace.actions.openDestination("profile")}
              style={styles.headerProfileButton}
            >
              <Svg width={22} height={22} viewBox="0 0 24 24">
                <Circle cx={12} cy={8} r={4} fill="#285c3c" />
                <Path d="M4 20c0-4 3.6-6 8-6s8 2 8 6z" fill="#285c3c" />
              </Svg>
            </Pressable>
          ) : null}
          {!hasBottomMenu ? (
            <>
              <Pressable
                onPress={onSignOut}
                accessibilityRole="button"
                accessibilityLabel={t("common.signOut")}
              >
                <Text style={styles.link}>{t("common.signOut")}</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
      {userEmail && !hasBottomMenu ? (
        <Text style={styles.muted}>{userEmail}</Text>
      ) : null}
      {workspaceView !== "newExpense" ? (
        <View
          style={[styles.disclaimer, hasBottomMenu && styles.disclaimerCompact]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showVirtualNotice }}
            onPress={() => setShowVirtualNotice((current) => !current)}
            style={styles.disclaimerToggle}
          >
            <Text style={styles.disclaimerTitle}>
              {t("budget.virtualTitle")}
            </Text>
            <Text style={styles.link}>
              {showVirtualNotice
                ? t("schedule.collapse")
                : t("schedule.expand")}
            </Text>
          </Pressable>
          {showVirtualNotice ? (
            <Text style={styles.disclaimerText}>
              {t("budget.virtualNotice")}
            </Text>
          ) : null}
        </View>
      ) : null}
    </>
  );
}
