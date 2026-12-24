import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SavingsGoalForm } from "./SavingsGoalForm";
import { ActionButton, FieldError, SecondaryActionButton } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { initialListLimit } from "./workspace-rules";

export function SavingsGoalsView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { formatAmount, percentageFormat } = workspace.format;
  const {
    clearFieldError,
    fieldErrors,
    isError,
    isLoadingMore,
    isSaving,
    notice,
  } = workspace.feedback;
  const { archivedSavingsGoals, savingsGoals } = workspace.data;
  const {
    availableToReserve,
    hasMoreSavingsReservations,
    loadMoreSavingsReservations,
    selectedPeriodReservations,
  } = workspace.movements;
  const {
    cancelSavingsGoalEdit,
    changeSavingsGoalArchive,
    editingSavingsGoalId,
    savingsProgressByGoal,
    savingsReservationAmount,
    savingsReservationGoalId,
    setSavingsReservationAmount,
    setSavingsReservationGoalId,
    setSelectedSavingsGoalId,
    setShowArchivedSavingsGoals,
    setShowSavingsGoalForm,
    setVisibleSavingsGoalCount,
    showArchivedSavingsGoals,
    showSavingsGoalForm,
    submitSavingsReservation,
    visibleSavingsGoalCount,
  } = workspace.savings;

  return (
    <View style={styles.card}>
      <Text style={styles.muted}>{t("savings.description")}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showSavingsGoalForm }}
        onPress={() =>
          showSavingsGoalForm
            ? cancelSavingsGoalEdit()
            : setShowSavingsGoalForm(true)
        }
        style={styles.disclaimerToggle}
      >
        <Text style={styles.sectionTitle}>
          {t(editingSavingsGoalId ? "savings.editGoal" : "savings.createGoal")}
        </Text>
        <Text style={styles.link}>
          {showSavingsGoalForm ? t("schedule.collapse") : t("schedule.expand")}
        </Text>
      </Pressable>
      {showSavingsGoalForm ? <SavingsGoalForm workspace={workspace} /> : null}
      {notice ? (
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole={isError ? "alert" : undefined}
          style={isError ? styles.error : styles.muted}
        >
          {notice}
        </Text>
      ) : null}
      <Text style={styles.sectionTitle}>{t("savings.reserveTitle")}</Text>
      <Text style={styles.muted}>
        {t("savings.availableToReserve", {
          amount: formatAmount.format(availableToReserve),
        })}
      </Text>
      {savingsGoals.slice(0, visibleSavingsGoalCount).map((goal) => {
        const saved = savingsProgressByGoal[goal.id] ?? 0;
        return (
          <View key={goal.id} style={styles.entry}>
            <View style={styles.entryText}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setSelectedSavingsGoalId(goal.id)}
              >
                <Text style={styles.entryTitle}>{goal.name} ›</Text>
              </Pressable>
              <Text style={styles.muted}>
                {goal.target_amount === null
                  ? t("savings.goalProgressOpen", {
                      saved: formatAmount.format(saved),
                    })
                  : t("savings.goalProgress", {
                      saved: formatAmount.format(saved),
                      target: formatAmount.format(goal.target_amount),
                    })}
              </Text>
              {goal.automatic_percentage !== null ? (
                <Text style={styles.muted}>
                  {t("savings.automaticPercentage", {
                    percent: percentageFormat.format(goal.automatic_percentage),
                  })}
                </Text>
              ) : null}
              {savingsReservationGoalId === goal.id ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSavingsReservationGoalId("")}
                    style={styles.inlineAction}
                  >
                    <Text style={styles.link}>{t("common.cancel")}</Text>
                  </Pressable>
                  <TextInput
                    accessibilityLabel={t("savings.reservationAmount")}
                    value={savingsReservationAmount}
                    onChangeText={(value) => {
                      setSavingsReservationAmount(value);
                      clearFieldError("savingsReservationAmount");
                    }}
                    keyboardType="decimal-pad"
                    placeholder={t("savings.reservationAmount")}
                    style={[
                      styles.input,
                      fieldErrors.savingsReservationAmount &&
                        styles.inputInvalid,
                    ]}
                  />
                  <FieldError message={fieldErrors.savingsReservationAmount} />
                  <ActionButton
                    disabled={isSaving}
                    label={t("savings.reserveAction")}
                    onPress={() => void submitSavingsReservation()}
                  />
                </>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSavingsReservationGoalId(goal.id);
                    setSavingsReservationAmount("");
                  }}
                  style={styles.inlineAction}
                >
                  <Text style={styles.link}>{t("savings.reserveAction")}</Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
      {savingsGoals.length > visibleSavingsGoalCount ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            setVisibleSavingsGoalCount((current) => current + initialListLimit)
          }
          style={styles.loadMoreButton}
        >
          <Text style={styles.link}>{t("common.loadMore")}</Text>
        </Pressable>
      ) : null}
      {!savingsGoals.length ? (
        <Text style={styles.muted}>{t("savings.noGoals")}</Text>
      ) : null}
      {archivedSavingsGoals.length ? (
        <View>
          <SecondaryActionButton
            label={t(
              showArchivedSavingsGoals
                ? "savings.hideArchived"
                : "savings.showArchived",
            )}
            onPress={() => setShowArchivedSavingsGoals((value) => !value)}
          />
          {showArchivedSavingsGoals
            ? archivedSavingsGoals.map((goal) => (
                <View key={goal.id} style={styles.entry}>
                  <Text style={styles.entryTitle}>{goal.name}</Text>
                  <SecondaryActionButton
                    label={t("savings.restoreGoal")}
                    onPress={() =>
                      void changeSavingsGoalArchive(goal.id, false)
                    }
                  />
                </View>
              ))
            : null}
        </View>
      ) : null}
      <Text style={styles.sectionTitle}>{t("savings.reservationsTitle")}</Text>
      {selectedPeriodReservations.map((reservation) => (
        <View key={reservation.id} style={styles.entry}>
          <Text style={styles.entryTitle}>
            {savingsGoals.find((goal) => goal.id === reservation.goal_id)
              ?.name ?? t("savings.title")}
          </Text>
          <Text style={styles.entryAmount}>
            {formatAmount.format(reservation.amount)}
          </Text>
          <Text style={styles.muted}>
            {reservation.reservation_type === "AUTOMATIC"
              ? t("savings.automaticReservation")
              : t("savings.manualReservation")}
          </Text>
        </View>
      ))}
      {hasMoreSavingsReservations ? (
        <Pressable
          accessibilityRole="button"
          disabled={isLoadingMore}
          onPress={() => void loadMoreSavingsReservations()}
          style={styles.loadMoreButton}
        >
          <Text style={styles.link}>
            {isLoadingMore ? t("common.loading") : t("common.loadMore")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
