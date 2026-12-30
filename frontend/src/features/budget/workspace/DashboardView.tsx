import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { LeftAfterConfirming, WaitingCard } from "@/features/bank/WaitingCard";
import { formatPeriod } from "@/features/budget/format-date";
import { listMovements } from "@/features/budget/movement-list";
import {
  amountPerDay,
  byUrgency,
  categoryUsage,
  daysLeftInPeriod,
} from "@/features/budget/spending-left";
import { formatMoney, totalsByCurrency } from "@/features/debts/debt-rules";
import { useDebtList } from "@/features/debts/useDebtList";
import type { DebtDirection } from "@/lib/spendwise-api";
import { MovementSummary } from "./MovementSummary";
import { styles } from "./styles";
import type { Destination } from "./types";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { today } from "./workspace-rules";

const shownCategories = 3;
const shownMovements = 3;

/** What matters now; the rest of the app has the details. */
export function DashboardView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  return (
    <>
      <WaitingCard onOpen={() => workspace.actions.openDestination("bank")} />
      <LeftToSpend workspace={workspace} />
      <OwedCards workspace={workspace} />
      <PeriodCategories workspace={workspace} />
      <LatestMovements workspace={workspace} />
    </>
  );
}

function LeftToSpend({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t, i18n } = useTranslation();
  const { formatAmount } = workspace.format;
  const { selectedBudget, selectedPeriod } = workspace.data;
  const {
    periodIncomeTotal,
    periodRemaining,
    periodStatisticsReady,
    savingsPeriodReservedTotal,
  } = workspace.movements;
  if (!selectedPeriod) return null;

  const left = periodRemaining - savingsPeriodReservedTotal;
  const daysLeft = daysLeftInPeriod(selectedPeriod, today());
  return (
    <View style={styles.leftToSpend}>
      <Text style={styles.leftToSpendLabel}>
        {left < 0 && periodStatisticsReady
          ? t("dashboard.overspentTitle")
          : t("dashboard.leftTitle")}
      </Text>
      <Text
        style={[
          styles.leftToSpendValue,
          left < 0 && periodStatisticsReady && styles.overspentText,
        ]}
      >
        {periodStatisticsReady ? formatAmount.format(Math.abs(left)) : "—"}
      </Text>
      <Text style={styles.muted}>
        {formatPeriod(selectedPeriod, i18n.language)}
      </Text>
      {periodStatisticsReady && left > 0 && daysLeft ? (
        <Text style={styles.muted}>
          {t(
            daysLeft === 1 ? "dashboard.leftLastDay" : "dashboard.leftPerDay",
            {
              amount: formatAmount.format(amountPerDay(left, daysLeft)),
              days: daysLeft,
            },
          )}
        </Text>
      ) : null}
      {periodStatisticsReady && periodIncomeTotal === 0 ? (
        <Text style={styles.muted}>{t("dashboard.leftNoIncome")}</Text>
      ) : null}
      {savingsPeriodReservedTotal > 0 ? (
        <Text style={styles.muted}>
          {t("dashboard.leftAfterSavings", {
            amount: formatAmount.format(savingsPeriodReservedTotal),
          })}
        </Text>
      ) : null}
      {periodStatisticsReady && selectedBudget ? (
        <LeftAfterConfirming
          budgetId={selectedBudget.id}
          currency={selectedBudget.currency_code}
          left={left}
          period={selectedPeriod}
        />
      ) : null}
    </View>
  );
}

