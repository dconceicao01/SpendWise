import type { Dispatch, SetStateAction } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { IncomeSchedule } from "@/lib/spendwise-api";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { today } from "./workspace-rules";

export function IncomeSchedules({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { setShowIncomeSchedules, showIncomeSchedules } = workspace.navigation;
  const { hasMoreSchedules, incomeSchedules, loadMoreSchedules } =
    workspace.data;

  return (
    <ScheduleList
      workspace={workspace}
      title={t("schedule.title")}
      description={t("schedule.description")}
      schedules={incomeSchedules}
      expanded={showIncomeSchedules}
      setExpanded={setShowIncomeSchedules}
      hasMore={hasMoreSchedules}
      loadMore={loadMoreSchedules}
      setStatus={workspace.movementForm.setIncomeScheduleStatus}
    />
  );
}

export function ExpenseSchedules({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { setShowExpenseSchedules, showExpenseSchedules } =
    workspace.navigation;
  const {
    categories,
    expenseLabelsByCategory,
    expenseSchedules,
    hasMoreExpenseSchedules,
    loadMoreExpenseSchedules,
  } = workspace.data;
  if (!expenseSchedules?.length) return null;

  return (
    <ScheduleList
      workspace={workspace}
      title={t("schedule.expense.title")}
      description={t("schedule.expense.description")}
      schedules={expenseSchedules}
      expanded={showExpenseSchedules}
      setExpanded={setShowExpenseSchedules}
      hasMore={hasMoreExpenseSchedules}
      loadMore={loadMoreExpenseSchedules}
      setStatus={workspace.movementForm.setExpenseScheduleStatus}
      describe={(schedule) => {
        const category = categories.find(
          (item) => item.id === schedule.category_id,
        );
        const label = expenseLabelsByCategory[schedule.category_id]?.find(
          (item) => item.id === schedule.label_id,
        );
        return {
          classification: [category?.name, label?.name]
            .filter(Boolean)
            .join(" · "),
          pendingReason: category?.archived_at
            ? t("schedule.expense.pendingArchivedCategory")
            : undefined,
        };
      }}
    />
  );
}

function ScheduleList<T extends IncomeSchedule>({
  workspace,
  title,
  description,
  schedules,
  expanded,
  setExpanded,
  hasMore,
  loadMore,
  setStatus,
  describe,
}: {
  workspace: BudgetWorkspaceState;
  title: string;
  description: string;
  schedules: T[];
  expanded: boolean;
  setExpanded: Dispatch<SetStateAction<boolean>>;
  hasMore: boolean;
  loadMore: () => Promise<void>;
  setStatus: (
    schedule: T,
    status: "ACTIVE" | "PAUSED" | "CANCELLED",
  ) => Promise<void>;
  describe?: (schedule: T) => {
    classification: string;
    pendingReason?: string;
  };
}) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { isLoadingMore, isSaving } = workspace.feedback;

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((current) => !current)}
        style={styles.scheduleHeader}
      >
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.link}>
          {t(expanded ? "schedule.collapse" : "schedule.expand")}
        </Text>
      </Pressable>
      {expanded ? (
        <>
          <Text style={styles.muted}>{description}</Text>
          {schedules.length ? (
            <View style={styles.scheduleList}>
              {schedules.map((schedule) => {
                const pending =
                  schedule.status === "ACTIVE" &&
                  schedule.next_occurrence_on <= today();
                const details = describe?.(schedule);
                return (
                  <View key={schedule.id} style={styles.scheduleItem}>
                    <View style={styles.entryText}>
                      <Text style={styles.entryTitle}>
                        {formatAmount.format(schedule.amount)} ·{" "}
                        {t(`schedule.frequencies.${schedule.frequency}`)}
                      </Text>
                      {details ? (
                        <Text style={styles.muted}>
                          {details.classification}
                        </Text>
                      ) : null}
                      <Text style={styles.muted}>
                        {t(`schedule.statuses.${schedule.status}`)} ·{" "}
                        {t("schedule.nextDate")}: {schedule.next_occurrence_on}
                      </Text>
                      {schedule.description ? (
                        <Text style={styles.muted}>{schedule.description}</Text>
                      ) : null}
                      {schedule.frequency === "MONTHLY" ? (
                        <Text style={styles.muted}>
                          {t("schedule.shortMonths")}:{" "}
                          {t(
                            `schedule.shortMonthBehaviors.${schedule.monthly_short_month_behavior}`,
                          )}
                        </Text>
                      ) : null}
                      {pending ? (
                        <Text style={styles.error}>
                          {details?.pendingReason ??
                            t("schedule.pendingNoPeriod")}
                        </Text>
                      ) : null}
                    </View>
                    {schedule.status === "ACTIVE" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isSaving}
                        onPress={() => void setStatus(schedule, "PAUSED")}
                      >
                        <Text style={styles.link}>{t("schedule.pause")}</Text>
                      </Pressable>
                    ) : null}
                    {schedule.status === "PAUSED" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isSaving}
                        onPress={() => void setStatus(schedule, "ACTIVE")}
                      >
                        <Text style={styles.link}>{t("schedule.resume")}</Text>
                      </Pressable>
                    ) : null}
                    {schedule.status === "ACTIVE" ||
                    schedule.status === "PAUSED" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isSaving}
                        onPress={() => void setStatus(schedule, "CANCELLED")}
                      >
                        <Text style={styles.link}>{t("schedule.cancel")}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}
          {hasMore ? (
            <Pressable
              accessibilityRole="button"
              disabled={isLoadingMore}
              onPress={() => void loadMore()}
              style={styles.loadMoreButton}
            >
              <Text style={styles.link}>
                {isLoadingMore ? t("common.loading") : t("common.loadMore")}
              </Text>
            </Pressable>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
