import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { BudgetInvitations } from "@/features/budget/BudgetInvitations";
import { BudgetMembers } from "@/features/budget/BudgetMembers";
import {
  ActionButton,
  ArchiveActionButton,
  CancelActionButton,
  SecondaryActionButton,
} from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { useWorkspaceLayout } from "./useWorkspaceLayout";
import { initialListLimit } from "./workspace-rules";

export function BudgetListView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { isCompact } = useWorkspaceLayout();
  const { accessToken } = workspace;
  const { percentageFormat } = workspace.format;
  const { isSaving } = workspace.feedback;
  const { setWorkspaceView } = workspace.navigation;
  const {
    archivedBudgets,
    budgetAllocationSummaries,
    budgets,
    selectedBudget,
    selectedBudgetId,
  } = workspace.data;
  const {
    archiveBudget,
    confirmArchiveBudgetId,
    setConfirmArchiveBudgetId,
    setVisibleBudgetCount,
    startCreatingBudget,
    startEditingBudget,
    visibleBudgetCount,
  } = workspace.budgetForm;
  const { selectBudget } = workspace.actions;

  return (
    <View style={styles.budgetHub}>
      <Text style={styles.sectionTitle}>{t("budget.title")}</Text>
      <Text style={styles.muted}>{t("budget.select")}</Text>
      {budgets.length ? (
        budgets.slice(0, visibleBudgetCount).map((budget) => (
          <View key={budget.id} style={styles.budgetHubEntry}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{
                selected: budget.id === selectedBudgetId,
              }}
              onPress={() => {
                selectBudget(budget.id);
                setWorkspaceView("dashboard");
              }}
              style={[
                styles.budgetHubItem,
                budget.id === selectedBudgetId && styles.budgetHubItemSelected,
              ]}
            >
              <View style={styles.entryText}>
                <Text style={styles.entryTitle}>{budget.name}</Text>
                <Text style={styles.muted}>
                  {budget.budget_type === "SHARED"
                    ? t("budget.shared")
                    : t("budget.personal")}{" "}
                  · {budget.currency_code}
                </Text>
                {budgetAllocationSummaries[budget.id]?.loading ? (
                  <Text style={styles.budgetAllocationHint}>
                    {t("common.loading")}
                  </Text>
                ) : budgetAllocationSummaries[budget.id]?.failed ? (
                  <Text style={styles.budgetAllocationHint}>
                    {t("budget.summaryLoadError")}
                  </Text>
                ) : budgetAllocationSummaries[budget.id]?.items.length ? (
                  <View style={styles.budgetAllocationTags}>
                    {budgetAllocationSummaries[budget.id].items.map((item) => (
                      <Text
                        key={item.categoryId}
                        style={styles.budgetAllocationTag}
                      >
                        {item.name} · {percentageFormat.format(item.percentage)}
                        %
                      </Text>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.budgetAllocationHint}>
                    {t("budget.noAllocation")}
                  </Text>
                )}
              </View>
              <Text style={styles.budgetHubArrow}>›</Text>
            </Pressable>
            {budget.current_user_role === "OWNER" ? (
              <View style={styles.budgetManageActions}>
                <SecondaryActionButton
                  label={t("budget.edit")}
                  onPress={() => void startEditingBudget(budget)}
                />
                <ArchiveActionButton
                  label={t("budget.archive")}
                  onPress={() => setConfirmArchiveBudgetId(budget.id)}
                />
              </View>
            ) : null}
            {confirmArchiveBudgetId === budget.id ? (
              <View style={styles.archiveConfirmation}>
                <Text style={styles.muted}>
                  {t("budget.archiveConfirm", { name: budget.name })}
                </Text>
                <View style={styles.budgetManageActions}>
                  <CancelActionButton
                    label={t("common.cancel")}
                    onPress={() => setConfirmArchiveBudgetId(null)}
                  />
                  <ArchiveActionButton
                    disabled={isSaving}
                    label={t("budget.confirmArchive")}
                    onPress={() => void archiveBudget()}
                  />
                </View>
              </View>
            ) : null}
          </View>
        ))
      ) : (
        <View style={[styles.emptyCard, isCompact && styles.emptyCardCompact]}>
          <Text style={styles.emptyTitle}>{t("budget.emptyTitle")}</Text>
          <Text style={styles.emptyDescription}>
            {t("budget.emptyDescription")}
          </Text>
          <ActionButton
            label={t("budget.createFirst")}
            onPress={startCreatingBudget}
          />
        </View>
      )}
      {budgets.length > visibleBudgetCount ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            setVisibleBudgetCount((current) => current + initialListLimit)
          }
          style={styles.loadMoreButton}
        >
          <Text style={styles.link}>{t("common.loadMore")}</Text>
        </Pressable>
      ) : null}
      {budgets.length ? (
        <ActionButton label={t("budget.new")} onPress={startCreatingBudget} />
      ) : null}
      {archivedBudgets.length ? (
        <ArchivedBudgets workspace={workspace} />
      ) : null}
      {selectedBudget?.budget_type === "SHARED" ? (
        <>
          <BudgetMembers
            key={selectedBudget.id}
            accessToken={accessToken}
            budgetId={selectedBudget.id}
            budgetName={selectedBudget.name}
            isOwner={selectedBudget.current_user_role === "OWNER"}
          />
          <BudgetInvitations
            accessToken={accessToken}
            budgetId={selectedBudget.id}
          />
        </>
      ) : null}
    </View>
  );
}

function ArchivedBudgets({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { isSaving } = workspace.feedback;
  const { archivedBudgets } = workspace.data;
  const {
    restoreBudget,
    setVisibleArchivedBudgetCount,
    visibleArchivedBudgetCount,
  } = workspace.budgetForm;

  return (
    <View style={styles.archivedBudgetSection}>
      <Text style={styles.sectionTitle}>{t("budget.archivedTitle")}</Text>
      {archivedBudgets.slice(0, visibleArchivedBudgetCount).map((budget) => (
        <View key={budget.id} style={styles.archivedBudgetItem}>
          <View style={styles.entryText}>
            <Text style={styles.entryTitle}>{budget.name}</Text>
            <Text style={styles.muted}>
              {t("budget.archivedStatus")} · {budget.currency_code}
            </Text>
          </View>
          {budget.current_user_role === "OWNER" ? (
            <ActionButton
              disabled={isSaving}
              label={t("budget.restore")}
              onPress={() => void restoreBudget(budget.id)}
            />
          ) : null}
        </View>
      ))}
      {archivedBudgets.length > visibleArchivedBudgetCount ? (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            setVisibleArchivedBudgetCount(
              (current) => current + initialListLimit,
            )
          }
          style={styles.loadMoreButton}
        >
          <Text style={styles.link}>{t("common.loadMore")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyBudgets({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { isCompact } = useWorkspaceLayout();
  const { startCreatingBudget } = workspace.budgetForm;

  return (
    <View style={[styles.emptyCard, isCompact && styles.emptyCardCompact]}>
      <View style={styles.emptyIcon}>
        <Text style={styles.emptyIconText}>＋</Text>
      </View>
      <Text style={styles.emptyTitle}>{t("budget.emptyTitle")}</Text>
      <Text style={styles.emptyDescription}>
        {t("budget.emptyDescription")}
      </Text>
      <View style={styles.emptySteps}>
        <Text style={styles.emptyStep}>{t("budget.emptyStepOne")}</Text>
        <Text style={styles.emptyStep}>{t("budget.emptyStepTwo")}</Text>
      </View>
      <ActionButton
        label={t("budget.createFirst")}
        onPress={startCreatingBudget}
      />
    </View>
  );
}