/** Debts and the shared budget's balances together, one card for each side. */
export function OwedCards({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t, i18n } = useTranslation();
  const debts = useDebtList(workspace.accessToken);
  const { currency, members, myMemberId } = workspace.settlement;
  const balance =
    members.find((member) => member.member_id === myMemberId)?.balance ?? 0;

  const cards = (["OWED_TO_ME", "I_OWE"] as DebtDirection[]).flatMap(
    (direction) => {
      const shared = direction === "OWED_TO_ME" ? balance : -balance;
      const personal = debts?.available
        ? totalsByCurrency(debts.debts, direction)
        : [];
      if (shared <= 0 && !personal.length) return [];
      const totals = new Map(
        personal.map((total) => [total.currency, total.amount]),
      );
      if (shared > 0)
        totals.set(currency, (totals.get(currency) ?? 0) + shared);
      const destination: Destination = !personal.length
        ? "settlement"
        : shared > 0
          ? "more"
          : "debts";
      return [
        {
          direction,
          destination,
          amounts: [...totals].map(([code, amount]) =>
            formatMoney(amount, code, i18n.language),
          ),
          sources: [
            ...(shared > 0 ? [t("dashboard.owedInBudget")] : []),
            ...(personal.length ? [t("more.debts")] : []),
          ].join(" + "),
        },
      ];
    },
  );
  if (!cards.length) return null;

  return (
    <View style={styles.owedCards}>
      {cards.map((card) => (
        <Pressable
          key={card.direction}
          accessibilityRole="button"
          onPress={() => workspace.actions.openDestination(card.destination)}
          style={styles.owedCard}
        >
          <Text style={styles.muted}>
            {t(
              card.direction === "OWED_TO_ME"
                ? "settlement.youAreOwed"
                : "settlement.youOwe",
            )}
          </Text>
          {card.amounts.map((amount) => (
            <Text key={amount} style={styles.summaryValue}>
              {amount}
            </Text>
          ))}
          <Text style={styles.muted}>{card.sources}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function PeriodCategories({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { formatAmount, percentageFormat } = workspace.format;
  const { setShowAllDashboardCategories, showAllDashboardCategories } =
    workspace.navigation;
  const { activeAllocationPercentages } = workspace.data;
  const { categoryBalances, periodStatisticsReady } = workspace.movements;
  const balances = periodStatisticsReady
    ? byUrgency(categoryBalances)
    : categoryBalances;

  return (
    <View style={styles.card}>
      <View style={styles.cardHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {t("dashboard.categories")}
        </Text>
        {balances.length > shownCategories ? (
          <Pressable
            accessibilityRole="button"
            aria-expanded={showAllDashboardCategories}
            hitSlop={12}
            onPress={() => setShowAllDashboardCategories((current) => !current)}
          >
            <Text style={styles.link}>
              {t(
                showAllDashboardCategories
                  ? "dashboard.fewerCategories"
                  : "dashboard.allCategories",
              )}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.list}>
        {balances
          .slice(
            0,
            showAllDashboardCategories ? balances.length : shownCategories,
          )
          .map((item) => {
            const usage = categoryUsage(item);
            const spent = t("dashboard.spentOf", {
              spent: formatAmount.format(item.spent),
              available: formatAmount.format(usage.available),
            });
            const left = usage.overspent
              ? t("dashboard.overspentBy", {
                  amount: formatAmount.format(-item.balance),
                })
              : t("dashboard.leftAmount", {
                  amount: formatAmount.format(item.balance),
                });
            return (
              <View key={item.category.id} style={styles.categoryUsage}>
                <View style={styles.categoryUsageHeading}>
                  <Text style={[styles.entryTitle, styles.categoryUsageName]}>
                    {item.category.name}
                    {activeAllocationPercentages.has(item.category.id)
                      ? ` · ${percentageFormat.format(activeAllocationPercentages.get(item.category.id) ?? 0)}%`
                      : ""}
                  </Text>
                  <Text
                    style={[
                      styles.entryAmount,
                      usage.overspent && styles.overspentText,
                    ]}
                  >
                    {periodStatisticsReady ? left : "—"}
                  </Text>
                </View>
                <View
                  accessibilityLabel={
                    periodStatisticsReady
                      ? `${item.category.name}: ${spent}. ${left}`
                      : item.category.name
                  }
                  accessibilityRole="progressbar"
                  aria-valuemax={100}
                  aria-valuemin={0}
                  aria-valuenow={Math.round(usage.percentage)}
                  style={styles.progressTrack}
                >
                  <View
                    style={[
                      styles.progressFill,
                      usage.overspent && styles.progressFillOver,
                      { width: `${usage.percentage}%` },
                    ]}
                  />
                </View>
                <Text style={styles.muted}>
                  {periodStatisticsReady ? spent : t("common.loading")}
                </Text>
              </View>
            );
          })}
      </View>
    </View>
  );
}

function LatestMovements({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { expenses, hasMoreMovements, incomes, periodStatisticsReady } =
    workspace.movements;
  const latest = listMovements(
    incomes,
    expenses,
    hasMoreMovements,
    "all",
  ).slice(0, shownMovements);

  return (
    <View style={styles.card}>
      <View style={styles.cardHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {t("movement.recent")}
        </Text>
        {latest.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("dashboard.allMovementsLabel")}
            hitSlop={12}
            onPress={() => workspace.actions.openDestination("movement")}
          >
            <Text style={styles.link}>{t("dashboard.allMovements")}</Text>
          </Pressable>
        ) : null}
      </View>
      {latest.length ? (
        latest.map((movement) => (
          <View key={movement.id} style={styles.movement}>
            <MovementSummary movement={movement} workspace={workspace} />
          </View>
        ))
      ) : (
        <Text style={styles.muted}>
          {t(periodStatisticsReady ? "movement.empty" : "common.loading")}
        </Text>
      )}
    </View>
  );
}
