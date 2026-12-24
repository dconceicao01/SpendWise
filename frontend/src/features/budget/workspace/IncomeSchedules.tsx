import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { today } from "./workspace-rules";

export function IncomeSchedules({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { isLoadingMore, isSaving } = workspace.feedback;
  const { setShowIncomeSchedules, showIncomeSchedules } = workspace.navigation;
  const { hasMoreSchedules, incomeSchedules, loadMoreSchedules } =
    workspace.data;
  const { setIncomeScheduleStatus } = workspace.movementForm;

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{
          expanded: showIncomeSchedules,
        }}
        onPress={() => setShowIncomeSchedules((current) => !current)}
        style={styles.scheduleHeader}
      >
        <Text style={styles.sectionTitle}>{t("schedule.title")}</Text>
        <Text style={styles.link}>
          {t(showIncomeSchedules ? "schedule.collapse" : "schedule.expand")}
        </Text>
      </Pressable>
      {showIncomeSchedules ? (
        <>
          <Text style={styles.muted}>{t("schedule.description")}</Text>
          {incomeSchedules.length ? (
            <View style={styles.scheduleList}>
              {incomeSchedules.map((schedule) => {
                const pending =
                  schedule.status === "ACTIVE" &&
                  schedule.next_occurrence_on <= today();
                return (
                  <View key={schedule.id} style={styles.scheduleItem}>
                    <View style={styles.entryText}>
                      <Text style={styles.entryTitle}>
                        {formatAmount.format(schedule.amount)} ·{" "}
                        {t(`schedule.frequencies.${schedule.frequency}`)}
                      </Text>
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
                          {t("schedule.pendingNoPeriod")}
                        </Text>
                      ) : null}
                    </View>
                    {schedule.status === "ACTIVE" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isSaving}
                        onPress={() =>
                          void setIncomeScheduleStatus(schedule, "PAUSED")
                        }
                      >
                        <Text style={styles.link}>{t("schedule.pause")}</Text>
                      </Pressable>
                    ) : schedule.status === "PAUSED" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isSaving}
                        onPress={() =>
                          void setIncomeScheduleStatus(schedule, "ACTIVE")
                        }
                      >
                        <Text style={styles.link}>{t("schedule.resume")}</Text>
                      </Pressable>
                    ) : null}
                    {schedule.status === "ACTIVE" ||
                    schedule.status === "PAUSED" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isSaving}
                        onPress={() =>
                          void setIncomeScheduleStatus(schedule, "CANCELLED")
                        }
                      >
                        <Text style={styles.link}>{t("schedule.cancel")}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}
          {hasMoreSchedules ? (
            <Pressable
              accessibilityRole="button"
              disabled={isLoadingMore}
              onPress={() => void loadMoreSchedules()}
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
