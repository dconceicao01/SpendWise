import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DateInput } from "@/components/DateInput";
import { formatPeriod } from "@/features/budget/format-date";
import { ActionButton, FieldError } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { today } from "./workspace-rules";

export function PeriodSection({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t, i18n } = useTranslation();
  const { workspaceView } = workspace.navigation;
  const {
    isLoadingWorkspace,
    loadWorkspace,
    orderedPeriods,
    periods,
    selectedPeriod,
    selectedPeriodId,
    selectedPeriodIndex,
    workspaceLoadFailed,
  } = workspace.data;
  const { selectPeriod } = workspace.movements;

  const now = today();
  const isCurrentPeriod =
    selectedPeriod !== undefined &&
    selectedPeriod.starts_on <= now &&
    now <= selectedPeriod.ends_on;

  return (
    <>
      {isLoadingWorkspace ? (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={t("common.loading")}
          style={styles.card}
        >
          <ActivityIndicator color="#285c3c" />
          <Text style={styles.muted}>{t("common.loading")}</Text>
        </View>
      ) : workspaceLoadFailed ? (
        <View style={styles.card}>
          <Text accessibilityRole="alert" style={styles.error}>
            {t("budget.loadError")}
          </Text>
          <ActionButton
            label={t("common.retry")}
            onPress={() => void loadWorkspace().catch(() => undefined)}
          />
        </View>
      ) : workspaceView === "invoices" ||
        workspaceView === "recurring" ? null : !periods.length ? (
        <FirstPeriodForm workspace={workspace} />
      ) : workspaceView === "add" ? (
        isCurrentPeriod ? null : (
          <Text style={styles.muted}>
            {t("budget.period")}:{" "}
            {selectedPeriod ? formatPeriod(selectedPeriod, i18n.language) : ""}
          </Text>
        )
      ) : workspaceView === "dashboard" ? null : (
        <View style={styles.periodNavigation}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.previous")}
            disabled={selectedPeriodIndex <= 0}
            onPress={() =>
              selectPeriod(
                orderedPeriods[selectedPeriodIndex - 1]?.id ?? selectedPeriodId,
              )
            }
            style={styles.periodNavigationButton}
          >
            <Text style={styles.periodNavigationArrow}>‹</Text>
          </Pressable>
          <Text style={styles.periodNavigationLabel}>
            {selectedPeriod ? formatPeriod(selectedPeriod, i18n.language) : ""}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.next")}
            disabled={
              selectedPeriodIndex < 0 ||
              selectedPeriodIndex >= orderedPeriods.length - 1
            }
            onPress={() =>
              selectPeriod(
                orderedPeriods[selectedPeriodIndex + 1]?.id ?? selectedPeriodId,
              )
            }
            style={styles.periodNavigationButton}
          >
            <Text style={styles.periodNavigationArrow}>›</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

function FirstPeriodForm({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors, isSaving } = workspace.feedback;
  const {
    addPeriod,
    additionalPeriodEnd,
    additionalPeriodStart,
    setAdditionalPeriodEnd,
    setAdditionalPeriodStart,
  } = workspace.budgetForm;

  return (
    <View style={styles.card}>
      <Text style={styles.muted}>{t("budget.noPeriods")}</Text>
      <DateInput
        accessibilityLabel={t("budget.startsOn")}
        onChangeText={(value) => {
          setAdditionalPeriodStart(value);
          clearFieldError("additionalPeriodStart");
          clearFieldError("additionalPeriodEnd");
        }}
        style={[
          styles.input,
          fieldErrors.additionalPeriodStart && styles.inputInvalid,
        ]}
        value={additionalPeriodStart}
      />
      <FieldError message={fieldErrors.additionalPeriodStart} />
      <DateInput
        accessibilityLabel={t("budget.endsOn")}
        onChangeText={(value) => {
          setAdditionalPeriodEnd(value);
          clearFieldError("additionalPeriodEnd");
        }}
        style={[
          styles.input,
          fieldErrors.additionalPeriodEnd && styles.inputInvalid,
        ]}
        value={additionalPeriodEnd}
      />
      <FieldError message={fieldErrors.additionalPeriodEnd} />
      <ActionButton
        disabled={isSaving}
        label={isSaving ? t("common.saving") : t("budget.addPeriod")}
        onPress={addPeriod}
      />
    </View>
  );
}
