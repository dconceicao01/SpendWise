import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { DateInput } from "@/components/DateInput";
import { Circle, default as Svg } from "react-native-svg";
import {
  calculateExpenseCategoryShares,
  calculatePeriodCategoryBalances,
  type AnnualSummary,
  type CategoryBalance,
  type ExpenseCategoryShare,
  type ExpenseLabelShare,
  type MonthlySummary,
} from "@/features/budget/budget-summary";
import {
  suggestBudgetPeriod,
  suggestPeriodDate,
} from "@/features/budget/period-dates";
import {
  ReceiptScanner,
  type ReceiptOutcome,
} from "@/features/budget/ReceiptScanner";
import {
  isLikelyDuplicate,
  suggestClassification,
  type ReceiptExpense,
} from "@/features/budget/receipt-qr";
import { SavingsGoalCard } from "@/features/budget/SavingsGoalCard";
import { SavingsGoalHistory } from "@/features/budget/SavingsGoalHistory";
import { PeriodComparison } from "@/features/budget/PeriodComparison";
import { PeriodTrends } from "@/features/budget/PeriodTrends";
import { estimateSavingsContribution } from "@/features/budget/savings-progress";
import { AccountSettings } from "@/features/profile/AccountSettings";
import { BudgetInvitations } from "@/features/budget/BudgetInvitations";
import { TripShortcut } from "@/features/trips/TripShortcut";
import {
  spendwiseApi,
  SpendWiseApiError,
  type Budget,
  type BudgetAdjustment,
  type BudgetCategory,
  type BudgetPeriod,
  type BudgetPeriodFrequency,
  type AllocationSet,
  type ExpenseEntry,
  type ExpenseLabel,
  type IncomeCorrection,
  type IncomeEntry,
  type IncomeSchedule,
  type IncomeScheduleFrequency,
  type MonthlyShortMonthBehavior,
  type AnnualStatisticsResponse,
  type PeriodStatisticsResponse,
  type SavingsGoal,
  type SavingsGoalTotal,
  type SavingsReservation,
} from "@/lib/spendwise-api";

type Props = { accessToken: string; onSignOut: () => void; userEmail?: string };
type DraftCategory = {
  categoryId?: string;
  name: string;
  percentage: string;
};
type MovementTab = "income" | "expense" | "adjustment";
type WorkspaceView =
  "budgets" | "dashboard" | "movement" | "statistics" | "invoices" | "savings";
type MobileDestination = WorkspaceView | "profile";
type BudgetAllocationSummary = {
  items: { categoryId: string; name: string; percentage: number }[];
  loading: boolean;
  failed: boolean;
};

function summarizeAllocations(
  categories: BudgetCategory[],
  allocationSets: AllocationSet[],
): BudgetAllocationSummary["items"] {
  const activeSet = allocationSets.find((item) => item.status === "ACTIVE");
  if (!activeSet) return [];
  const percentages = new Map(
    activeSet.items.map((item) => [item.categoryId, item.percentage]),
  );
  return categories
    .filter((category) => !category.archived_at)
    .flatMap((category) => {
      const percentage = percentages.get(category.id);
      return percentage === undefined
        ? []
        : [{ categoryId: category.id, name: category.name, percentage }];
    });
}

const today = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const initialListLimit = 10;

function numberValue(value: string) {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d{1,15}(\.\d{1,4})?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function isValidDate(value: string) {
  if (!datePattern.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

const budgetPeriodFrequencies: Exclude<BudgetPeriodFrequency, "CUSTOM">[] = [
  "WEEKLY",
  "FORTNIGHTLY",
  "MONTHLY",
  "EVERY_TWO_MONTHS",
  "QUARTERLY",
  "EVERY_SIX_MONTHS",
  "ANNUAL",
];

function periodEndForFrequency(
  start: string,
  frequency: BudgetPeriodFrequency,
  budgetEnd: string,
) {
  const [year, month, day] = start.split("-").map(Number);
  const startDate = new Date(Date.UTC(year, month - 1, day));
  let nextStart: Date;
  if (frequency === "WEEKLY" || frequency === "FORTNIGHTLY") {
    nextStart = new Date(startDate);
    nextStart.setUTCDate(
      nextStart.getUTCDate() + (frequency === "WEEKLY" ? 7 : 14),
    );
  } else {
    const months =
      frequency === "ANNUAL"
        ? 12
        : frequency === "EVERY_SIX_MONTHS"
          ? 6
          : frequency === "QUARTERLY"
            ? 3
            : frequency === "EVERY_TWO_MONTHS"
              ? 2
              : 1;
    const firstOfTargetMonth = new Date(Date.UTC(year, month - 1 + months, 1));
    const targetYear = firstOfTargetMonth.getUTCFullYear();
    const targetMonth = firstOfTargetMonth.getUTCMonth();
    const lastDay = new Date(
      Date.UTC(targetYear, targetMonth + 1, 0),
    ).getUTCDate();
    nextStart = new Date(
      Date.UTC(targetYear, targetMonth, Math.min(day, lastDay)),
    );
  }
  const endDate = new Date(nextStart);
  endDate.setUTCDate(endDate.getUTCDate() - 1);
  if (budgetEnd) {
    const [endYear, endMonth, endDay] = budgetEnd.split("-").map(Number);
    const configuredEnd = new Date(Date.UTC(endYear, endMonth - 1, endDay));
    if (configuredEnd < endDate) return budgetEnd;
  }
  return endDate.toISOString().slice(0, 10);
}

export function BudgetWorkspace({ accessToken, onSignOut, userEmail }: Props) {
  const { t, i18n } = useTranslation();
  const { width } = useWindowDimensions();
  const isCompact = width < 600;
  const isNative = Platform.OS !== "web";
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [visibleBudgetCount, setVisibleBudgetCount] =
    useState(initialListLimit);
  const [archivedBudgets, setArchivedBudgets] = useState<Budget[]>([]);
  const [visibleArchivedBudgetCount, setVisibleArchivedBudgetCount] =
    useState(initialListLimit);
  const [budgetAllocationSummaries, setBudgetAllocationSummaries] = useState<
    Record<string, BudgetAllocationSummary>
  >({});
  const budgetSummaryRequests = useRef(new Set<string>());
  const [selectedBudgetId, setSelectedBudgetId] = useState("");
  const [allocationSets, setAllocationSets] = useState<AllocationSet[]>([]);
  const [periods, setPeriods] = useState<BudgetPeriod[]>([]);
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [expenseLabelsByCategory, setExpenseLabelsByCategory] = useState<
    Record<string, ExpenseLabel[]>
  >({});
  const [selectedPeriodId, setSelectedPeriodId] = useState("");
  const [incomes, setIncomes] = useState<IncomeEntry[]>([]);
  const [incomeCorrections, setIncomeCorrections] = useState<
    IncomeCorrection[]
  >([]);
  const [incomeSchedules, setIncomeSchedules] = useState<IncomeSchedule[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [requestedInvoices, setRequestedInvoices] = useState<ExpenseEntry[]>(
    [],
  );
  const [invoiceYear, setInvoiceYear] = useState(
    String(new Date().getFullYear()),
  );
  const [invoiceMonth, setInvoiceMonth] = useState("");
  const [isLoadingInvoices, setIsLoadingInvoices] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMoreMovements, setHasMoreMovements] = useState({
    income: false,
    expense: false,
    adjustment: false,
  });
  const [hasMoreInvoices, setHasMoreInvoices] = useState(false);
  const [hasMoreSchedules, setHasMoreSchedules] = useState(false);
  const [invoiceListFailed, setInvoiceListFailed] = useState(false);
  const [adjustments, setAdjustments] = useState<BudgetAdjustment[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [selectedSavingsGoalId, setSelectedSavingsGoalId] = useState("");
  const [archivedSavingsGoals, setArchivedSavingsGoals] = useState<
    SavingsGoal[]
  >([]);
  const [editingSavingsGoalId, setEditingSavingsGoalId] = useState("");
  const [confirmSavingsArchive, setConfirmSavingsArchive] = useState(false);
  const [showArchivedSavingsGoals, setShowArchivedSavingsGoals] =
    useState(false);
  const [dashboardGoalData, setDashboardGoalData] = useState<{
    key: string;
    remaining: number;
    reserved: number;
    failed?: boolean;
  } | null>(null);
  const [dashboardGoalRetry, setDashboardGoalRetry] = useState(0);
  const [visibleSavingsGoalCount, setVisibleSavingsGoalCount] =
    useState(initialListLimit);
  const [savingsReservations, setSavingsReservations] = useState<
    SavingsReservation[]
  >([]);
  const [savingsGoalTotals, setSavingsGoalTotals] = useState<
    SavingsGoalTotal[]
  >([]);
  const [savingsPeriodReservedTotal, setSavingsPeriodReservedTotal] =
    useState(0);
  const [hasMoreSavingsReservations, setHasMoreSavingsReservations] =
    useState(false);
  const [savingsGoalName, setSavingsGoalName] = useState("");
  const [showSavingsGoalForm, setShowSavingsGoalForm] = useState(false);
  const [savingsGoalTarget, setSavingsGoalTarget] = useState("");
  const [savingsGoalAutoPercent, setSavingsGoalAutoPercent] = useState("");
  const [savingsGoalTargetDate, setSavingsGoalTargetDate] = useState("");
  const [savingsReservationGoalId, setSavingsReservationGoalId] = useState("");
  const [savingsReservationAmount, setSavingsReservationAmount] = useState("");
  const [annualYear, setAnnualYear] = useState(
    String(new Date().getFullYear()),
  );
  const [annualSummary, setAnnualSummary] = useState<AnnualSummary | null>(
    null,
  );
  const [annualSummaryBudgetId, setAnnualSummaryBudgetId] = useState("");
  const [annualMonths, setAnnualMonths] = useState<MonthlySummary[]>([]);
  const [annualStatistics, setAnnualStatistics] =
    useState<AnnualStatisticsResponse | null>(null);
  const [periodStatistics, setPeriodStatistics] =
    useState<PeriodStatisticsResponse | null>(null);
  const [dashboardMonthSummary, setDashboardMonthSummary] =
    useState<MonthlySummary | null>(null);
  const [dashboardMonthBudgetId, setDashboardMonthBudgetId] = useState("");
  const [dashboardMonthIncomes, setDashboardMonthIncomes] = useState<
    IncomeEntry[]
  >([]);
  const [dashboardMonthExpenses, setDashboardMonthExpenses] = useState<
    ExpenseEntry[]
  >([]);
  const [annualRefreshKey, setAnnualRefreshKey] = useState(0);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);
  const [workspaceLoadFailed, setWorkspaceLoadFailed] = useState(false);
  const [workspaceView, setWorkspaceView] =
    useState<WorkspaceView>("dashboard");
  const [isLoadingAnnual, setIsLoadingAnnual] = useState(false);
  const [annualLoadFailed, setAnnualLoadFailed] = useState(false);
  const [tab, setTab] = useState<MovementTab>("income");
  const [showIncomeSchedules, setShowIncomeSchedules] = useState(false);
  const [showVirtualNotice, setShowVirtualNotice] = useState(false);
  const [showPeriodBreakdown, setShowPeriodBreakdown] = useState(false);
  const [showAnnualBreakdown, setShowAnnualBreakdown] = useState(false);
  const [showAllDashboardCategories, setShowAllDashboardCategories] =
    useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [budgetLoadFailed, setBudgetLoadFailed] = useState(false);
  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [isCreatingBudget, setIsCreatingBudget] = useState(false);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [confirmArchiveBudgetId, setConfirmArchiveBudgetId] = useState<
    string | null
  >(null);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [isError, setIsError] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [budgetName, setBudgetName] = useState("");
  const [budgetType, setBudgetType] = useState<"PERSONAL" | "SHARED">(
    "PERSONAL",
  );
  const [currency, setCurrency] = useState("EUR");
  const [startsOn, setStartsOn] = useState(today());
  const [budgetEndOn, setBudgetEndOn] = useState("");
  const [budgetPeriodFrequency, setBudgetPeriodFrequency] =
    useState<BudgetPeriodFrequency>("MONTHLY");
  const [additionalPeriodStart, setAdditionalPeriodStart] = useState(today());
  const [additionalPeriodEnd, setAdditionalPeriodEnd] = useState(today());
  const [draftCategories, setDraftCategories] = useState<DraftCategory[]>([
    { name: "", percentage: "100" },
  ]);
  const [categoryNameErrors, setCategoryNameErrors] = useState<number[]>([]);
  const [categoryPercentageErrors, setCategoryPercentageErrors] = useState<
    number[]
  >([]);
  const [allocationTotalError, setAllocationTotalError] = useState(false);
  const [amount, setAmount] = useState("");
  const [movementDateInput, setMovementDateInput] = useState<{
    key: string;
    value: string;
  } | null>(null);
  const [scheduleFrequency, setScheduleFrequency] =
    useState<IncomeScheduleFrequency>("MONTHLY");
  const [shortMonthBehavior, setShortMonthBehavior] =
    useState<MonthlyShortMonthBehavior>("LAST_DAY");
  const [scheduleEndDate, setScheduleEndDate] = useState("");
  const [incomeRecurring, setIncomeRecurring] = useState(false);
  const [incomeDescription, setIncomeDescription] = useState("");
  const [movementCategoryId, setMovementCategoryId] = useState("");
  const [movementLabelId, setMovementLabelId] = useState("");
  const [newExpenseLabelName, setNewExpenseLabelName] = useState("");
  const [isAddingExpenseLabel, setIsAddingExpenseLabel] = useState(false);
  const [reclassifyingExpenseId, setReclassifyingExpenseId] = useState<
    string | null
  >(null);
  const [description, setDescription] = useState("");
  const [invoiceStatus, setInvoiceStatus] = useState<
    "NOT_REQUESTED" | "REQUESTED"
  >("NOT_REQUESTED");
  const [supplierNipc, setSupplierNipc] = useState("");
  const [adjustmentSign, setAdjustmentSign] = useState<1 | -1>(1);
  const [reason, setReason] = useState("");
  const [correctionEntryId, setCorrectionEntryId] = useState<string | null>(
    null,
  );
  const [correctionAmount, setCorrectionAmount] = useState("");
  const [correctionSign, setCorrectionSign] = useState<1 | -1>(1);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionDate, setCorrectionDate] = useState(today());
  const workspaceRequestId = useRef(0);
  const movementRequestId = useRef(0);
  const annualRequestId = useRef(0);
  const invoiceRequestId = useRef(0);

  const selectedBudget = budgets.find(
    (budget) => budget.id === selectedBudgetId,
  );
  const activeAllocationSet = allocationSets.find(
    (allocationSet) => allocationSet.status === "ACTIVE",
  );
  const activeAllocationPercentages = new Map(
    activeAllocationSet?.items.map((item) => [
      item.categoryId,
      item.percentage,
    ]) ?? [],
  );
  const percentageFormat = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        maximumFractionDigits: 2,
      }),
    [i18n.language],
  );
  const activeCategories = categories.filter(
    (category) => !category.archived_at,
  );
  const percentageTotal = draftCategories.reduce(
    (total, category) =>
      total + (Number(category.percentage.replace(",", ".")) || 0),
    0,
  );

  const selectedPeriod = periods.find(
    (period) => period.id === selectedPeriodId,
  );
  const orderedPeriods = useMemo(
    () =>
      [...periods].sort((left, right) =>
        left.starts_on.localeCompare(right.starts_on),
      ),
    [periods],
  );
  const movementDateKey = `${selectedBudgetId}:${selectedPeriodId}:${tab}`;
  const movementDate =
    movementDateInput?.key === movementDateKey
      ? movementDateInput.value
      : tab === "income" && selectedPeriod
        ? suggestPeriodDate(selectedPeriod, today())
        : today();
  const currentGoalPeriod = periods.find(
    (period) => period.starts_on <= today() && today() <= period.ends_on,
  );
  const currentGoalPeriodId = currentGoalPeriod?.id;
  const hasSavingsGoals = savingsGoals.length > 0;
  const dashboardGoalKey = [
    selectedBudgetId,
    currentGoalPeriodId,
    annualRefreshKey,
    dashboardGoalRetry,
  ].join(":");
  const selectedSavingsGoal = savingsGoals.find(
    (goal) => goal.id === selectedSavingsGoalId,
  );
  useEffect(() => {
    if (
      workspaceView !== "dashboard" ||
      !selectedBudgetId ||
      !currentGoalPeriodId ||
      !hasSavingsGoals
    )
      return;
    let cancelled = false;
    void Promise.all([
      spendwiseApi.getPeriodStatistics(
        accessToken,
        selectedBudgetId,
        currentGoalPeriodId,
      ),
      spendwiseApi.getSavingsPeriodReservationTotal(
        accessToken,
        selectedBudgetId,
        currentGoalPeriodId,
      ),
    ])
      .then(([statistics, reserved]) => {
        if (!cancelled)
          setDashboardGoalData({
            key: dashboardGoalKey,
            remaining:
              statistics.income - statistics.expense + statistics.adjustment,
            reserved,
          });
      })
      .catch(() => {
        if (!cancelled)
          setDashboardGoalData({
            key: dashboardGoalKey,
            remaining: 0,
            reserved: 0,
            failed: true,
          });
      });
    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    selectedBudgetId,
    currentGoalPeriodId,
    hasSavingsGoals,
    dashboardGoalKey,
    workspaceView,
  ]);
  const currentGoalData =
    dashboardGoalData?.key === dashboardGoalKey ? dashboardGoalData : null;
  const selectedPeriodIndex = orderedPeriods.findIndex(
    (period) => period.id === selectedPeriodId,
  );
  const periodStatisticsReady = periodStatistics?.periodId === selectedPeriodId;
  const categoryBalances = periodStatisticsReady
    ? categories.map((category) => {
        const summary = periodStatistics.categories.find(
          (item) => item.category_id === category.id,
        );
        return {
          category,
          allocated: summary?.allocated_amount ?? 0,
          spent: summary?.spent_amount ?? 0,
          adjusted: summary?.adjusted_amount ?? 0,
          balance: summary?.balance_amount ?? 0,
        };
      })
    : calculatePeriodCategoryBalances(categories, [], [], []);
  const expenseCategoryShares =
    calculateExpenseCategoryShares(categoryBalances);
  const periodLabelTotals = new Map<string, number>();
  periodStatistics?.labels.forEach((item) => {
    const key = item.category_id;
    periodLabelTotals.set(key, (periodLabelTotals.get(key) ?? 0) + item.amount);
  });
  const expenseLabelShares: ExpenseLabelShare[] = periodStatisticsReady
    ? periodStatistics.labels
        .flatMap((item) => {
          const category = categories.find(
            (candidate) => candidate.id === item.category_id,
          );
          return category
            ? [
                {
                  category,
                  label: item.label_name,
                  amount: item.amount,
                  percentage:
                    (item.amount /
                      (periodLabelTotals.get(item.category_id) || 1)) *
                    100,
                },
              ]
            : [];
        })
        .sort((left, right) => right.amount - left.amount)
    : [];
  const periodIncomeTotal = periodStatisticsReady ? periodStatistics.income : 0;
  const periodExpenseTotal = periodStatisticsReady
    ? periodStatistics.expense
    : 0;
  const periodAdjustmentTotal = periodStatisticsReady
    ? periodStatistics.adjustment
    : 0;
  const periodRemaining =
    periodIncomeTotal - periodExpenseTotal + periodAdjustmentTotal;
  const selectedPeriodReservations = savingsReservations.filter(
    (item) => item.period_id === selectedPeriodId,
  );
  const availableToReserve = Math.max(
    periodRemaining - savingsPeriodReservedTotal,
    0,
  );
  const savingsProgressByGoal = Object.fromEntries(
    savingsGoalTotals.map((item) => [item.goal_id, item.reserved_amount]),
  );
  const currentMonthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
  const currentMonthIncomes = dashboardMonthIncomes
    .filter((item) => item.occurred_on.startsWith(currentMonthKey))
    .sort((left, right) => right.occurred_on.localeCompare(left.occurred_on));
  const currentMonthExpenses = dashboardMonthExpenses
    .filter((item) => item.spent_on.startsWith(currentMonthKey))
    .sort((left, right) => right.spent_on.localeCompare(left.spent_on));
  const currentMonthSummary = dashboardMonthSummary;
  const currentMonthLabel = new Intl.DateTimeFormat(i18n.language, {
    month: "long",
    year: "numeric",
  }).format(new Date());
  const annualHasActivity = annualMonths.some(
    (item) => item.income !== 0 || item.expense !== 0 || item.adjustment !== 0,
  );
  const annualCategoryStats = useMemo(() => {
    const categoryTotals = annualStatistics?.categories ?? [];
    const total = categoryTotals.reduce((sum, item) => sum + item.amount, 0);
    const categoryShares: ExpenseCategoryShare[] = categoryTotals
      .flatMap((item) => {
        const category = categories.find(
          (candidate) => candidate.id === item.category_id,
        );
        return category && item.amount > 0
          ? [
              {
                category,
                amount: item.amount,
                percentage: total ? (item.amount / total) * 100 : 0,
              },
            ]
          : [];
      })
      .sort((left, right) => right.amount - left.amount);
    const labelTotals = new Map<string, number>();
    annualStatistics?.labels.forEach((item) =>
      labelTotals.set(
        item.category_id,
        (labelTotals.get(item.category_id) ?? 0) + item.amount,
      ),
    );
    const labelShares: ExpenseLabelShare[] = (annualStatistics?.labels ?? [])
      .flatMap((item) => {
        const category = categories.find(
          (candidate) => candidate.id === item.category_id,
        );
        return category
          ? [
              {
                category,
                label: item.label_name,
                amount: item.amount,
                percentage:
                  (item.amount / (labelTotals.get(item.category_id) || 1)) *
                  100,
              },
            ]
          : [];
      })
      .sort((left, right) => right.amount - left.amount);
    return {
      categoryShares,
      labelShares,
      topCategory: categoryShares[0],
      topExpenseLabel: labelShares[0] ?? null,
    };
  }, [annualStatistics, categories]);
  const annualTrendStats = useMemo(() => {
    const activeMonths = annualMonths.filter(
      (item) =>
        item.income !== 0 || item.expense !== 0 || item.adjustment !== 0,
    );
    return {
      averageExpense: activeMonths.length
        ? activeMonths.reduce((total, item) => total + item.expense, 0) /
          activeMonths.length
        : 0,
      highestExpenseMonth: annualMonths.reduce<MonthlySummary | null>(
        (highest, item) =>
          item.expense > 0 && (!highest || item.expense > highest.expense)
            ? item
            : highest,
        null,
      ),
    };
  }, [annualMonths]);
  const annualRemaining = annualSummary
    ? annualSummary.income - annualSummary.expense + annualSummary.adjustment
    : 0;
  const annualRemainingPercentage =
    annualSummary && annualSummary.income > 0
      ? (annualRemaining / annualSummary.income) * 100
      : null;
  const annualDataReady =
    annualSummary !== null && annualSummaryBudgetId === selectedBudgetId;
  const dashboardStatsReady = dashboardMonthBudgetId === selectedBudgetId;

  const loadBudgets = useCallback(async () => {
    const nextBudgets = await spendwiseApi.listBudgets(accessToken);
    const activeBudgets = nextBudgets.filter((budget) => !budget.archived_at);
    setBudgets(activeBudgets);
    setArchivedBudgets(nextBudgets.filter((budget) => budget.archived_at));
    setSelectedBudgetId((current) =>
      activeBudgets.some((budget) => budget.id === current)
        ? current
        : (activeBudgets[0]?.id ?? ""),
    );
  }, [accessToken]);

  const loadWorkspace = useCallback(
    async (budgetId = selectedBudgetId) => {
      if (!budgetId) return;
      const requestId = ++workspaceRequestId.current;
      setIsLoadingWorkspace(true);
      setWorkspaceLoadFailed(false);
      try {
        const [
          nextPeriods,
          nextCategories,
          nextSchedules,
          nextAllocationSets,
          nextSavingsGoals,
          nextSavingsGoalTotals,
        ] = await Promise.all([
          spendwiseApi.listPeriods(accessToken, budgetId),
          spendwiseApi.listCategories(accessToken, budgetId),
          spendwiseApi.listIncomeSchedules(accessToken, budgetId, 0),
          spendwiseApi.listAllocationSets(accessToken, budgetId),
          spendwiseApi.listSavingsGoals(accessToken, budgetId),
          spendwiseApi.listSavingsGoalTotals(accessToken, budgetId),
        ]);
        const labelGroups = await Promise.all(
          nextCategories.map(
            async (category) =>
              [
                category.id,
                await spendwiseApi.listExpenseLabels(
                  accessToken,
                  budgetId,
                  category.id,
                ),
              ] as const,
          ),
        );
        if (requestId !== workspaceRequestId.current) return;
        setPeriods(nextPeriods);
        setCategories(nextCategories);
        setExpenseLabelsByCategory(Object.fromEntries(labelGroups));
        setIncomeSchedules(nextSchedules);
        setHasMoreSchedules(nextSchedules.length === 20);
        setAllocationSets(nextAllocationSets);
        setSavingsGoals(nextSavingsGoals.filter((goal) => !goal.archived_at));
        setArchivedSavingsGoals(
          nextSavingsGoals.filter((goal) => !!goal.archived_at),
        );
        setSavingsGoalTotals(nextSavingsGoalTotals);
        setBudgetAllocationSummaries((current) => ({
          ...current,
          [budgetId]: {
            items: summarizeAllocations(nextCategories, nextAllocationSets),
            loading: false,
            failed: false,
          },
        }));
        setSelectedPeriodId((current) =>
          nextPeriods.some((period) => period.id === current)
            ? current
            : (suggestBudgetPeriod(nextPeriods, today())?.id ?? ""),
        );
      } catch (error) {
        if (requestId !== workspaceRequestId.current) return;
        setWorkspaceLoadFailed(true);
        throw error;
      } finally {
        if (requestId === workspaceRequestId.current) {
          setIsLoadingWorkspace(false);
        }
      }
    },
    [accessToken, selectedBudgetId],
  );

  const loadMovements = useCallback(async () => {
    if (!selectedBudgetId || !selectedPeriodId) return;
    const requestId = ++movementRequestId.current;
    try {
      const [
        nextIncomes,
        nextExpenses,
        nextAdjustments,
        nextIncomeCorrections,
        nextPeriodStatistics,
        nextSavingsReservations,
        nextSavingsPeriodTotal,
      ] = await Promise.all([
        spendwiseApi.listIncomes(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.listExpenses(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.listAdjustments(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.listIncomeCorrections(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.getPeriodStatistics(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
        ),
        spendwiseApi.listSavingsReservations(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.getSavingsPeriodReservationTotal(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
        ),
      ]);
      if (requestId !== movementRequestId.current) return;
      setIncomes(nextIncomes);
      setExpenses(nextExpenses);
      setAdjustments(nextAdjustments);
      setIncomeCorrections(nextIncomeCorrections);
      setPeriodStatistics(nextPeriodStatistics);
      setSavingsReservations(nextSavingsReservations);
      setHasMoreSavingsReservations(nextSavingsReservations.length === 20);
      setSavingsPeriodReservedTotal(nextSavingsPeriodTotal);
      setDashboardMonthIncomes(nextIncomes);
      setDashboardMonthExpenses(nextExpenses);
      setHasMoreMovements({
        income: nextIncomes.length === 20,
        expense: nextExpenses.length === 20,
        adjustment: nextAdjustments.length === 20,
      });
    } catch (error) {
      if (requestId !== movementRequestId.current) return;
      throw error;
    }
  }, [accessToken, selectedBudgetId, selectedPeriodId]);

  const loadMoreSavingsReservations = useCallback(async () => {
    if (
      !selectedBudgetId ||
      !selectedPeriodId ||
      isLoadingMore ||
      !hasMoreSavingsReservations
    )
      return;
    const requestId = movementRequestId.current;
    setIsLoadingMore(true);
    try {
      const next = await spendwiseApi.listSavingsReservations(
        accessToken,
        selectedBudgetId,
        selectedPeriodId,
        savingsReservations.length,
      );
      if (requestId !== movementRequestId.current) return;
      setSavingsReservations((current) => [...current, ...next]);
      setHasMoreSavingsReservations(next.length === 20);
    } catch {
      setIsError(true);
      setNotice(t("common.error"));
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    accessToken,
    hasMoreSavingsReservations,
    isLoadingMore,
    savingsReservations.length,
    selectedBudgetId,
    selectedPeriodId,
    t,
  ]);

  const loadMoreMovements = useCallback(async () => {
    if (!selectedBudgetId || !selectedPeriodId || isLoadingMore) return;
    const requestId = movementRequestId.current;
    setIsLoadingMore(true);
    try {
      if (tab === "income" && hasMoreMovements.income) {
        const [next, nextCorrections] = await Promise.all([
          spendwiseApi.listIncomes(
            accessToken,
            selectedBudgetId,
            selectedPeriodId,
            incomes.length,
          ),
          spendwiseApi.listIncomeCorrections(
            accessToken,
            selectedBudgetId,
            selectedPeriodId,
            incomeCorrections.length,
          ),
        ]);
        if (requestId !== movementRequestId.current) return;
        setIncomes((current) => [...current, ...next]);
        setIncomeCorrections((current) => [...current, ...nextCorrections]);
        setHasMoreMovements((current) => ({
          ...current,
          income: next.length === 20,
        }));
      } else if (tab === "expense" && hasMoreMovements.expense) {
        const next = await spendwiseApi.listExpenses(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          expenses.length,
        );
        if (requestId !== movementRequestId.current) return;
        setExpenses((current) => [...current, ...next]);
        setHasMoreMovements((current) => ({
          ...current,
          expense: next.length === 20,
        }));
      } else if (tab === "adjustment" && hasMoreMovements.adjustment) {
        const next = await spendwiseApi.listAdjustments(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          adjustments.length,
        );
        if (requestId !== movementRequestId.current) return;
        setAdjustments((current) => [...current, ...next]);
        setHasMoreMovements((current) => ({
          ...current,
          adjustment: next.length === 20,
        }));
      }
    } catch {
      setIsError(true);
      setNotice(t("common.error"));
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    accessToken,
    adjustments.length,
    expenses.length,
    hasMoreMovements,
    incomeCorrections.length,
    incomes.length,
    isLoadingMore,
    selectedBudgetId,
    selectedPeriodId,
    tab,
    t,
  ]);

  const loadRequestedInvoices = useCallback(
    async (yearValue = invoiceYear, monthValue = invoiceMonth) => {
      if (!selectedBudgetId) return;
      if (!/^[0-9]{4}$/.test(yearValue) || Number(yearValue) < 1) {
        setFieldErrors((current) => ({
          ...current,
          invoiceYear: t("movement.invoiceYearInvalid"),
        }));
        return;
      }
      const trimmedMonth = monthValue.trim();
      const month = trimmedMonth ? Number(trimmedMonth) : null;
      if (
        trimmedMonth &&
        (!/^[0-9]{1,2}$/.test(trimmedMonth) ||
          month === null ||
          !Number.isInteger(month) ||
          month < 1 ||
          month > 12)
      ) {
        setFieldErrors((current) => ({
          ...current,
          invoiceMonth: t("movement.invoiceMonthInvalid"),
        }));
        return;
      }

      setFieldErrors((current) => {
        const next = { ...current };
        delete next.invoiceYear;
        delete next.invoiceMonth;
        return next;
      });
      const requestId = ++invoiceRequestId.current;
      setIsLoadingInvoices(true);
      setInvoiceListFailed(false);
      try {
        const entries = await spendwiseApi.listRequestedInvoices(
          accessToken,
          selectedBudgetId,
          Number(yearValue),
          month,
          0,
        );
        if (requestId === invoiceRequestId.current) {
          setRequestedInvoices(entries);
          setHasMoreInvoices(entries.length === 20);
        }
      } catch {
        if (requestId === invoiceRequestId.current) {
          setInvoiceListFailed(true);
          setRequestedInvoices([]);
          setHasMoreInvoices(false);
        }
      } finally {
        if (requestId === invoiceRequestId.current) {
          setIsLoadingInvoices(false);
        }
      }
    },
    [accessToken, invoiceMonth, invoiceYear, selectedBudgetId, t],
  );

  const loadMoreInvoices = useCallback(async () => {
    if (!selectedBudgetId || isLoadingMore || !hasMoreInvoices) return;
    const requestId = ++invoiceRequestId.current;
    setIsLoadingMore(true);
    try {
      const month = invoiceMonth.trim() ? Number(invoiceMonth) : null;
      const next = await spendwiseApi.listRequestedInvoices(
        accessToken,
        selectedBudgetId,
        Number(invoiceYear),
        month,
        requestedInvoices.length,
      );
      if (requestId !== invoiceRequestId.current) return;
      setRequestedInvoices((current) => [...current, ...next]);
      setHasMoreInvoices(next.length === 20);
    } catch {
      setIsError(true);
      setNotice(t("common.error"));
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    accessToken,
    hasMoreInvoices,
    invoiceMonth,
    invoiceYear,
    isLoadingMore,
    requestedInvoices.length,
    selectedBudgetId,
    t,
  ]);

  const loadMoreSchedules = useCallback(async () => {
    if (!selectedBudgetId || isLoadingMore || !hasMoreSchedules) return;
    const requestId = workspaceRequestId.current;
    setIsLoadingMore(true);
    try {
      const next = await spendwiseApi.listIncomeSchedules(
        accessToken,
        selectedBudgetId,
        incomeSchedules.length,
      );
      if (requestId !== workspaceRequestId.current) return;
      setIncomeSchedules((current) => [...current, ...next]);
      setHasMoreSchedules(next.length === 20);
    } catch {
      setIsError(true);
      setNotice(t("common.error"));
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    accessToken,
    hasMoreSchedules,
    incomeSchedules.length,
    isLoadingMore,
    selectedBudgetId,
    t,
  ]);

  useEffect(() => {
    let active = true;
    spendwiseApi
      .listBudgets(accessToken)
      .then((nextBudgets) => {
        if (!active) return;
        const visible = nextBudgets.filter((budget) => !budget.archived_at);
        setBudgets(visible);
        setArchivedBudgets(nextBudgets.filter((budget) => budget.archived_at));
        setSelectedBudgetId((current) =>
          visible.some((budget) => budget.id === current)
            ? current
            : (visible[0]?.id ?? ""),
        );
      })
      .catch((error: unknown) => {
        if (active) {
          setBudgetLoadFailed(true);
          setIsError(true);
          setNotice(
            error instanceof SpendWiseApiError && error.status === 401
              ? t("budget.sessionError")
              : error instanceof SpendWiseApiError && error.status === 0
                ? t("budget.apiUnavailable")
                : t("budget.apiError"),
          );
        }
      })
      .finally(() => active && setIsLoading(false));
    return () => {
      active = false;
    };
  }, [accessToken, t]);

  useEffect(() => {
    if (workspaceView !== "budgets" || !budgets.length) return;
    const missingBudgets = budgets.filter(
      (budget) =>
        !budgetAllocationSummaries[budget.id] &&
        !budgetSummaryRequests.current.has(budget.id),
    );
    if (!missingBudgets.length) return;

    for (const budget of missingBudgets) {
      budgetSummaryRequests.current.add(budget.id);
    }
    setBudgetAllocationSummaries((current) => ({
      ...current,
      ...Object.fromEntries(
        missingBudgets.map((budget) => [
          budget.id,
          { items: [], loading: true, failed: false },
        ]),
      ),
    }));

    void Promise.all(
      missingBudgets.map(async (budget) => {
        try {
          const [nextCategories, nextAllocationSets] = await Promise.all([
            spendwiseApi.listCategories(accessToken, budget.id),
            spendwiseApi.listAllocationSets(accessToken, budget.id),
          ]);
          return {
            budgetId: budget.id,
            summary: {
              items: summarizeAllocations(nextCategories, nextAllocationSets),
              loading: false,
              failed: false,
            },
          };
        } catch {
          return {
            budgetId: budget.id,
            summary: { items: [], loading: false, failed: true },
          };
        } finally {
          budgetSummaryRequests.current.delete(budget.id);
        }
      }),
    ).then((results) => {
      setBudgetAllocationSummaries((current) => ({
        ...current,
        ...Object.fromEntries(
          results.map(({ budgetId, summary }) => [budgetId, summary]),
        ),
      }));
    });
  }, [accessToken, budgetAllocationSummaries, budgets, workspaceView]);

  useEffect(() => {
    if (!selectedBudgetId) return;
    const timer = setTimeout(() => {
      void loadWorkspace().catch((error: unknown) => {
        setIsError(true);
        setNotice(
          error instanceof SpendWiseApiError && error.status === 401
            ? t("budget.sessionError")
            : error instanceof SpendWiseApiError && error.status === 0
              ? t("budget.apiUnavailable")
              : error instanceof SpendWiseApiError
                ? t("budget.apiOperationError")
                : t("budget.loadError"),
        );
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace, selectedBudgetId, t]);

  useEffect(() => {
    if (workspaceView === "budgets") return;
    const timer = setTimeout(() => {
      void loadMovements().catch((error: unknown) => {
        setIsError(true);
        setNotice(
          error instanceof SpendWiseApiError && error.status === 401
            ? t("budget.sessionError")
            : error instanceof SpendWiseApiError && error.status === 0
              ? t("budget.apiUnavailable")
              : error instanceof SpendWiseApiError
                ? t("budget.apiOperationError")
                : t("movement.loadError"),
        );
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [loadMovements, t, workspaceView]);

  const formatAmount = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        style: "currency",
        currency: selectedBudget?.currency_code ?? currency,
        maximumFractionDigits: 4,
      }),
    [currency, i18n.language, selectedBudget?.currency_code],
  );

  async function retryBudgetLoad() {
    setIsLoading(true);
    setBudgetLoadFailed(false);
    setNotice("");
    try {
      const nextBudgets = await spendwiseApi.listBudgets(accessToken);
      const visible = nextBudgets.filter((budget) => !budget.archived_at);
      setBudgets(visible);
      setArchivedBudgets(nextBudgets.filter((budget) => budget.archived_at));
      setSelectedBudgetId((current) =>
        visible.some((budget) => budget.id === current)
          ? current
          : (visible[0]?.id ?? ""),
      );
    } catch (error) {
      setBudgetLoadFailed(true);
      setIsError(true);
      setNotice(
        error instanceof SpendWiseApiError && error.status === 401
          ? t("budget.sessionError")
          : error instanceof SpendWiseApiError && error.status === 0
            ? t("budget.apiUnavailable")
            : t("budget.apiError"),
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function createBudgetAndSetup() {
    setNotice("");
    setIsError(false);
    const currencyCode = currency.trim().toUpperCase();
    const missingCategoryNames = draftCategories.flatMap((category, index) =>
      category.name.trim() ? [] : [index],
    );
    const invalidCategoryPercentages = draftCategories.flatMap(
      (category, index) =>
        Number(category.percentage.replace(",", ".")) > 0 ? [] : [index],
    );
    const nextFieldErrors: Record<string, string> = {};
    if (!budgetName.trim())
      nextFieldErrors.budgetName = t("budget.nameRequired");
    if (!/^[A-Z]{3}$/.test(currencyCode)) {
      nextFieldErrors.currency = t("budget.currencyInvalid");
    }
    if (!isValidDate(startsOn)) {
      nextFieldErrors.startsOn = t("budget.invalidPeriod");
    }
    if (budgetEndOn && (!isValidDate(budgetEndOn) || startsOn > budgetEndOn)) {
      nextFieldErrors.budgetEndOn = t("budget.invalidPeriod");
    }
    setCategoryNameErrors(missingCategoryNames);
    setCategoryPercentageErrors(invalidCategoryPercentages);
    const invalidAllocationTotal = Math.abs(percentageTotal - 100) > 0.0001;
    setAllocationTotalError(invalidAllocationTotal);
    setFieldErrors(nextFieldErrors);
    if (
      missingCategoryNames.length ||
      invalidCategoryPercentages.length ||
      invalidAllocationTotal ||
      Object.keys(nextFieldErrors).length
    ) {
      setIsError(false);
      setNotice("");
      return;
    }
    setIsSaving(true);
    try {
      const budget = await spendwiseApi.createBudget(accessToken, {
        name: budgetName.trim(),
        budgetType,
        currencyCode,
      });
      setBudgets((current) => [budget, ...current]);
      setSelectedBudgetId(budget.id);
      setIsCreatingBudget(false);
      try {
        const initialPeriodEnd = periodEndForFrequency(
          startsOn,
          budgetPeriodFrequency,
          budgetEndOn,
        );
        await spendwiseApi.updateBudget(accessToken, budget.id, {
          name: budgetName.trim(),
          periodFrequency: budgetPeriodFrequency,
          periodAnchorStart: startsOn,
          periodEndOn: budgetEndOn || null,
        });
        const existingPeriods = await spendwiseApi.listPeriods(
          accessToken,
          budget.id,
        );
        if (
          !existingPeriods.some(
            (period) =>
              period.starts_on === startsOn &&
              period.ends_on === initialPeriodEnd,
          )
        ) {
          try {
            await spendwiseApi.createPeriod(accessToken, budget.id, {
              startsOn,
              endsOn: initialPeriodEnd,
            });
          } catch (error) {
            const periodsAfterConflict = await spendwiseApi.listPeriods(
              accessToken,
              budget.id,
            );
            if (
              !periodsAfterConflict.some(
                (period) =>
                  period.starts_on === startsOn &&
                  period.ends_on === initialPeriodEnd,
              )
            ) {
              throw error;
            }
          }
        }
        const createdCategories: BudgetCategory[] = [];
        for (const category of draftCategories) {
          createdCategories.push(
            await spendwiseApi.createCategory(
              accessToken,
              budget.id,
              category.name.trim(),
            ),
          );
        }
        const allocation = await spendwiseApi.createAllocationSet(
          accessToken,
          budget.id,
          createdCategories.map((category, index) => ({
            categoryId: category.id,
            percentage: Number(
              draftCategories[index].percentage.replace(",", "."),
            ),
          })),
        );
        await spendwiseApi.activateAllocationSet(
          accessToken,
          budget.id,
          allocation.id,
        );
        await Promise.all([loadBudgets(), loadWorkspace(budget.id)]);
        setNotice(t("budget.setupComplete"));
      } catch {
        setIsError(true);
        setNotice(t("budget.setupIncomplete"));
        await Promise.all([
          loadBudgets().catch(() => undefined),
          loadWorkspace(budget.id).catch(() => undefined),
        ]);
      }
    } catch (error) {
      setIsError(true);
      setNotice(
        error instanceof SpendWiseApiError && error.status === 401
          ? t("budget.sessionError")
          : t("budget.setupError"),
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function submitSavingsGoal() {
    if (!selectedBudgetId) return;
    const parsedTarget = numberValue(savingsGoalTarget);
    const parsedPercent = savingsGoalAutoPercent.trim()
      ? Number(savingsGoalAutoPercent.replace(",", "."))
      : null;
    const errors: Record<string, string> = {};
    if (!savingsGoalName.trim()) {
      errors.savingsGoalName = t("savings.goalNameRequired");
    }
    if (savingsGoalTarget.trim() && parsedTarget === null) {
      errors.savingsGoalTarget = t("savings.targetAmountInvalid");
    }
    if (
      parsedPercent === null ||
      !Number.isFinite(parsedPercent) ||
      parsedPercent <= 0 ||
      parsedPercent > 100
    ) {
      errors.savingsGoalAutoPercent = t("savings.automaticPercentageInvalid");
    }
    if (savingsGoalTargetDate && !isValidDate(savingsGoalTargetDate)) {
      errors.savingsGoalTargetDate = t("savings.targetDateInvalid");
    }
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of [
        "savingsGoalName",
        "savingsGoalTarget",
        "savingsGoalAutoPercent",
        "savingsGoalTargetDate",
      ]) {
        delete next[key];
      }
      return { ...next, ...errors };
    });
    if (Object.keys(errors).length || parsedPercent === null) {
      setIsError(false);
      setNotice("");
      return;
    }
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      const input = {
        name: savingsGoalName.trim(),
        target_amount: parsedTarget,
        target_date: savingsGoalTargetDate || null,
        automatic_percentage: parsedPercent,
      };
      if (editingSavingsGoalId) {
        await spendwiseApi.updateSavingsGoal(
          accessToken,
          selectedBudgetId,
          editingSavingsGoalId,
          input,
        );
      } else {
        await spendwiseApi.createSavingsGoal(
          accessToken,
          selectedBudgetId,
          input,
        );
      }
      const updatedGoalId = editingSavingsGoalId;
      setEditingSavingsGoalId("");
      setSavingsGoalName("");
      setSavingsGoalTarget("");
      setSavingsGoalAutoPercent("");
      setSavingsGoalTargetDate("");
      setFieldErrors((current) => {
        const next = { ...current };
        delete next.savingsGoalName;
        delete next.savingsGoalTarget;
        delete next.savingsGoalAutoPercent;
        delete next.savingsGoalTargetDate;
        return next;
      });
      await loadWorkspace(selectedBudgetId);
      setShowSavingsGoalForm(false);
      if (updatedGoalId) setSelectedSavingsGoalId(updatedGoalId);
      setNotice(
        t(updatedGoalId ? "savings.goalUpdated" : "savings.goalCreated"),
      );
    } catch {
      setIsError(true);
      setNotice(t("savings.goalCreateError"));
    } finally {
      setIsSaving(false);
    }
  }

  function editSavingsGoal(goal: SavingsGoal) {
    setEditingSavingsGoalId(goal.id);
    setSavingsGoalName(goal.name);
    setSavingsGoalTarget(goal.target_amount?.toString() ?? "");
    setSavingsGoalAutoPercent(goal.automatic_percentage?.toString() ?? "");
    setSavingsGoalTargetDate(goal.target_date ?? "");
    setFieldErrors({});
    setNotice("");
    setIsError(false);
    setConfirmSavingsArchive(false);
    setSelectedSavingsGoalId("");
    setShowSavingsGoalForm(true);
  }

  function cancelSavingsGoalEdit() {
    setEditingSavingsGoalId("");
    setSavingsGoalName("");
    setSavingsGoalTarget("");
    setSavingsGoalAutoPercent("");
    setSavingsGoalTargetDate("");
    setFieldErrors({});
    setShowSavingsGoalForm(false);
  }

  async function changeSavingsGoalArchive(goalId: string, archived: boolean) {
    if (!selectedBudgetId || isSaving) return;
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      await spendwiseApi.setSavingsGoalArchived(
        accessToken,
        selectedBudgetId,
        goalId,
        archived,
      );
      setSelectedSavingsGoalId("");
      setConfirmSavingsArchive(false);
      await loadWorkspace(selectedBudgetId);
      setNotice(t(archived ? "savings.goalArchived" : "savings.goalRestored"));
    } catch {
      setIsError(true);
      setNotice(t("savings.goalManageError"));
    } finally {
      setIsSaving(false);
    }
  }

  async function submitSavingsReservation() {
    if (!selectedBudgetId || !selectedPeriodId || !savingsReservationGoalId)
      return;
    const parsedAmount = numberValue(savingsReservationAmount);
    if (!parsedAmount) {
      setFieldErrors((current) => ({
        ...current,
        savingsReservationAmount: t("savings.reservationAmountInvalid"),
      }));
      setIsError(false);
      setNotice("");
      return;
    }
    if (parsedAmount > availableToReserve) {
      setFieldErrors((current) => ({
        ...current,
        savingsReservationAmount: t("savings.amountExceedsAvailable"),
      }));
      setIsError(false);
      setNotice("");
      return;
    }
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.savingsReservationAmount;
      return next;
    });
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      await spendwiseApi.reserveForSavingsGoal(accessToken, selectedBudgetId, {
        goal_id: savingsReservationGoalId,
        period_id: selectedPeriodId,
        amount: parsedAmount,
      });
      setSavingsReservationAmount("");
      const [reservations, totals, periodTotal] = await Promise.all([
        spendwiseApi.listSavingsReservations(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
          0,
        ),
        spendwiseApi.listSavingsGoalTotals(accessToken, selectedBudgetId),
        spendwiseApi.getSavingsPeriodReservationTotal(
          accessToken,
          selectedBudgetId,
          selectedPeriodId,
        ),
      ]);
      setSavingsReservations(reservations);
      setHasMoreSavingsReservations(reservations.length === 20);
      setSavingsGoalTotals(totals);
      setSavingsPeriodReservedTotal(periodTotal);
      setNotice(t("savings.reservationCreated"));
    } catch {
      setIsError(true);
      setNotice(t("savings.reservationError"));
    } finally {
      setIsSaving(false);
    }
  }

  /** Fills in the expense form from a receipt. Saving stays with the person. */
  async function fillFromReceipt(
    receipt: ReceiptExpense,
  ): Promise<ReceiptOutcome> {
    const period = [selectedPeriod, ...orderedPeriods].find(
      (item) =>
        item && item.starts_on <= receipt.date && receipt.date <= item.ends_on,
    );
    if (!period) return "noPeriod";

    // Earlier invoices only help to suggest a category and spot duplicates, so
    // the form is still filled in when they cannot be loaded.
    const requestId = workspaceRequestId.current;
    const [year, month] = receipt.date.split("-").map(Number);
    const lookups = await Promise.allSettled(
      [month, null].map((lookupMonth) =>
        spendwiseApi.listRequestedInvoices(
          accessToken,
          selectedBudgetId,
          year,
          lookupMonth,
        ),
      ),
    );
    if (requestId !== workspaceRequestId.current) return "filled";
    const pastExpenses = [
      ...expenses,
      ...lookups.flatMap((lookup) =>
        lookup.status === "fulfilled" ? lookup.value : [],
      ),
    ];
    const suggestion = suggestClassification(
      pastExpenses,
      receipt.supplierNipc,
      activeCategories.map((category) => category.id),
    );

    if (period.id !== selectedPeriodId) selectPeriod(period.id);
    setMovementDateInput({
      key: `${selectedBudgetId}:${period.id}:expense`,
      value: receipt.date,
    });
    setAmount(
      i18n.language.startsWith("pt")
        ? receipt.amount.replace(".", ",")
        : receipt.amount,
    );
    setInvoiceStatus("REQUESTED");
    setSupplierNipc(receipt.supplierNipc);
    if (suggestion) {
      setMovementCategoryId(suggestion.categoryId);
      setMovementLabelId(suggestion.labelId);
    }
    setFieldErrors({});
    return isLikelyDuplicate(pastExpenses, receipt) ? "duplicate" : "filled";
  }

  async function submitMovement() {
    if (!selectedBudgetId || !selectedPeriodId) return;
    setNotice("");
    setIsError(false);
    const parsedAmount = numberValue(amount);
    const nextFieldErrors: Record<string, string> = {};
    if (!parsedAmount)
      nextFieldErrors.movementAmount = t("movement.amountInvalid");
    if (
      !isValidDate(movementDate) ||
      (tab === "income" &&
        !incomeRecurring &&
        selectedPeriod &&
        (movementDate < selectedPeriod.starts_on ||
          movementDate > selectedPeriod.ends_on))
    ) {
      nextFieldErrors.movementDate = t("movement.dateInvalid");
    }
    if (
      tab === "income" &&
      incomeRecurring &&
      scheduleEndDate &&
      (!isValidDate(scheduleEndDate) || scheduleEndDate < movementDate)
    ) {
      nextFieldErrors.scheduleEndDate = t("schedule.endDateInvalid");
    }
    if (tab !== "income" && !movementCategoryId) {
      nextFieldErrors.movementCategory = t("movement.categoryRequired");
    }
    if (tab === "expense" && !movementLabelId) {
      nextFieldErrors.movementLabel = t("movement.labelRequired");
    }
    if (
      tab === "expense" &&
      invoiceStatus === "REQUESTED" &&
      !/^[0-9]{9}$/.test(supplierNipc)
    ) {
      nextFieldErrors.supplierNipc = t("movement.supplierNipcRequired");
    }
    if (tab === "adjustment" && !reason.trim()) {
      nextFieldErrors.movementReason = t("movement.reasonRequired");
    }
    setFieldErrors(nextFieldErrors);
    if (!parsedAmount || Object.keys(nextFieldErrors).length) {
      return;
    }
    setIsSaving(true);
    let movementSaved = false;
    try {
      if (tab === "income") {
        if (incomeRecurring) {
          await spendwiseApi.createIncomeSchedule(
            accessToken,
            selectedBudgetId,
            {
              amount: parsedAmount,
              frequency: scheduleFrequency,
              monthlyShortMonthBehavior: shortMonthBehavior,
              startDate: movementDate,
              endDate: scheduleEndDate || null,
              description: incomeDescription.trim() || null,
            },
          );
          movementSaved = true;
          setNotice(t("schedule.created"));
          setScheduleEndDate("");
          await loadWorkspace();
          setIncomeDescription("");
        } else {
          await spendwiseApi.createIncome(accessToken, selectedBudgetId, {
            period_id: selectedPeriodId,
            amount: parsedAmount,
            occurred_on: movementDate,
            description: incomeDescription.trim() || null,
          });
          movementSaved = true;
          setNotice(t("movement.incomeSaved"));
        }
      } else if (tab === "expense") {
        await spendwiseApi.createExpense(accessToken, selectedBudgetId, {
          period_id: selectedPeriodId,
          category_id: movementCategoryId,
          label_id: movementLabelId,
          amount: parsedAmount,
          spent_on: movementDate,
          description: description.trim() || null,
          invoice_status: invoiceStatus,
          supplier_nipc: invoiceStatus === "REQUESTED" ? supplierNipc : null,
        });
        movementSaved = true;
        setNotice(t("movement.expenseSaved"));
      } else {
        await spendwiseApi.createAdjustment(accessToken, selectedBudgetId, {
          period_id: selectedPeriodId,
          category_id: movementCategoryId,
          amount_delta: parsedAmount * adjustmentSign,
          reason: reason.trim(),
          occurred_on: movementDate,
          corrected_expense_entry_id: null,
        });
        movementSaved = true;
        setNotice(t("movement.adjustmentSaved"));
      }
      setAmount("");
      setDescription("");
      setInvoiceStatus("NOT_REQUESTED");
      setSupplierNipc("");
      setIncomeDescription("");
      setReason("");
      await loadMovements();
      setAnnualRefreshKey((current) => current + 1);
    } catch {
      setIsError(true);
      setNotice(
        movementSaved
          ? t("movement.savedRefreshError")
          : t("movement.saveError"),
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function addExpenseLabel() {
    const name = newExpenseLabelName.trim();
    if (!selectedBudgetId || !movementCategoryId || !name) {
      setFieldErrors((current) => ({
        ...current,
        newExpenseLabel: t("movement.labelNameRequired"),
      }));
      return;
    }
    setIsSaving(true);
    try {
      const created = await spendwiseApi.createExpenseLabel(
        accessToken,
        selectedBudgetId,
        movementCategoryId,
        name,
      );
      setExpenseLabelsByCategory((current) => ({
        ...current,
        [movementCategoryId]: [
          ...(current[movementCategoryId] ?? []),
          created,
        ].sort((left, right) => left.name.localeCompare(right.name)),
      }));
      setMovementLabelId(created.id);
      setNewExpenseLabelName("");
      setIsAddingExpenseLabel(false);
      setFieldErrors((current) => {
        const next = { ...current };
        delete next.movementLabel;
        delete next.newExpenseLabel;
        return next;
      });
    } catch {
      setFieldErrors((current) => ({
        ...current,
        newExpenseLabel: t("movement.labelCreateError"),
      }));
    } finally {
      setIsSaving(false);
    }
  }

  async function reclassifyExpense(expense: ExpenseEntry, labelId: string) {
    if (!selectedBudgetId) return;
    setIsSaving(true);
    try {
      const updated = await spendwiseApi.updateExpenseLabel(
        accessToken,
        selectedBudgetId,
        expense.id,
        labelId,
      );
      setExpenses((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setReclassifyingExpenseId(null);
    } catch {
      setIsError(true);
      setNotice(t("movement.labelUpdateError"));
    } finally {
      setIsSaving(false);
    }
  }

  async function submitIncomeCorrection(income: IncomeEntry) {
    if (!selectedBudgetId) return;
    setNotice("");
    setIsError(false);
    const parsedAmount = numberValue(correctionAmount);
    const nextFieldErrors: Record<string, string> = {};
    const selectedPeriod = periods.find(
      (period) => period.id === selectedPeriodId,
    );
    if (!parsedAmount) {
      nextFieldErrors.incomeCorrectionAmount = t("movement.amountInvalid");
    }
    if (
      !selectedPeriod ||
      !isValidDate(correctionDate) ||
      correctionDate < selectedPeriod.starts_on ||
      correctionDate > selectedPeriod.ends_on
    ) {
      nextFieldErrors.incomeCorrectionDate = t(
        "movement.correctionDateInvalid",
      );
    }
    if (!correctionReason.trim()) {
      nextFieldErrors.incomeCorrectionReason = t(
        "movement.correctionDescriptionRequired",
      );
    }
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length || !parsedAmount) return;

    setIsSaving(true);
    let correctionSaved = false;
    try {
      await spendwiseApi.createIncomeCorrection(
        accessToken,
        selectedBudgetId,
        income.id,
        {
          period_id: selectedPeriodId,
          amount_delta: parsedAmount * correctionSign,
          occurred_on: correctionDate,
          reason: correctionReason.trim(),
        },
      );
      correctionSaved = true;
      setCorrectionAmount("");
      setCorrectionReason("");
      setCorrectionEntryId(null);
      setNotice(t("movement.incomeCorrectionSaved"));
      await loadMovements();
      setAnnualRefreshKey((current) => current + 1);
    } catch {
      setIsError(true);
      setNotice(
        correctionSaved
          ? t("movement.savedRefreshError")
          : t("movement.incomeCorrectionError"),
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function setIncomeScheduleStatus(
    schedule: IncomeSchedule,
    status: "ACTIVE" | "PAUSED" | "CANCELLED",
  ) {
    if (!selectedBudgetId) return;
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      await spendwiseApi.updateIncomeSchedule(
        accessToken,
        selectedBudgetId,
        schedule.id,
        status,
      );
      await loadWorkspace();
    } catch {
      setIsError(true);
      setNotice(t("schedule.saveError"));
    } finally {
      setIsSaving(false);
    }
  }

  async function addPeriod() {
    if (!selectedBudgetId) return;
    const nextFieldErrors: Record<string, string> = {};
    if (!isValidDate(additionalPeriodStart)) {
      nextFieldErrors.additionalPeriodStart = t("budget.invalidPeriod");
    }
    if (
      !isValidDate(additionalPeriodEnd) ||
      additionalPeriodStart > additionalPeriodEnd
    ) {
      nextFieldErrors.additionalPeriodEnd = t("budget.invalidPeriod");
    }
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length) {
      setNotice("");
      setIsError(false);
      return;
    }
    setIsSaving(true);
    setIsError(false);
    try {
      const period = await spendwiseApi.createPeriod(
        accessToken,
        selectedBudgetId,
        {
          startsOn: additionalPeriodStart,
          endsOn: additionalPeriodEnd,
        },
      );
      setPeriods((current) => [...current, period]);
      setSelectedPeriodId(period.id);
      setNotice(t("budget.periodSaved"));
    } catch {
      setIsError(true);
      setNotice(t("budget.setupError"));
    } finally {
      setIsSaving(false);
    }
  }

  const loadAnnualSummary = useCallback(async () => {
    if (
      !selectedBudgetId ||
      !/^\d{4}$/.test(annualYear) ||
      Number(annualYear) < 1
    )
      return;

    const requestId = ++annualRequestId.current;
    // Defer state updates to the async continuation when this loader is
    // triggered by the dashboard effect.
    await Promise.resolve();
    const year = Number(annualYear);
    setAnnualLoadFailed(false);
    setIsLoadingAnnual(true);
    try {
      const summary = await spendwiseApi.getAnnualStatistics(
        accessToken,
        selectedBudgetId,
        year,
      );
      if (requestId !== annualRequestId.current) return;
      const nextAnnualSummary = {
        income: summary.income,
        expense: summary.expense,
        adjustment: summary.adjustment,
      };
      const nextAnnualMonths: MonthlySummary[] = Array.from(
        { length: 12 },
        (_, index) => {
          const month = `${year}-${String(index + 1).padStart(2, "0")}`;
          const row = summary.months.find((item) =>
            item.month_start.startsWith(month),
          );
          const income = row?.income_amount ?? 0;
          const expense = row?.expense_amount ?? 0;
          const adjustment = row?.adjustment_amount ?? 0;
          return {
            month,
            income,
            expense,
            adjustment,
            remaining: income - expense + adjustment,
          };
        },
      );
      setAnnualSummary(nextAnnualSummary);
      setAnnualMonths(nextAnnualMonths);
      setAnnualStatistics(summary);
      setAnnualSummaryBudgetId(selectedBudgetId);
      if (year === new Date().getFullYear()) {
        const currentMonth = nextAnnualMonths.find(
          (month) => month.month === currentMonthKey,
        );
        setDashboardMonthSummary(currentMonth ?? null);
        setDashboardMonthBudgetId(selectedBudgetId);
      }
    } catch {
      if (requestId !== annualRequestId.current) return;
      setAnnualLoadFailed(true);
    } finally {
      if (requestId === annualRequestId.current) setIsLoadingAnnual(false);
    }
  }, [accessToken, annualYear, currentMonthKey, selectedBudgetId]);

  useEffect(() => {
    if (
      !selectedBudgetId ||
      !periods.length ||
      !/^\d{4}$/.test(annualYear) ||
      Number(annualYear) < 1 ||
      (workspaceView !== "dashboard" && workspaceView !== "statistics")
    )
      return;
    const timer = setTimeout(
      () => {
        void Promise.resolve().then(loadAnnualSummary);
      },
      workspaceView === "dashboard" ? 450 : 0,
    );
    return () => clearTimeout(timer);
  }, [
    annualRefreshKey,
    annualYear,
    loadAnnualSummary,
    periods.length,
    selectedBudgetId,
    workspaceView,
  ]);

  const handleLoadAnnualSummary = () => {
    if (
      !selectedBudgetId ||
      !/^\d{4}$/.test(annualYear) ||
      Number(annualYear) < 1
    ) {
      setFieldErrors({ annualYear: t("dashboard.invalidYear") });
      setNotice("");
      setIsError(false);
      return;
    }
    setIsError(false);
    setNotice("");
    void loadAnnualSummary();
  };

  function startCreatingBudget() {
    setBudgetName("");
    setStartsOn(today());
    setBudgetEndOn("");
    setBudgetPeriodFrequency("MONTHLY");
    setDraftCategories([{ name: "", percentage: "100" }]);
    setFieldErrors({});
    setCategoryNameErrors([]);
    setCategoryPercentageErrors([]);
    setAllocationTotalError(false);
    setEditingBudgetId(null);
    setIsCreatingBudget(true);
  }

  async function startEditingBudget(budget: Budget) {
    if (budget.current_user_role !== "OWNER") return;
    setIsSaving(true);
    setNotice("");
    setIsError(false);
    try {
      const [nextCategories, nextAllocationSets] = await Promise.all([
        spendwiseApi.listCategories(accessToken, budget.id),
        spendwiseApi.listAllocationSets(accessToken, budget.id),
      ]);
      const activeSet = nextAllocationSets.find(
        (allocationSet) => allocationSet.status === "ACTIVE",
      );
      const percentages = new Map(
        activeSet?.items.map((item) => [item.categoryId, item.percentage]) ??
          [],
      );
      const activeBudgetCategories = nextCategories.filter(
        (category) => !category.archived_at,
      );
      setSelectedBudgetId(budget.id);
      setCategories(nextCategories);
      setAllocationSets(nextAllocationSets);
      setBudgetName(budget.name);
      setBudgetPeriodFrequency(budget.period_frequency ?? "CUSTOM");
      setStartsOn(budget.period_anchor_start ?? today());
      setBudgetEndOn(budget.period_end_on ?? "");
      setDraftCategories(
        activeBudgetCategories.length
          ? activeBudgetCategories.map((category) => ({
              categoryId: category.id,
              name: category.name,
              percentage: String(percentages.get(category.id) ?? 0),
            }))
          : [{ name: "", percentage: "100" }],
      );
      setCategoryNameErrors([]);
      setCategoryPercentageErrors([]);
      setAllocationTotalError(false);
      setFieldErrors({});
      setEditingBudgetId(budget.id);
    } catch {
      setIsError(true);
      setNotice(t("budget.manageLoadError"));
    } finally {
      setIsSaving(false);
    }
  }

  async function saveBudgetChanges() {
    if (!editingBudgetId) return;
    const missingCategoryNames = draftCategories.flatMap((category, index) =>
      category.name.trim() ? [] : [index],
    );
    const invalidCategoryPercentages = draftCategories.flatMap(
      (category, index) =>
        Number(category.percentage.replace(",", ".")) > 0 ? [] : [index],
    );
    const nextFieldErrors: Record<string, string> = {};
    if (!budgetName.trim()) {
      nextFieldErrors.budgetName = t("budget.nameRequired");
    }
    if (
      budgetPeriodFrequency !== "CUSTOM" &&
      budgetEndOn &&
      (!isValidDate(budgetEndOn) || startsOn > budgetEndOn)
    ) {
      nextFieldErrors.budgetEndOn = t("budget.invalidPeriod");
    }
    setCategoryNameErrors(missingCategoryNames);
    setCategoryPercentageErrors(invalidCategoryPercentages);
    const invalidAllocationTotal = Math.abs(percentageTotal - 100) > 0.0001;
    setAllocationTotalError(invalidAllocationTotal);
    setFieldErrors(nextFieldErrors);
    if (
      missingCategoryNames.length ||
      invalidCategoryPercentages.length ||
      invalidAllocationTotal ||
      Object.keys(nextFieldErrors).length
    ) {
      setIsError(false);
      setNotice("");
      return;
    }

    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      const currentCategories = categories.filter(
        (category) => !category.archived_at,
      );
      const selectedCategoryIds = new Set<string>();
      const configuredCategories: BudgetCategory[] = [];
      for (const draft of draftCategories) {
        const name = draft.name.trim();
        const currentCategory = draft.categoryId
          ? currentCategories.find(
              (category) => category.id === draft.categoryId,
            )
          : undefined;
        const savedCategory =
          currentCategory?.name === name
            ? currentCategory
            : await spendwiseApi.createCategory(
                accessToken,
                editingBudgetId,
                name,
              );
        selectedCategoryIds.add(savedCategory.id);
        configuredCategories.push(savedCategory);
      }

      const nextAllocationSet = await spendwiseApi.createAllocationSet(
        accessToken,
        editingBudgetId,
        configuredCategories.map((category, index) => ({
          categoryId: category.id,
          percentage: Number(
            draftCategories[index].percentage.replace(",", "."),
          ),
        })),
      );
      await spendwiseApi.activateAllocationSet(
        accessToken,
        editingBudgetId,
        nextAllocationSet.id,
      );

      for (const category of currentCategories) {
        if (!selectedCategoryIds.has(category.id)) {
          await spendwiseApi.archiveCategory(
            accessToken,
            editingBudgetId,
            category.id,
          );
        }
      }
      await spendwiseApi.updateBudget(accessToken, editingBudgetId, {
        name: budgetName.trim(),
        periodFrequency: budgetPeriodFrequency,
        periodAnchorStart: budgetPeriodFrequency === "CUSTOM" ? null : startsOn,
        periodEndOn:
          budgetPeriodFrequency === "CUSTOM" ? null : budgetEndOn || null,
      });
      await Promise.all([loadBudgets(), loadWorkspace(editingBudgetId)]);
      setEditingBudgetId(null);
      setCategoryNameErrors([]);
      setCategoryPercentageErrors([]);
      setAllocationTotalError(false);
      setNotice(t("budget.manageSaved"));
    } catch {
      setIsError(true);
      setNotice(t("budget.manageSaveError"));
      await Promise.all([
        loadBudgets().catch(() => undefined),
        loadWorkspace(editingBudgetId).catch(() => undefined),
      ]);
    } finally {
      setIsSaving(false);
    }
  }

  async function archiveBudget() {
    if (!confirmArchiveBudgetId) return;
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      await spendwiseApi.archiveBudget(accessToken, confirmArchiveBudgetId);
      if (selectedBudgetId === confirmArchiveBudgetId) {
        setWorkspaceView("budgets");
      }
      await loadBudgets();
      setConfirmArchiveBudgetId(null);
      setNotice(t("budget.archived"));
    } catch {
      setIsError(true);
      setNotice(t("budget.archiveError"));
    } finally {
      setIsSaving(false);
    }
  }

  async function restoreBudget(budgetId: string) {
    setIsSaving(true);
    setIsError(false);
    setNotice("");
    try {
      await spendwiseApi.restoreBudget(accessToken, budgetId);
      await loadBudgets();
      setNotice(t("budget.restored"));
    } catch {
      setIsError(true);
      setNotice(t("budget.restoreError"));
    } finally {
      setIsSaving(false);
    }
  }

  const canRecordMovements = Boolean(
    selectedPeriodId && activeCategories.length,
  );
  const setCategoryField = (
    index: number,
    field: keyof DraftCategory,
    value: string,
  ) => {
    setDraftCategories((current) =>
      current.map((category, itemIndex) =>
        itemIndex === index ? { ...category, [field]: value } : category,
      ),
    );
    if (field === "name" && value.trim()) {
      setCategoryNameErrors((current) =>
        current.filter((item) => item !== index),
      );
    }
    if (field === "percentage" && Number(value.replace(",", ".")) > 0) {
      setCategoryPercentageErrors((current) =>
        current.filter((item) => item !== index),
      );
    }
    if (field === "percentage") setAllocationTotalError(false);
  };

  const clearFieldError = (field: string) => {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  function selectBudget(budgetId: string) {
    if (budgetId === selectedBudgetId) return;
    workspaceRequestId.current += 1;
    movementRequestId.current += 1;
    annualRequestId.current += 1;
    setSelectedBudgetId(budgetId);
    setSelectedSavingsGoalId("");
    setEditingSavingsGoalId("");
    setConfirmSavingsArchive(false);
    setShowSavingsGoalForm(false);
    setShowArchivedSavingsGoals(false);
    setArchivedSavingsGoals([]);
    setDashboardGoalData(null);
    setIsLoadingWorkspace(true);
    setIsLoadingAnnual(false);
    setAnnualLoadFailed(false);
    setWorkspaceLoadFailed(false);
    setSelectedPeriodId("");
    setPeriodStatistics(null);
    setSavingsReservations([]);
    setSavingsPeriodReservedTotal(0);
    setHasMoreSavingsReservations(false);
    setSavingsGoalTotals([]);
    setHasMoreMovements({ income: false, expense: false, adjustment: false });
    setPeriods([]);
    setCategories([]);
    setAllocationSets([]);
    setIncomes([]);
    setIncomeCorrections([]);
    setExpenses([]);
    setAdjustments([]);
    setCorrectionEntryId(null);
    setAnnualSummary(null);
    setAnnualStatistics(null);
    setAnnualSummaryBudgetId("");
    setAnnualMonths([]);
    setDashboardMonthSummary(null);
    setDashboardMonthBudgetId("");
    setDashboardMonthIncomes([]);
    setDashboardMonthExpenses([]);
    invoiceRequestId.current += 1;
    setRequestedInvoices([]);
    setInvoiceListFailed(false);
  }

  function selectPeriod(periodId: string) {
    movementRequestId.current += 1;
    setSelectedPeriodId(periodId);
    setPeriodStatistics(null);
    setSavingsReservations([]);
    setSavingsPeriodReservedTotal(0);
    setHasMoreSavingsReservations(false);
    setHasMoreMovements({ income: false, expense: false, adjustment: false });
    setIncomes([]);
    setIncomeCorrections([]);
    setExpenses([]);
    setAdjustments([]);
    setCorrectionEntryId(null);
  }

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#285c3c" />
        <Text style={styles.muted}>{t("common.loading")}</Text>
      </View>
    );
  }

  if (showAccountSettings) {
    if (isNative) {
      return (
        <View style={styles.mobileWorkspaceShell}>
          <AccountSettings
            accessToken={accessToken}
            onBack={() => setShowAccountSettings(false)}
            onSignOut={onSignOut}
            showBack={false}
          />
          {!isCreatingBudget ? (
            <MobileNavigation
              current="profile"
              onSelect={(destination) => {
                if (destination === "profile") return;
                setShowAccountSettings(false);
                setWorkspaceView(destination);
              }}
              t={t}
            />
          ) : null}
        </View>
      );
    }
    return (
      <View style={styles.mobileWorkspaceShell}>
        <View style={styles.page}>
          <DesktopNavigation
            current="profile"
            onSelect={(destination) => {
              if (destination === "profile") return;
              setShowAccountSettings(false);
              setWorkspaceView(destination);
            }}
            t={t}
          />
          <AccountSettings
            accessToken={accessToken}
            onBack={() => setShowAccountSettings(false)}
            onSignOut={onSignOut}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.mobileWorkspaceShell}>
      <ScrollView
        contentContainerStyle={[
          styles.page,
          isCompact && styles.pageCompact,
          isNative && styles.pageNative,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={!isNative}
      >
        <View style={[styles.header, isCompact && styles.headerCompact]}>
          <View>
            {!isNative ? <Text style={styles.eyebrow}>SPENDWISE</Text> : null}
            <Text
              accessibilityRole="header"
              style={[styles.brand, isCompact && styles.brandCompact]}
            >
              {workspaceView === "dashboard"
                ? t("mobileNav.home")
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
            {!isNative && budgets.length > 0 && !editingBudgetId ? (
              <Pressable
                accessibilityRole="button"
                onPress={startCreatingBudget}
                style={styles.headerCreateButton}
              >
                <Text style={styles.link}>{t("budget.new")}</Text>
              </Pressable>
            ) : null}
            {!isNative ? (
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
        {userEmail && !isNative ? (
          <Text style={styles.muted}>{userEmail}</Text>
        ) : null}
        <View style={[styles.disclaimer, isNative && styles.disclaimerCompact]}>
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
        {!isNative && !isCreatingBudget && !editingBudgetId ? (
          <DesktopNavigation
            current={
              workspaceView === "savings"
                ? "budgets"
                : workspaceView === "invoices"
                  ? "movement"
                  : workspaceView
            }
            onSelect={(destination) => {
              if (destination === "profile") {
                setShowAccountSettings(true);
                return;
              }
              setWorkspaceView(destination);
            }}
            t={t}
          />
        ) : null}
        {workspaceView === "dashboard" &&
          (!budgets.length || budgetLoadFailed) &&
          !isCreatingBudget && <TripShortcut />}
        {notice && !budgetLoadFailed ? (
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole={isError ? "alert" : undefined}
            style={isError ? styles.error : styles.notice}
          >
            {notice}
          </Text>
        ) : null}

        {!isCreatingBudget &&
        !editingBudgetId &&
        !budgetLoadFailed &&
        (workspaceView === "budgets" || workspaceView === "savings") ? (
          <SectionNavigation
            view={workspaceView}
            selectedMovement={tab}
            onSelect={(section) => {
              if (section === "budgets" || section === "savings") {
                setWorkspaceView(section);
              } else if (section === "invoices") {
                setInvoiceMonth("");
                setRequestedInvoices([]);
                setInvoiceListFailed(false);
                setWorkspaceView("invoices");
                void loadRequestedInvoices(invoiceYear, "");
              } else {
                setTab(section);
                setFieldErrors({});
                setWorkspaceView("movement");
              }
            }}
            t={t}
          />
        ) : null}

        {budgetLoadFailed ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>{t("budget.apiErrorTitle")}</Text>
            <Text style={styles.emptyDescription}>{notice}</Text>
            <ActionButton
              disabled={isLoading}
              label={t("common.retry")}
              onPress={() => void retryBudgetLoad()}
            />
          </View>
        ) : workspaceView === "budgets" &&
          !isCreatingBudget &&
          !editingBudgetId ? (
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
                      budget.id === selectedBudgetId &&
                        styles.budgetHubItemSelected,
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
                          {budgetAllocationSummaries[budget.id].items.map(
                            (item) => (
                              <Text
                                key={item.categoryId}
                                style={styles.budgetAllocationTag}
                              >
                                {item.name} ·{" "}
                                {percentageFormat.format(item.percentage)}%
                              </Text>
                            ),
                          )}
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
              <View
                style={[styles.emptyCard, isCompact && styles.emptyCardCompact]}
              >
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
              <ActionButton
                label={t("budget.new")}
                onPress={startCreatingBudget}
              />
            ) : null}
            {archivedBudgets.length ? (
              <View style={styles.archivedBudgetSection}>
                <Text style={styles.sectionTitle}>
                  {t("budget.archivedTitle")}
                </Text>
                {archivedBudgets
                  .slice(0, visibleArchivedBudgetCount)
                  .map((budget) => (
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
            ) : null}
            {selectedBudget?.budget_type === "SHARED" ? (
              <BudgetInvitations
                accessToken={accessToken}
                budgetId={selectedBudget.id}
              />
            ) : null}
          </View>
        ) : budgets.length > 0 && !isCreatingBudget && !editingBudgetId ? (
          <>
            <Text style={styles.sectionTitle}>{t("budget.select")}</Text>
            {isNative ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.rowWrap}>
                  {budgets.map((budget) => (
                    <Choice
                      key={budget.id}
                      label={budget.name}
                      selected={budget.id === selectedBudgetId}
                      onPress={() => selectBudget(budget.id)}
                    />
                  ))}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("budget.new")}
                    onPress={startCreatingBudget}
                    style={[styles.choice, styles.newBudgetChoice]}
                  >
                    <Text style={styles.choiceText}>＋</Text>
                  </Pressable>
                </View>
              </ScrollView>
            ) : (
              <View style={styles.rowWrap}>
                {budgets.map((budget) => (
                  <Choice
                    key={budget.id}
                    label={budget.name}
                    selected={budget.id === selectedBudgetId}
                    onPress={() => selectBudget(budget.id)}
                  />
                ))}
              </View>
            )}
            {selectedBudget ? (
              <Text style={styles.muted}>
                {selectedBudget.budget_type === "SHARED"
                  ? t("budget.shared")
                  : t("budget.personal")}{" "}
                · {selectedBudget.currency_code}
              </Text>
            ) : null}
            {!isNative && workspaceView === "dashboard" ? (
              <SecondaryActionButton
                label={t("budget.openList")}
                onPress={() => setWorkspaceView("budgets")}
              />
            ) : null}
            {!isCreatingBudget &&
            !editingBudgetId &&
            !budgetLoadFailed &&
            (workspaceView === "movement" || workspaceView === "invoices") ? (
              <SectionNavigation
                view={workspaceView}
                selectedMovement={tab}
                onSelect={(section) => {
                  if (section === "invoices") {
                    setInvoiceMonth("");
                    setRequestedInvoices([]);
                    setInvoiceListFailed(false);
                    setWorkspaceView("invoices");
                    void loadRequestedInvoices(invoiceYear, "");
                  } else if (
                    section === "income" ||
                    section === "expense" ||
                    section === "adjustment"
                  ) {
                    setTab(section);
                    setFieldErrors({});
                    setWorkspaceView("movement");
                  }
                }}
                t={t}
              />
            ) : null}
            {workspaceView !== "dashboard" ? (
              <View style={styles.detailHeader}>
                <Text style={styles.sectionTitle}>
                  {workspaceView === "statistics"
                    ? t("dashboard.statisticsTitle")
                    : workspaceView === "invoices"
                      ? t("movement.invoiceListTitle")
                      : workspaceView === "savings"
                        ? t("savings.title")
                        : t(`movement.${tab}`)}
                </Text>
                <Text style={styles.muted}>
                  {workspaceView === "invoices"
                    ? t("movement.invoiceListDescription")
                    : workspaceView === "savings"
                      ? t("savings.description")
                      : t("dashboard.detailDescription")}
                </Text>
              </View>
            ) : null}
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
            ) : workspaceView === "invoices" ? null : periods.length ? (
              <>
                <Text style={styles.sectionTitle}>{t("budget.period")}</Text>
                {workspaceView === "dashboard" ? (
                  <Text style={styles.muted}>
                    {periods.find((period) => period.id === selectedPeriodId)
                      ?.starts_on ?? ""}{" "}
                    –{" "}
                    {periods.find((period) => period.id === selectedPeriodId)
                      ?.ends_on ?? ""}
                  </Text>
                ) : (
                  <View style={styles.periodNavigation}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("common.previous")}
                      disabled={selectedPeriodIndex <= 0}
                      onPress={() =>
                        selectPeriod(
                          orderedPeriods[selectedPeriodIndex - 1]?.id ??
                            selectedPeriodId,
                        )
                      }
                      style={styles.periodNavigationButton}
                    >
                      <Text style={styles.periodNavigationArrow}>‹</Text>
                    </Pressable>
                    <Text style={styles.periodNavigationLabel}>
                      {selectedPeriod?.starts_on} – {selectedPeriod?.ends_on}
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
                          orderedPeriods[selectedPeriodIndex + 1]?.id ??
                            selectedPeriodId,
                        )
                      }
                      style={styles.periodNavigationButton}
                    >
                      <Text style={styles.periodNavigationArrow}>›</Text>
                    </Pressable>
                  </View>
                )}
              </>
            ) : (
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
            )}
            {!activeCategories.length &&
            workspaceView !== "invoices" &&
            workspaceView !== "savings" ? (
              <Text style={styles.muted}>{t("budget.noAllocation")}</Text>
            ) : null}
            {canRecordMovements ||
            workspaceView === "invoices" ||
            workspaceView === "savings" ? (
              <>
                {workspaceView === "dashboard" ? (
                  <>
                    <View
                      style={[
                        styles.summaryCards,
                        isCompact && styles.summaryCardsCompact,
                      ]}
                    >
                      <DashboardCard
                        label={t("dashboard.incomeCardTitle")}
                        value={
                          dashboardStatsReady
                            ? formatAmount.format(
                                currentMonthSummary?.income ?? 0,
                              )
                            : "—"
                        }
                        recent={currentMonthIncomes.slice(0, 2).map((item) => ({
                          label: t("movement.income"),
                          date: item.occurred_on,
                          amount: item.amount,
                        }))}
                        empty={t("dashboard.recentIncomeEmpty")}
                        format={formatAmount}
                        compact={isCompact}
                        onPress={() => {
                          setTab("income");
                          setWorkspaceView("movement");
                        }}
                      />
                      <DashboardCard
                        label={t("dashboard.expenseCardTitle")}
                        value={
                          dashboardStatsReady
                            ? formatAmount.format(
                                currentMonthSummary?.expense ?? 0,
                              )
                            : "—"
                        }
                        recent={currentMonthExpenses
                          .slice(0, 2)
                          .map((item) => ({
                            label: `${categories.find((category) => category.id === item.category_id)?.name ?? t("movement.expense")} · ${item.description ?? ""}`,
                            date: item.spent_on,
                            amount: -item.amount,
                          }))}
                        empty={t("dashboard.recentExpenseEmpty")}
                        format={formatAmount}
                        compact={isCompact}
                        onPress={() => {
                          setTab("expense");
                          setWorkspaceView("movement");
                        }}
                      />
                    </View>
                    <View style={styles.card}>
                      <Text style={styles.sectionTitle}>
                        {t("dashboard.periodBalances")}
                      </Text>
                      <Text style={styles.muted}>
                        {t("dashboard.periodLabel", {
                          start:
                            periods.find(
                              (period) => period.id === selectedPeriodId,
                            )?.starts_on ?? "",
                          end:
                            periods.find(
                              (period) => period.id === selectedPeriodId,
                            )?.ends_on ?? "",
                        })}
                      </Text>
                      <View style={styles.list}>
                        {categoryBalances
                          .slice(
                            0,
                            showAllDashboardCategories
                              ? categoryBalances.length
                              : 5,
                          )
                          .map((item) => (
                            <View key={item.category.id} style={styles.entry}>
                              <View style={styles.entryText}>
                                <Text style={styles.entryTitle}>
                                  {item.category.name}
                                  {activeAllocationPercentages.has(
                                    item.category.id,
                                  )
                                    ? ` · ${percentageFormat.format(activeAllocationPercentages.get(item.category.id) ?? 0)}%`
                                    : ""}
                                </Text>
                                <Text style={styles.muted}>
                                  {t("dashboard.allocated")}:{" "}
                                  {formatAmount.format(item.allocated)} ·{" "}
                                  {t("dashboard.spent")}:{" "}
                                  {formatAmount.format(item.spent)} ·{" "}
                                  {t("dashboard.adjusted")}:{" "}
                                  {formatAmount.format(item.adjusted)}
                                </Text>
                              </View>
                              <View style={styles.balanceValue}>
                                <Text style={styles.muted}>
                                  {t("dashboard.balance")}
                                </Text>
                                <Text style={styles.entryAmount}>
                                  {formatAmount.format(item.balance)}
                                </Text>
                              </View>
                            </View>
                          ))}
                      </View>
                      {categoryBalances.length > 5 ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{
                            expanded: showAllDashboardCategories,
                          }}
                          onPress={() =>
                            setShowAllDashboardCategories((current) => !current)
                          }
                          style={styles.inlineAction}
                        >
                          <Text style={styles.link}>
                            {showAllDashboardCategories
                              ? t("schedule.collapse")
                              : t("common.loadMore")}
                          </Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setTab("adjustment");
                          setWorkspaceView("movement");
                        }}
                        style={styles.inlineAction}
                      >
                        <Text style={styles.link}>
                          {t("movement.saveAdjustment")}
                        </Text>
                      </Pressable>
                    </View>
                    <View style={styles.statisticsPreview}>
                      <View style={styles.statisticsHeading}>
                        <View style={styles.entryText}>
                          <Text style={styles.sectionTitle}>
                            {t("dashboard.previewTitle")}
                          </Text>
                          <Text style={styles.muted}>
                            {t("dashboard.monthSummary", {
                              month: currentMonthLabel,
                            })}
                          </Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => setWorkspaceView("statistics")}
                          hitSlop={8}
                        >
                          <Text style={styles.link}>
                            {t("dashboard.viewStatistics")}
                          </Text>
                        </Pressable>
                      </View>
                      {dashboardStatsReady ? (
                        <View style={styles.monthSummaryRow}>
                          <StatisticsMetric
                            label={t("dashboard.remainingTitle")}
                            value={formatAmount.format(
                              currentMonthSummary?.remaining ?? 0,
                            )}
                          />
                        </View>
                      ) : annualLoadFailed ? (
                        <Text style={styles.muted}>—</Text>
                      ) : (
                        <Text style={styles.muted}>{t("common.loading")}</Text>
                      )}
                      {annualLoadFailed ? (
                        <InlineLoadFailure
                          message={t("dashboard.loadError")}
                          retryLabel={t("common.retry")}
                          onRetry={() => void loadAnnualSummary()}
                        />
                      ) : isLoadingAnnual ? (
                        <Text style={styles.muted}>{t("common.loading")}</Text>
                      ) : annualDataReady && annualHasActivity ? (
                        <AnnualBarChart months={annualMonths} />
                      ) : (
                        <Text style={styles.muted}>
                          {t("dashboard.noChartData")}
                        </Text>
                      )}
                    </View>
                    <View style={styles.dashboardShortcuts}>
                      <TripShortcut />
                      <DashboardShortcut
                        title={t("dashboard.invoiceCardTitle")}
                        description={t("dashboard.invoiceCardDescription")}
                        action={t("dashboard.openInvoices")}
                        onPress={() => {
                          const year = String(new Date().getFullYear());
                          setInvoiceYear(year);
                          setInvoiceMonth("");
                          setRequestedInvoices([]);
                          setInvoiceListFailed(false);
                          setWorkspaceView("invoices");
                          void loadRequestedInvoices(year, "");
                        }}
                      />
                    </View>
                    <View style={styles.card}>
                      <Text style={styles.sectionTitle}>
                        {t("savings.title")}
                      </Text>
                      {currentGoalPeriodId && currentGoalData?.failed ? (
                        <InlineLoadFailure
                          message={t("savings.estimateError")}
                          retryLabel={t("common.retry")}
                          onRetry={() =>
                            setDashboardGoalRetry((value) => value + 1)
                          }
                        />
                      ) : null}
                      {hasSavingsGoals &&
                      currentGoalPeriodId &&
                      !currentGoalData ? (
                        <Text style={styles.muted}>{t("common.loading")}</Text>
                      ) : null}
                      {!currentGoalPeriodId && savingsGoals.length > 0 ? (
                        <Text style={styles.muted}>
                          {t("savings.noCurrentPeriod")}
                        </Text>
                      ) : null}
                      <View style={styles.dashboardShortcuts}>
                        {savingsGoals.slice(0, 3).map((goal) => {
                          const confirmed = savingsProgressByGoal[goal.id] ?? 0;
                          const estimate =
                            currentGoalData &&
                            !currentGoalData.failed &&
                            (!goal.configuration_effective_on ||
                              goal.configuration_effective_on <=
                                new Date().toISOString().slice(0, 10))
                              ? estimateSavingsContribution(
                                  currentGoalData.remaining,
                                  currentGoalData.reserved,
                                  goal.automatic_percentage,
                                  goal.target_amount,
                                  confirmed,
                                )
                              : null;
                          return (
                            <SavingsGoalCard
                              key={goal.id}
                              goal={goal}
                              confirmed={confirmed}
                              estimate={estimate}
                              periodEnd={
                                currentGoalData && !currentGoalData.failed
                                  ? currentGoalPeriod?.ends_on
                                  : undefined
                              }
                              formatAmount={formatAmount}
                              onPress={() => {
                                setSelectedSavingsGoalId(goal.id);
                                setWorkspaceView("savings");
                              }}
                            />
                          );
                        })}
                      </View>
                      {!savingsGoals.length ? (
                        <Text style={styles.muted}>{t("savings.noGoals")}</Text>
                      ) : null}
                      <SecondaryActionButton
                        label={t("savings.openGoals", {
                          count: savingsGoals.length,
                        })}
                        onPress={() => {
                          setSelectedSavingsGoalId("");
                          setWorkspaceView("savings");
                        }}
                      />
                    </View>
                  </>
                ) : null}
                {workspaceView === "savings" && selectedSavingsGoal ? (
                  <View style={styles.card}>
                    <SavingsGoalCard
                      goal={selectedSavingsGoal}
                      confirmed={
                        savingsProgressByGoal[selectedSavingsGoal.id] ?? 0
                      }
                      estimate={null}
                      formatAmount={formatAmount}
                    />
                    <SecondaryActionButton
                      label={t("savings.allGoals")}
                      onPress={() => setSelectedSavingsGoalId("")}
                    />
                    <Text style={styles.muted}>
                      {t("savings.changesNextPeriod")}
                    </Text>
                    <SecondaryActionButton
                      label={t("savings.editGoal")}
                      onPress={() => editSavingsGoal(selectedSavingsGoal)}
                    />
                    {confirmSavingsArchive ? (
                      <View>
                        <Text>{t("savings.archiveConfirm")}</Text>
                        <ActionButton
                          disabled={isSaving}
                          label={t("savings.archiveGoal")}
                          onPress={() =>
                            void changeSavingsGoalArchive(
                              selectedSavingsGoal.id,
                              true,
                            )
                          }
                        />
                        <SecondaryActionButton
                          label={t("common.cancel")}
                          onPress={() => setConfirmSavingsArchive(false)}
                        />
                      </View>
                    ) : (
                      <SecondaryActionButton
                        label={t("savings.archiveGoal")}
                        onPress={() => setConfirmSavingsArchive(true)}
                      />
                    )}
                    {notice ? (
                      <Text style={isError ? styles.error : styles.muted}>
                        {notice}
                      </Text>
                    ) : null}
                    <SavingsGoalHistory
                      key={selectedBudgetId + ":" + selectedSavingsGoal.id}
                      accessToken={accessToken}
                      budgetId={selectedBudgetId}
                      goalId={selectedSavingsGoal.id}
                      periods={periods}
                      formatAmount={formatAmount}
                    />
                  </View>
                ) : null}
                {workspaceView === "savings" && !selectedSavingsGoal ? (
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
                        {t(
                          editingSavingsGoalId
                            ? "savings.editGoal"
                            : "savings.createGoal",
                        )}
                      </Text>
                      <Text style={styles.link}>
                        {showSavingsGoalForm
                          ? t("schedule.collapse")
                          : t("schedule.expand")}
                      </Text>
                    </Pressable>
                    {showSavingsGoalForm ? (
                      <>
                        <Text style={styles.label}>
                          {t("savings.goalName")}
                        </Text>
                        <TextInput
                          accessibilityLabel={t("savings.goalName")}
                          value={savingsGoalName}
                          onChangeText={(value) => {
                            setSavingsGoalName(value);
                            clearFieldError("savingsGoalName");
                          }}
                          maxLength={120}
                          style={[
                            styles.input,
                            fieldErrors.savingsGoalName && styles.inputInvalid,
                          ]}
                        />
                        <FieldError message={fieldErrors.savingsGoalName} />
                        <Text style={styles.label}>
                          {t("savings.targetAmountOptional")}
                        </Text>
                        <TextInput
                          accessibilityLabel={t("savings.targetAmount")}
                          value={savingsGoalTarget}
                          onChangeText={(value) => {
                            setSavingsGoalTarget(value);
                            clearFieldError("savingsGoalTarget");
                          }}
                          keyboardType="decimal-pad"
                          style={[
                            styles.input,
                            fieldErrors.savingsGoalTarget &&
                              styles.inputInvalid,
                          ]}
                        />
                        <FieldError message={fieldErrors.savingsGoalTarget} />
                        <Text style={styles.label}>
                          {t("savings.targetDateOptional")}
                        </Text>
                        <DateInput
                          accessibilityLabel={t("savings.targetDateOptional")}
                          value={savingsGoalTargetDate}
                          onChangeText={(value) => {
                            setSavingsGoalTargetDate(value);
                            clearFieldError("savingsGoalTargetDate");
                          }}
                          style={[
                            styles.input,
                            fieldErrors.savingsGoalTargetDate &&
                              styles.inputInvalid,
                          ]}
                        />
                        <FieldError
                          message={fieldErrors.savingsGoalTargetDate}
                        />
                        <Text style={styles.label}>
                          {t("savings.automaticPercentageRequired")}
                        </Text>
                        <TextInput
                          accessibilityLabel={t(
                            "savings.automaticPercentageOptional",
                          )}
                          value={savingsGoalAutoPercent}
                          onChangeText={(value) => {
                            setSavingsGoalAutoPercent(value);
                            clearFieldError("savingsGoalAutoPercent");
                          }}
                          keyboardType="decimal-pad"
                          style={[
                            styles.input,
                            fieldErrors.savingsGoalAutoPercent &&
                              styles.inputInvalid,
                          ]}
                        />
                        <FieldError
                          message={fieldErrors.savingsGoalAutoPercent}
                        />
                        <Text style={styles.muted}>
                          {t("savings.automaticHelp")}
                        </Text>
                        <ActionButton
                          disabled={isSaving}
                          label={
                            isSaving
                              ? t("common.saving")
                              : t(
                                  editingSavingsGoalId
                                    ? "common.save"
                                    : "savings.createGoal",
                                )
                          }
                          onPress={() => void submitSavingsGoal()}
                        />
                        {editingSavingsGoalId ? (
                          <SecondaryActionButton
                            label={t("common.cancel")}
                            onPress={cancelSavingsGoalEdit}
                          />
                        ) : null}
                      </>
                    ) : null}
                    {notice ? (
                      <Text
                        accessibilityLiveRegion="polite"
                        accessibilityRole={isError ? "alert" : undefined}
                        style={isError ? styles.error : styles.muted}
                      >
                        {notice}
                      </Text>
                    ) : null}
                    <Text style={styles.sectionTitle}>
                      {t("savings.reserveTitle")}
                    </Text>
                    <Text style={styles.muted}>
                      {t("savings.availableToReserve", {
                        amount: formatAmount.format(availableToReserve),
                      })}
                    </Text>
                    {savingsGoals
                      .slice(0, visibleSavingsGoalCount)
                      .map((goal) => {
                        const saved = savingsProgressByGoal[goal.id] ?? 0;
                        return (
                          <View key={goal.id} style={styles.entry}>
                            <View style={styles.entryText}>
                              <Pressable
                                accessibilityRole="button"
                                onPress={() =>
                                  setSelectedSavingsGoalId(goal.id)
                                }
                              >
                                <Text style={styles.entryTitle}>
                                  {goal.name} ›
                                </Text>
                              </Pressable>
                              <Text style={styles.muted}>
                                {goal.target_amount === null
                                  ? t("savings.goalProgressOpen", {
                                      saved: formatAmount.format(saved),
                                    })
                                  : t("savings.goalProgress", {
                                      saved: formatAmount.format(saved),
                                      target: formatAmount.format(
                                        goal.target_amount,
                                      ),
                                    })}
                              </Text>
                              {goal.automatic_percentage !== null ? (
                                <Text style={styles.muted}>
                                  {t("savings.automaticPercentage", {
                                    percent: percentageFormat.format(
                                      goal.automatic_percentage,
                                    ),
                                  })}
                                </Text>
                              ) : null}
                              {savingsReservationGoalId === goal.id ? (
                                <>
                                  <Pressable
                                    accessibilityRole="button"
                                    onPress={() =>
                                      setSavingsReservationGoalId("")
                                    }
                                    style={styles.inlineAction}
                                  >
                                    <Text style={styles.link}>
                                      {t("common.cancel")}
                                    </Text>
                                  </Pressable>
                                  <TextInput
                                    accessibilityLabel={t(
                                      "savings.reservationAmount",
                                    )}
                                    value={savingsReservationAmount}
                                    onChangeText={(value) => {
                                      setSavingsReservationAmount(value);
                                      clearFieldError(
                                        "savingsReservationAmount",
                                      );
                                    }}
                                    keyboardType="decimal-pad"
                                    placeholder={t("savings.reservationAmount")}
                                    style={[
                                      styles.input,
                                      fieldErrors.savingsReservationAmount &&
                                        styles.inputInvalid,
                                    ]}
                                  />
                                  <FieldError
                                    message={
                                      fieldErrors.savingsReservationAmount
                                    }
                                  />
                                  <ActionButton
                                    disabled={isSaving}
                                    label={t("savings.reserveAction")}
                                    onPress={() =>
                                      void submitSavingsReservation()
                                    }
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
                                  <Text style={styles.link}>
                                    {t("savings.reserveAction")}
                                  </Text>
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
                          setVisibleSavingsGoalCount(
                            (current) => current + initialListLimit,
                          )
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
                          onPress={() =>
                            setShowArchivedSavingsGoals((value) => !value)
                          }
                        />
                        {showArchivedSavingsGoals
                          ? archivedSavingsGoals.map((goal) => (
                              <View key={goal.id} style={styles.entry}>
                                <Text style={styles.entryTitle}>
                                  {goal.name}
                                </Text>
                                <SecondaryActionButton
                                  label={t("savings.restoreGoal")}
                                  onPress={() =>
                                    void changeSavingsGoalArchive(
                                      goal.id,
                                      false,
                                    )
                                  }
                                />
                              </View>
                            ))
                          : null}
                      </View>
                    ) : null}
                    <Text style={styles.sectionTitle}>
                      {t("savings.reservationsTitle")}
                    </Text>
                    {selectedPeriodReservations.map((reservation) => (
                      <View key={reservation.id} style={styles.entry}>
                        <Text style={styles.entryTitle}>
                          {savingsGoals.find(
                            (goal) => goal.id === reservation.goal_id,
                          )?.name ?? t("savings.title")}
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
                          {isLoadingMore
                            ? t("common.loading")
                            : t("common.loadMore")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                {workspaceView === "movement" ? (
                  <>
                    {tab === "income" ? (
                      <>
                        <View style={styles.card}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{
                              expanded: showIncomeSchedules,
                            }}
                            onPress={() =>
                              setShowIncomeSchedules((current) => !current)
                            }
                            style={styles.scheduleHeader}
                          >
                            <Text style={styles.sectionTitle}>
                              {t("schedule.title")}
                            </Text>
                            <Text style={styles.link}>
                              {t(
                                showIncomeSchedules
                                  ? "schedule.collapse"
                                  : "schedule.expand",
                              )}
                            </Text>
                          </Pressable>
                          {showIncomeSchedules ? (
                            <>
                              <Text style={styles.muted}>
                                {t("schedule.description")}
                              </Text>
                              {incomeSchedules.length ? (
                                <View style={styles.scheduleList}>
                                  {incomeSchedules.map((schedule) => {
                                    const pending =
                                      schedule.status === "ACTIVE" &&
                                      schedule.next_occurrence_on <= today();
                                    return (
                                      <View
                                        key={schedule.id}
                                        style={styles.scheduleItem}
                                      >
                                        <View style={styles.entryText}>
                                          <Text style={styles.entryTitle}>
                                            {formatAmount.format(
                                              schedule.amount,
                                            )}{" "}
                                            ·{" "}
                                            {t(
                                              `schedule.frequencies.${schedule.frequency}`,
                                            )}
                                          </Text>
                                          <Text style={styles.muted}>
                                            {t(
                                              `schedule.statuses.${schedule.status}`,
                                            )}{" "}
                                            · {t("schedule.nextDate")}:{" "}
                                            {schedule.next_occurrence_on}
                                          </Text>
                                          {schedule.description ? (
                                            <Text style={styles.muted}>
                                              {schedule.description}
                                            </Text>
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
                                              void setIncomeScheduleStatus(
                                                schedule,
                                                "PAUSED",
                                              )
                                            }
                                          >
                                            <Text style={styles.link}>
                                              {t("schedule.pause")}
                                            </Text>
                                          </Pressable>
                                        ) : schedule.status === "PAUSED" ? (
                                          <Pressable
                                            accessibilityRole="button"
                                            disabled={isSaving}
                                            onPress={() =>
                                              void setIncomeScheduleStatus(
                                                schedule,
                                                "ACTIVE",
                                              )
                                            }
                                          >
                                            <Text style={styles.link}>
                                              {t("schedule.resume")}
                                            </Text>
                                          </Pressable>
                                        ) : null}
                                        {schedule.status === "ACTIVE" ||
                                        schedule.status === "PAUSED" ? (
                                          <Pressable
                                            accessibilityRole="button"
                                            disabled={isSaving}
                                            onPress={() =>
                                              void setIncomeScheduleStatus(
                                                schedule,
                                                "CANCELLED",
                                              )
                                            }
                                          >
                                            <Text style={styles.link}>
                                              {t("schedule.cancel")}
                                            </Text>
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
                                    {isLoadingMore
                                      ? t("common.loading")
                                      : t("common.loadMore")}
                                  </Text>
                                </Pressable>
                              ) : null}
                            </>
                          ) : null}
                        </View>
                      </>
                    ) : null}
                    <View style={styles.card}>
                      <Text style={styles.sectionTitle}>
                        {t(
                          tab === "income"
                            ? "movement.saveIncome"
                            : tab === "expense"
                              ? "movement.saveExpense"
                              : "movement.saveAdjustment",
                        )}
                      </Text>
                      {tab === "expense" &&
                      selectedBudget?.currency_code === "EUR" ? (
                        <ReceiptScanner
                          key={selectedBudgetId}
                          disabled={isSaving}
                          onReceipt={fillFromReceipt}
                        />
                      ) : null}
                      {tab === "income" ? (
                        <>
                          <View style={styles.rowWrap}>
                            <Choice
                              label={t("schedule.single")}
                              selected={!incomeRecurring}
                              onPress={() => setIncomeRecurring(false)}
                            />
                            <Choice
                              label={t("schedule.recurring")}
                              selected={incomeRecurring}
                              onPress={() => setIncomeRecurring(true)}
                            />
                          </View>
                          <Text style={styles.muted}>
                            {incomeRecurring
                              ? t("schedule.recurringDescription")
                              : t("movement.activeAllocation")}
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text style={styles.label}>
                            {t("movement.category")}
                          </Text>
                          <View style={styles.rowWrap}>
                            {activeCategories.map((category) => (
                              <Choice
                                key={category.id}
                                label={category.name}
                                selected={movementCategoryId === category.id}
                                onPress={() => {
                                  setMovementCategoryId(category.id);
                                  setMovementLabelId("");
                                  clearFieldError("movementCategory");
                                }}
                              />
                            ))}
                          </View>
                          <FieldError message={fieldErrors.movementCategory} />
                          {tab === "expense" ? (
                            <>
                              <Text style={styles.label}>
                                {t("movement.label")}
                              </Text>
                              <View style={styles.rowWrap}>
                                {(
                                  expenseLabelsByCategory[movementCategoryId] ??
                                  []
                                ).map((label) => (
                                  <Choice
                                    key={label.id}
                                    label={label.name}
                                    selected={movementLabelId === label.id}
                                    onPress={() => {
                                      setMovementLabelId(label.id);
                                      clearFieldError("movementLabel");
                                    }}
                                  />
                                ))}
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() =>
                                    setIsAddingExpenseLabel(
                                      (current) => !current,
                                    )
                                  }
                                >
                                  <Text style={styles.link}>
                                    {t("movement.addLabel")}
                                  </Text>
                                </Pressable>
                              </View>
                              <FieldError message={fieldErrors.movementLabel} />
                              {isAddingExpenseLabel ? (
                                <View>
                                  <TextInput
                                    accessibilityLabel={t("movement.newLabel")}
                                    maxLength={80}
                                    onChangeText={(value) => {
                                      setNewExpenseLabelName(value);
                                      clearFieldError("newExpenseLabel");
                                    }}
                                    placeholder={t(
                                      "movement.newLabelPlaceholder",
                                    )}
                                    style={[
                                      styles.input,
                                      fieldErrors.newExpenseLabel &&
                                        styles.inputInvalid,
                                    ]}
                                    value={newExpenseLabelName}
                                  />
                                  <FieldError
                                    message={fieldErrors.newExpenseLabel}
                                  />
                                  <Pressable
                                    accessibilityRole="button"
                                    disabled={isSaving}
                                    onPress={() => void addExpenseLabel()}
                                  >
                                    <Text style={styles.link}>
                                      {t("movement.saveLabel")}
                                    </Text>
                                  </Pressable>
                                </View>
                              ) : null}
                            </>
                          ) : null}
                        </>
                      )}
                      <Text style={styles.label}>
                        {tab === "income"
                          ? t("movement.incomeAmount")
                          : tab === "expense"
                            ? t("movement.expenseAmount")
                            : t("movement.amount")}
                      </Text>
                      <TextInput
                        accessibilityLabel={t("movement.amount")}
                        keyboardType="decimal-pad"
                        onChangeText={(value) => {
                          setAmount(value);
                          clearFieldError("movementAmount");
                        }}
                        placeholder="0,00"
                        style={[
                          styles.input,
                          fieldErrors.movementAmount && styles.inputInvalid,
                        ]}
                        value={amount}
                      />
                      <FieldError message={fieldErrors.movementAmount} />
                      <Text style={styles.label}>
                        {tab === "income" && incomeRecurring
                          ? t("schedule.startDate")
                          : t("movement.date")}
                      </Text>
                      <DateInput
                        accessibilityLabel={
                          tab === "income" && incomeRecurring
                            ? t("schedule.startDate")
                            : t("movement.date")
                        }
                        onChangeText={(value) => {
                          setMovementDateInput({ key: movementDateKey, value });
                          clearFieldError("movementDate");
                          clearFieldError("scheduleEndDate");
                        }}
                        style={[
                          styles.input,
                          fieldErrors.movementDate && styles.inputInvalid,
                        ]}
                        value={movementDate}
                      />
                      <FieldError message={fieldErrors.movementDate} />
                      {tab === "income" ? (
                        <>
                          <Text style={styles.label}>
                            {t("movement.incomeDescription")}
                          </Text>
                          <TextInput
                            accessibilityLabel={t("movement.incomeDescription")}
                            maxLength={500}
                            onChangeText={setIncomeDescription}
                            placeholder={t(
                              "movement.incomeDescriptionPlaceholder",
                            )}
                            style={styles.input}
                            value={incomeDescription}
                          />
                        </>
                      ) : null}
                      {tab === "income" && incomeRecurring ? (
                        <>
                          <Text style={styles.label}>
                            {t("schedule.frequency")}
                          </Text>
                          <View style={styles.rowWrap}>
                            {(
                              ["WEEKLY", "FORTNIGHTLY", "MONTHLY"] as const
                            ).map((frequency) => (
                              <Choice
                                key={frequency}
                                label={t(`schedule.frequencies.${frequency}`)}
                                selected={scheduleFrequency === frequency}
                                onPress={() => setScheduleFrequency(frequency)}
                              />
                            ))}
                          </View>
                          {scheduleFrequency === "MONTHLY" ? (
                            <>
                              <Text style={styles.label}>
                                {t("schedule.shortMonths")}
                              </Text>
                              <Text style={styles.muted}>
                                {t("schedule.shortMonthDescription")}
                              </Text>
                              <View style={styles.rowWrap}>
                                {(["LAST_DAY", "SKIP"] as const).map(
                                  (behavior) => (
                                    <Choice
                                      key={behavior}
                                      label={t(
                                        `schedule.shortMonthBehaviors.${behavior}`,
                                      )}
                                      selected={shortMonthBehavior === behavior}
                                      onPress={() =>
                                        setShortMonthBehavior(behavior)
                                      }
                                    />
                                  ),
                                )}
                              </View>
                            </>
                          ) : null}
                          <Text style={styles.label}>
                            {t("schedule.endDateOptional")}
                          </Text>
                          {scheduleEndDate ? (
                            <DateInput
                              accessibilityLabel={t("schedule.endDateOptional")}
                              onChangeText={(value) => {
                                setScheduleEndDate(value);
                                clearFieldError("scheduleEndDate");
                              }}
                              style={[
                                styles.input,
                                fieldErrors.scheduleEndDate &&
                                  styles.inputInvalid,
                              ]}
                              value={scheduleEndDate}
                            />
                          ) : (
                            <Choice
                              label={t("schedule.selectEndDate")}
                              selected={false}
                              onPress={() => setScheduleEndDate(today())}
                            />
                          )}
                          <Choice
                            label={t("schedule.noEndDate")}
                            selected={!scheduleEndDate}
                            onPress={() => setScheduleEndDate("")}
                          />
                          <FieldError message={fieldErrors.scheduleEndDate} />
                        </>
                      ) : null}
                      {tab === "expense" ? (
                        <>
                          <Text style={styles.label}>
                            {t("movement.description")}
                          </Text>
                          <TextInput
                            accessibilityLabel={t("movement.description")}
                            maxLength={500}
                            onChangeText={setDescription}
                            placeholder={t("movement.descriptionPlaceholder")}
                            style={styles.input}
                            value={description}
                          />
                          <Text style={styles.label}>
                            {t("movement.invoiceStatus")}
                          </Text>
                          <View style={styles.rowWrap}>
                            <Choice
                              label={t("movement.invoiceNotRequested")}
                              selected={invoiceStatus === "NOT_REQUESTED"}
                              onPress={() => {
                                setInvoiceStatus("NOT_REQUESTED");
                                setSupplierNipc("");
                                setFieldErrors((current) => {
                                  const next = { ...current };
                                  delete next.supplierNipc;
                                  return next;
                                });
                              }}
                            />
                            <Choice
                              label={t("movement.invoiceRequested")}
                              selected={invoiceStatus === "REQUESTED"}
                              onPress={() => setInvoiceStatus("REQUESTED")}
                            />
                          </View>
                          <Text style={styles.muted}>
                            {t("movement.invoiceRequestedHelp")}
                          </Text>
                          {invoiceStatus === "REQUESTED" ? (
                            <>
                              <Text style={styles.label}>
                                {t("movement.supplierNipc")}
                              </Text>
                              <TextInput
                                accessibilityLabel={t("movement.supplierNipc")}
                                keyboardType="number-pad"
                                maxLength={9}
                                onChangeText={(value) => {
                                  setSupplierNipc(
                                    value.replace(/[^0-9]/g, "").slice(0, 9),
                                  );
                                  clearFieldError("supplierNipc");
                                }}
                                placeholder={t(
                                  "movement.supplierNipcPlaceholder",
                                )}
                                style={[
                                  styles.input,
                                  fieldErrors.supplierNipc &&
                                    styles.inputInvalid,
                                ]}
                                value={supplierNipc}
                              />
                              <FieldError message={fieldErrors.supplierNipc} />
                            </>
                          ) : null}
                        </>
                      ) : null}
                      {tab === "adjustment" ? (
                        <>
                          <Text style={styles.label}>
                            {t("movement.adjustmentSign")}
                          </Text>
                          <View style={styles.rowWrap}>
                            <Choice
                              label={t("movement.positiveAdjustment")}
                              selected={adjustmentSign === 1}
                              onPress={() => setAdjustmentSign(1)}
                            />
                            <Choice
                              label={t("movement.negativeAdjustment")}
                              selected={adjustmentSign === -1}
                              onPress={() => setAdjustmentSign(-1)}
                            />
                          </View>
                          <Text style={styles.label}>
                            {t("movement.reason")}
                          </Text>
                          <TextInput
                            accessibilityLabel={t("movement.reason")}
                            maxLength={500}
                            onChangeText={(value) => {
                              setReason(value);
                              clearFieldError("movementReason");
                            }}
                            placeholder={t("movement.reasonPlaceholder")}
                            style={[
                              styles.input,
                              fieldErrors.movementReason && styles.inputInvalid,
                            ]}
                            value={reason}
                          />
                          <FieldError message={fieldErrors.movementReason} />
                        </>
                      ) : null}
                      <ActionButton
                        disabled={isSaving}
                        label={
                          isSaving
                            ? t("common.saving")
                            : tab === "income" && incomeRecurring
                              ? t("schedule.create")
                              : t("common.save")
                        }
                        onPress={submitMovement}
                      />
                    </View>
                    <Text style={styles.sectionTitle}>
                      {t("movement.recent")}
                    </Text>
                    {tab === "income" ? (
                      incomes.length ? (
                        <View style={styles.list}>
                          {incomes.map((income) => {
                            const corrections = incomeCorrections.filter(
                              (item) => item.income_entry_id === income.id,
                            );
                            return (
                              <View key={income.id} style={styles.incomeRecord}>
                                <View style={styles.entry}>
                                  <View style={styles.entryText}>
                                    <Text style={styles.entryTitle}>
                                      {t("movement.income")}
                                    </Text>
                                    <Text style={styles.muted}>
                                      {income.occurred_on}
                                    </Text>
                                    {income.description ? (
                                      <Text style={styles.muted}>
                                        {income.description}
                                      </Text>
                                    ) : null}
                                  </View>
                                  <Text style={styles.entryAmount}>
                                    {formatAmount.format(income.amount)}
                                  </Text>
                                </View>
                                {corrections.map((correction) => (
                                  <View
                                    key={correction.id}
                                    style={styles.incomeCorrectionEntry}
                                  >
                                    <Text style={styles.muted}>
                                      {t("movement.incomeCorrectionLabel")}:{" "}
                                      {formatAmount.format(
                                        correction.amount_delta,
                                      )}
                                    </Text>
                                    <Text style={styles.muted}>
                                      {correction.reason}
                                    </Text>
                                  </View>
                                ))}
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() => {
                                    setCorrectionEntryId(income.id);
                                    setCorrectionAmount("");
                                    setCorrectionReason("");
                                    setCorrectionSign(1);
                                    setCorrectionDate(today());
                                    setFieldErrors({});
                                  }}
                                >
                                  <Text style={styles.link}>
                                    {t("movement.correctIncome")}
                                  </Text>
                                </Pressable>
                                {correctionEntryId === income.id ? (
                                  <View style={styles.correctionForm}>
                                    <CancelActionButton
                                      label={t("common.cancel")}
                                      onPress={() => setCorrectionEntryId(null)}
                                    />
                                    <View style={styles.rowWrap}>
                                      <Choice
                                        label={t("movement.addToIncome")}
                                        selected={correctionSign === 1}
                                        onPress={() => setCorrectionSign(1)}
                                      />
                                      <Choice
                                        label={t("movement.removeFromIncome")}
                                        selected={correctionSign === -1}
                                        onPress={() => setCorrectionSign(-1)}
                                      />
                                    </View>
                                    <Text style={styles.label}>
                                      {t("movement.correctionAmount")}
                                    </Text>
                                    <TextInput
                                      accessibilityLabel={t(
                                        "movement.correctionAmount",
                                      )}
                                      keyboardType="decimal-pad"
                                      onChangeText={(value) => {
                                        setCorrectionAmount(value);
                                        clearFieldError(
                                          "incomeCorrectionAmount",
                                        );
                                      }}
                                      placeholder="0,00"
                                      style={[
                                        styles.input,
                                        fieldErrors.incomeCorrectionAmount &&
                                          styles.inputInvalid,
                                      ]}
                                      value={correctionAmount}
                                    />
                                    <FieldError
                                      message={
                                        fieldErrors.incomeCorrectionAmount
                                      }
                                    />
                                    <Text style={styles.label}>
                                      {t("movement.correctionDate")}
                                    </Text>
                                    <Text style={styles.muted}>
                                      {t("movement.correctionDateDescription")}
                                    </Text>
                                    <DateInput
                                      accessibilityLabel={t(
                                        "movement.correctionDate",
                                      )}
                                      onChangeText={(value) => {
                                        setCorrectionDate(value);
                                        clearFieldError("incomeCorrectionDate");
                                      }}
                                      style={[
                                        styles.input,
                                        fieldErrors.incomeCorrectionDate &&
                                          styles.inputInvalid,
                                      ]}
                                      value={correctionDate}
                                    />
                                    <FieldError
                                      message={fieldErrors.incomeCorrectionDate}
                                    />
                                    <Text style={styles.label}>
                                      {t("movement.correctionDescription")}
                                    </Text>
                                    <Text style={styles.muted}>
                                      {t("movement.correctionDescriptionHelp")}
                                    </Text>
                                    <TextInput
                                      accessibilityLabel={t(
                                        "movement.correctionDescription",
                                      )}
                                      maxLength={500}
                                      onChangeText={(value) => {
                                        setCorrectionReason(value);
                                        clearFieldError(
                                          "incomeCorrectionReason",
                                        );
                                      }}
                                      placeholder={t(
                                        "movement.correctionDescriptionPlaceholder",
                                      )}
                                      style={[
                                        styles.input,
                                        fieldErrors.incomeCorrectionReason &&
                                          styles.inputInvalid,
                                      ]}
                                      value={correctionReason}
                                    />
                                    <FieldError
                                      message={
                                        fieldErrors.incomeCorrectionReason
                                      }
                                    />
                                    <ActionButton
                                      disabled={isSaving}
                                      label={
                                        isSaving
                                          ? t("common.saving")
                                          : t("movement.saveIncomeCorrection")
                                      }
                                      onPress={() =>
                                        void submitIncomeCorrection(income)
                                      }
                                    />
                                  </View>
                                ) : null}
                              </View>
                            );
                          })}
                        </View>
                      ) : (
                        <Text style={styles.muted}>
                          {t("movement.incomeEmpty")}
                        </Text>
                      )
                    ) : tab === "expense" ? (
                      expenses.length ? (
                        <View style={styles.list}>
                          {expenses.map((item) => (
                            <View key={item.id} style={styles.entry}>
                              <View style={styles.entryText}>
                                <Text style={styles.entryTitle}>
                                  {categories.find(
                                    (category) =>
                                      category.id === item.category_id,
                                  )?.name ?? t("movement.expense")}{" "}
                                  ·{" "}
                                  {item.label?.name ??
                                    t("movement.unclassifiedLabel")}
                                </Text>
                                <Text style={styles.muted}>
                                  {item.spent_on}
                                  {item.description
                                    ? ` · ${item.description}`
                                    : ""}
                                </Text>
                                <Text style={styles.muted}>
                                  {item.invoice_status === "REQUESTED" ? (
                                    <>
                                      {t("movement.invoiceRequestedValue")} ·{" "}
                                      {t("movement.supplierNipc")}:{" "}
                                      {item.supplier_nipc}
                                    </>
                                  ) : (
                                    t("movement.invoiceNotRequestedValue")
                                  )}
                                </Text>
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() =>
                                    setReclassifyingExpenseId((current) =>
                                      current === item.id ? null : item.id,
                                    )
                                  }
                                >
                                  <Text style={styles.link}>
                                    {t("movement.changeLabel")}
                                  </Text>
                                </Pressable>
                                {reclassifyingExpenseId === item.id ? (
                                  <View style={styles.rowWrap}>
                                    {(
                                      expenseLabelsByCategory[
                                        item.category_id
                                      ] ?? []
                                    ).map((label) => (
                                      <Choice
                                        key={label.id}
                                        label={label.name}
                                        selected={item.label_id === label.id}
                                        onPress={() =>
                                          void reclassifyExpense(item, label.id)
                                        }
                                      />
                                    ))}
                                  </View>
                                ) : null}
                              </View>
                              <Text style={styles.entryAmount}>
                                {formatAmount.format(-item.amount)}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : (
                        <Text style={styles.muted}>
                          {t("movement.expenseEmpty")}
                        </Text>
                      )
                    ) : (
                      <EntryList
                        empty={t(`movement.${tab}Empty`)}
                        items={adjustments.map((item) => ({
                          label: `${categories.find((category) => category.id === item.category_id)?.name ?? t("movement.adjustment")} · ${item.reason}`,
                          date: item.occurred_on,
                          amount: item.amount_delta,
                        }))}
                        format={formatAmount}
                      />
                    )}
                    {hasMoreMovements[tab] ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isLoadingMore}
                        onPress={() => void loadMoreMovements()}
                        style={styles.loadMoreButton}
                      >
                        <Text style={styles.link}>
                          {isLoadingMore
                            ? t("common.loading")
                            : t("common.loadMore")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </>
                ) : null}
                {workspaceView === "invoices" ? (
                  <View style={styles.card}>
                    <Text style={styles.label}>
                      {t("movement.invoiceYear")}
                    </Text>
                    <TextInput
                      accessibilityLabel={t("movement.invoiceYear")}
                      keyboardType="number-pad"
                      maxLength={4}
                      onChangeText={(value) => {
                        setInvoiceYear(value);
                        setFieldErrors((current) => {
                          const next = { ...current };
                          delete next.invoiceYear;
                          return next;
                        });
                      }}
                      style={[
                        styles.input,
                        fieldErrors.invoiceYear && styles.inputInvalid,
                      ]}
                      value={invoiceYear}
                    />
                    <FieldError message={fieldErrors.invoiceYear} />
                    <Text style={styles.label}>
                      {t("movement.invoiceMonth")}
                    </Text>
                    <TextInput
                      accessibilityLabel={t("movement.invoiceMonth")}
                      keyboardType="number-pad"
                      maxLength={2}
                      onChangeText={(value) => {
                        setInvoiceMonth(value.replace(/[^0-9]/g, ""));
                        setFieldErrors((current) => {
                          const next = { ...current };
                          delete next.invoiceMonth;
                          return next;
                        });
                      }}
                      style={[
                        styles.input,
                        fieldErrors.invoiceMonth && styles.inputInvalid,
                      ]}
                      value={invoiceMonth}
                      placeholder={t("movement.invoiceMonthPlaceholder")}
                    />
                    <FieldError message={fieldErrors.invoiceMonth} />
                    <Text style={styles.muted}>
                      {t("movement.invoiceMonthHelp")}
                    </Text>
                    <ActionButton
                      disabled={isLoadingInvoices}
                      label={
                        isLoadingInvoices
                          ? t("common.loading")
                          : t("movement.loadInvoices")
                      }
                      onPress={() => void loadRequestedInvoices()}
                    />
                    {invoiceListFailed ? (
                      <Text accessibilityRole="alert" style={styles.error}>
                        {t("movement.invoiceListLoadError")}
                      </Text>
                    ) : isLoadingInvoices ? (
                      <Text style={styles.muted}>{t("common.loading")}</Text>
                    ) : requestedInvoices.length ? (
                      <View style={styles.list}>
                        {requestedInvoices.map((item) => (
                          <View key={item.id} style={styles.entry}>
                            <View style={styles.entryText}>
                              <Text style={styles.entryTitle}>
                                {categories.find(
                                  (category) =>
                                    category.id === item.category_id,
                                )?.name ?? t("movement.expense")}{" "}
                                ·{" "}
                                {item.label?.name ??
                                  t("movement.unclassifiedLabel")}
                              </Text>
                              <Text style={styles.muted}>
                                {[item.spent_on, item.description]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </Text>
                              <Text style={styles.muted}>
                                {t("movement.supplierNipc")}:{" "}
                                {item.supplier_nipc}
                              </Text>
                            </View>
                            <Text style={styles.entryAmount}>
                              {formatAmount.format(-item.amount)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text style={styles.muted}>
                        {t("movement.invoiceListEmpty")}
                      </Text>
                    )}
                    {hasMoreInvoices ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isLoadingMore}
                        onPress={() => void loadMoreInvoices()}
                        style={styles.loadMoreButton}
                      >
                        <Text style={styles.link}>
                          {isLoadingMore
                            ? t("common.loading")
                            : t("common.loadMore")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                {workspaceView === "statistics" ? (
                  <>
                    {selectedBudgetId && selectedPeriodId ? (
                      <PeriodComparison
                        key={selectedBudgetId + ":" + selectedPeriodId}
                        token={accessToken}
                        budgetId={selectedBudgetId}
                        currentPeriodId={selectedPeriodId}
                        periods={periods}
                        categories={categories}
                        format={formatAmount}
                      />
                    ) : null}
                    {selectedBudgetId && selectedPeriodId ? (
                      <PeriodTrends
                        key={
                          "trends:" + selectedBudgetId + ":" + selectedPeriodId
                        }
                        token={accessToken}
                        budgetId={selectedBudgetId}
                        currentPeriodId={selectedPeriodId}
                        periods={periods}
                        categories={categories}
                        format={formatAmount}
                      />
                    ) : null}
                    <View style={styles.card}>
                      <Text style={styles.sectionTitle}>
                        {t("dashboard.periodStatistics")}
                      </Text>
                      <Text style={styles.muted}>
                        {t("dashboard.periodLabel", {
                          start:
                            periods.find(
                              (period) => period.id === selectedPeriodId,
                            )?.starts_on ?? "",
                          end:
                            periods.find(
                              (period) => period.id === selectedPeriodId,
                            )?.ends_on ?? "",
                        })}
                      </Text>
                      <View style={styles.statisticsMetrics}>
                        <StatisticsMetric
                          label={t("movement.income")}
                          value={formatAmount.format(periodIncomeTotal)}
                        />
                        <StatisticsMetric
                          label={t("movement.expense")}
                          value={formatAmount.format(periodExpenseTotal)}
                        />
                        <StatisticsMetric
                          label={t("dashboard.remainingTitle")}
                          value={formatAmount.format(periodRemaining)}
                        />
                        <StatisticsMetric
                          label={t("movement.adjustment")}
                          value={formatAmount.format(periodAdjustmentTotal)}
                        />
                      </View>
                      <Text style={styles.sectionTitle}>
                        {t("dashboard.expenseByCategory")}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("dashboard.expenseByCategory")}
                        accessibilityState={{ expanded: showPeriodBreakdown }}
                        onPress={() =>
                          setShowPeriodBreakdown((current) => !current)
                        }
                        style={styles.disclosureButton}
                      >
                        <Text style={styles.link}>
                          {showPeriodBreakdown
                            ? t("schedule.collapse")
                            : t("schedule.expand")}
                        </Text>
                      </Pressable>
                      {showPeriodBreakdown ? (
                        <>
                          {expenseCategoryShares.length ? (
                            <ExpenseCategoryDonut
                              items={expenseCategoryShares}
                              accessibilityLabel={t(
                                "dashboard.categoryChartAccessible",
                              )}
                              total={periodExpenseTotal}
                              format={formatAmount}
                            />
                          ) : (
                            <Text style={styles.muted}>
                              {t("dashboard.noCategoryExpenses")}
                            </Text>
                          )}
                          <Text style={styles.sectionTitle}>
                            {t("dashboard.expenseByLabel")}
                          </Text>
                          {expenseLabelShares.length ? (
                            <ExpenseLabelBreakdown
                              items={expenseLabelShares}
                              format={formatAmount}
                            />
                          ) : (
                            <Text style={styles.muted}>
                              {t("dashboard.noLabelExpenses")}
                            </Text>
                          )}
                          <Text style={styles.sectionTitle}>
                            {t("dashboard.categoryProgress")}
                          </Text>
                          <CategoryProgressList
                            balances={categoryBalances}
                            format={formatAmount}
                          />
                        </>
                      ) : null}
                    </View>
                    <View style={styles.card}>
                      <Text
                        accessibilityRole="header"
                        style={styles.sectionTitle}
                      >
                        {/^\d{4}$/.test(annualYear)
                          ? t("dashboard.annualTitleForYear", {
                              year: annualYear,
                            })
                          : t("dashboard.annualTitle")}
                      </Text>
                      <Text style={styles.muted}>
                        {t("dashboard.annualDescription")}
                      </Text>
                      <View style={styles.annualRow}>
                        <View style={styles.annualInput}>
                          <Text style={styles.label}>
                            {t("dashboard.year")}
                          </Text>
                          <TextInput
                            accessibilityLabel={t("dashboard.year")}
                            keyboardType="number-pad"
                            maxLength={4}
                            onChangeText={(value) => {
                              setAnnualYear(value);
                              setAnnualSummary(null);
                              setAnnualStatistics(null);
                              setAnnualMonths([]);
                              setAnnualSummaryBudgetId("");
                              clearFieldError("annualYear");
                            }}
                            style={[
                              styles.input,
                              styles.yearInput,
                              fieldErrors.annualYear && styles.inputInvalid,
                            ]}
                            value={annualYear}
                          />
                          <FieldError message={fieldErrors.annualYear} />
                        </View>
                        <ActionButton
                          disabled={isLoadingAnnual}
                          label={
                            isLoadingAnnual
                              ? t("common.loading")
                              : t("dashboard.loadAnnual")
                          }
                          onPress={handleLoadAnnualSummary}
                        />
                      </View>
                      {annualSummary &&
                      annualSummaryBudgetId === selectedBudgetId ? (
                        <View style={styles.monthSummaryRow}>
                          <Summary
                            label={t("movement.income")}
                            value={annualSummary.income}
                            format={formatAmount}
                          />
                          <Summary
                            label={t("movement.expense")}
                            value={annualSummary.expense}
                            format={formatAmount}
                          />
                          <Summary
                            label={t("dashboard.annualRemaining")}
                            value={
                              annualSummary.income -
                              annualSummary.expense +
                              annualSummary.adjustment
                            }
                            format={formatAmount}
                          />
                        </View>
                      ) : null}
                      <Text style={styles.sectionTitle}>
                        {t("dashboard.annualChartTitle")}
                      </Text>
                      {annualDataReady ? (
                        <View style={styles.statisticsMetrics}>
                          <StatisticsMetric
                            label={t("dashboard.averageMonthlyExpense")}
                            value={formatAmount.format(
                              annualTrendStats.averageExpense,
                            )}
                          />
                          <StatisticsMetric
                            label={t("dashboard.highestExpenseMonth")}
                            value={
                              annualTrendStats.highestExpenseMonth
                                ? `${new Intl.DateTimeFormat(i18n.language, { month: "short" }).format(new Date(`${annualTrendStats.highestExpenseMonth.month}-01T12:00:00`))} · ${formatAmount.format(annualTrendStats.highestExpenseMonth.expense)}`
                                : formatAmount.format(0)
                            }
                          />
                          <StatisticsMetric
                            label={t("dashboard.remainingRate")}
                            value={
                              annualRemainingPercentage === null
                                ? "—"
                                : `${percentageFormat.format(annualRemainingPercentage)}%`
                            }
                          />
                          <StatisticsMetric
                            label={t("dashboard.topExpenseCategory")}
                            value={
                              annualCategoryStats.topCategory
                                ? `${annualCategoryStats.topCategory.category.name} · ${formatAmount.format(annualCategoryStats.topCategory.amount)}`
                                : formatAmount.format(0)
                            }
                          />
                          <StatisticsMetric
                            label={t("dashboard.topExpenseLabel")}
                            value={
                              annualCategoryStats.topExpenseLabel
                                ? `${annualCategoryStats.topExpenseLabel.category.name} · ${annualCategoryStats.topExpenseLabel.label} · ${formatAmount.format(annualCategoryStats.topExpenseLabel.amount)}`
                                : formatAmount.format(0)
                            }
                          />
                        </View>
                      ) : null}
                      {annualLoadFailed ? (
                        <InlineLoadFailure
                          message={t("dashboard.loadError")}
                          retryLabel={t("common.retry")}
                          onRetry={() => void loadAnnualSummary()}
                        />
                      ) : isLoadingAnnual ? (
                        <Text style={styles.muted}>{t("common.loading")}</Text>
                      ) : annualDataReady && annualHasActivity ? (
                        <AnnualBarChart months={annualMonths} />
                      ) : (
                        <Text style={styles.muted}>
                          {t("dashboard.noChartData")}
                        </Text>
                      )}
                      <Text style={styles.sectionTitle}>
                        {t("dashboard.annualExpenseByCategory")}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t(
                          "dashboard.annualExpenseByCategory",
                        )}
                        accessibilityState={{ expanded: showAnnualBreakdown }}
                        onPress={() =>
                          setShowAnnualBreakdown((current) => !current)
                        }
                        style={styles.disclosureButton}
                      >
                        <Text style={styles.link}>
                          {showAnnualBreakdown
                            ? t("schedule.collapse")
                            : t("schedule.expand")}
                        </Text>
                      </Pressable>
                      {showAnnualBreakdown ? (
                        <>
                          {annualDataReady &&
                          annualCategoryStats.categoryShares.length ? (
                            <ExpenseCategoryDonut
                              items={annualCategoryStats.categoryShares}
                              accessibilityLabel={t(
                                "dashboard.annualCategoryChartAccessible",
                              )}
                              total={annualCategoryStats.categoryShares.reduce(
                                (total, item) => total + item.amount,
                                0,
                              )}
                              format={formatAmount}
                            />
                          ) : (
                            <Text style={styles.muted}>
                              {isLoadingAnnual
                                ? t("common.loading")
                                : annualLoadFailed
                                  ? t("dashboard.loadError")
                                  : t("dashboard.noAnnualCategoryExpenses")}
                            </Text>
                          )}
                          <Text style={styles.sectionTitle}>
                            {t("dashboard.annualExpenseByLabel")}
                          </Text>
                          {annualDataReady &&
                          annualCategoryStats.labelShares.length ? (
                            <ExpenseLabelBreakdown
                              items={annualCategoryStats.labelShares}
                              format={formatAmount}
                            />
                          ) : (
                            <Text style={styles.muted}>
                              {isLoadingAnnual
                                ? t("common.loading")
                                : annualLoadFailed
                                  ? t("dashboard.loadError")
                                  : t("dashboard.noAnnualLabelExpenses")}
                            </Text>
                          )}
                        </>
                      ) : null}
                      {annualSummary &&
                      annualSummaryBudgetId === selectedBudgetId ? (
                        <Text style={styles.muted}>
                          {t("movement.adjustment")}:{" "}
                          {formatAmount.format(annualSummary.adjustment)}
                        </Text>
                      ) : null}
                    </View>
                  </>
                ) : null}
              </>
            ) : null}
          </>
        ) : isCreatingBudget || editingBudgetId ? (
          <View style={styles.card}>
            <CancelActionButton
              label={t("common.cancel")}
              onPress={() => {
                setIsCreatingBudget(false);
                setEditingBudgetId(null);
                setFieldErrors({});
                setCategoryNameErrors([]);
                setCategoryPercentageErrors([]);
                setAllocationTotalError(false);
              }}
            />
            <Text style={styles.sectionTitle}>
              {editingBudgetId ? t("budget.editTitle") : t("budget.setupTitle")}
            </Text>
            <Text style={styles.muted}>
              {editingBudgetId
                ? t("budget.editDescription")
                : t("budget.setupDescription")}
            </Text>
            <Text style={styles.label}>{t("budget.name")}</Text>
            <TextInput
              accessibilityLabel={t("budget.name")}
              onChangeText={(value) => {
                setBudgetName(value);
                clearFieldError("budgetName");
              }}
              maxLength={120}
              placeholder={t("budget.namePlaceholder")}
              style={[
                styles.input,
                fieldErrors.budgetName && styles.inputInvalid,
              ]}
              value={budgetName}
            />
            <FieldError message={fieldErrors.budgetName} />
            {!editingBudgetId ? (
              <>
                <Text style={styles.label}>{t("budget.type")}</Text>
                <View style={styles.rowWrap}>
                  <Choice
                    label={t("budget.personal")}
                    selected={budgetType === "PERSONAL"}
                    onPress={() => setBudgetType("PERSONAL")}
                  />
                  <Choice
                    label={t("budget.shared")}
                    selected={budgetType === "SHARED"}
                    onPress={() => setBudgetType("SHARED")}
                  />
                </View>
                <Text style={styles.label}>{t("budget.currency")}</Text>
                <TextInput
                  accessibilityLabel={t("budget.currency")}
                  autoCapitalize="characters"
                  maxLength={3}
                  onChangeText={(value) => {
                    setCurrency(value);
                    clearFieldError("currency");
                  }}
                  style={[
                    styles.input,
                    fieldErrors.currency && styles.inputInvalid,
                  ]}
                  value={currency}
                />
                <FieldError message={fieldErrors.currency} />
                <Text style={styles.label}>{t("budget.periodStart")}</Text>
                <DateInput
                  accessibilityLabel={t("budget.startsOn")}
                  onChangeText={(value) => {
                    setStartsOn(value);
                    clearFieldError("startsOn");
                  }}
                  style={[
                    styles.input,
                    fieldErrors.startsOn && styles.inputInvalid,
                  ]}
                  value={startsOn}
                />
                <FieldError message={fieldErrors.startsOn} />
                <Text style={styles.label}>{t("budget.recurrence")}</Text>
                <View style={styles.rowWrap}>
                  {budgetPeriodFrequencies.map((frequency) => (
                    <Choice
                      key={frequency}
                      label={t(`budget.frequencies.${frequency}`)}
                      selected={budgetPeriodFrequency === frequency}
                      onPress={() => setBudgetPeriodFrequency(frequency)}
                    />
                  ))}
                </View>
                <Text style={styles.label}>
                  {t("budget.budgetEndOptional")}
                </Text>
                {budgetEndOn ? (
                  <DateInput
                    accessibilityLabel={t("budget.budgetEndOptional")}
                    onChangeText={(value) => {
                      setBudgetEndOn(value);
                      clearFieldError("budgetEndOn");
                    }}
                    style={[
                      styles.input,
                      fieldErrors.budgetEndOn && styles.inputInvalid,
                    ]}
                    value={budgetEndOn}
                  />
                ) : (
                  <Choice
                    label={t("budget.selectEndDate")}
                    selected={false}
                    onPress={() => setBudgetEndOn(today())}
                  />
                )}
                <Choice
                  label={t("budget.noEndDate")}
                  selected={!budgetEndOn}
                  onPress={() => {
                    setBudgetEndOn("");
                    clearFieldError("budgetEndOn");
                  }}
                />
                <FieldError message={fieldErrors.budgetEndOn} />
              </>
            ) : null}
            {editingBudgetId && budgetPeriodFrequency !== "CUSTOM" ? (
              <>
                <Text style={styles.label}>{t("budget.recurrence")}</Text>
                <Text style={styles.muted}>
                  {t(`budget.frequencies.${budgetPeriodFrequency}`)}
                </Text>
                <Text style={styles.label}>
                  {t("budget.budgetEndOptional")}
                </Text>
                {budgetEndOn ? (
                  <DateInput
                    accessibilityLabel={t("budget.budgetEndOptional")}
                    onChangeText={(value) => {
                      setBudgetEndOn(value);
                      clearFieldError("budgetEndOn");
                    }}
                    style={[
                      styles.input,
                      fieldErrors.budgetEndOn && styles.inputInvalid,
                    ]}
                    value={budgetEndOn}
                  />
                ) : (
                  <Choice
                    label={t("budget.selectEndDate")}
                    selected={false}
                    onPress={() => setBudgetEndOn(today())}
                  />
                )}
                <Choice
                  label={t("budget.noEndDate")}
                  selected={!budgetEndOn}
                  onPress={() => {
                    setBudgetEndOn("");
                    clearFieldError("budgetEndOn");
                  }}
                />
                <FieldError message={fieldErrors.budgetEndOn} />
              </>
            ) : null}
            <Text style={styles.sectionTitle}>{t("budget.categories")}</Text>
            {draftCategories.map((category, index) => (
              <View key={index} style={styles.categoryItem}>
                <View style={styles.categoryRow}>
                  <TextInput
                    accessibilityLabel={t("budget.categoryName")}
                    accessibilityHint={
                      categoryNameErrors.includes(index)
                        ? t("budget.categoryNameRequired")
                        : undefined
                    }
                    onChangeText={(value) =>
                      setCategoryField(index, "name", value)
                    }
                    maxLength={80}
                    placeholder={t("budget.categoryPlaceholder")}
                    style={[
                      styles.input,
                      styles.categoryName,
                      categoryNameErrors.includes(index) && styles.inputInvalid,
                    ]}
                    value={category.name}
                  />
                  <TextInput
                    accessibilityLabel={t("budget.percentage")}
                    keyboardType="decimal-pad"
                    onChangeText={(value) =>
                      setCategoryField(index, "percentage", value)
                    }
                    style={[
                      styles.input,
                      styles.percentage,
                      categoryPercentageErrors.includes(index) &&
                        styles.inputInvalid,
                    ]}
                    value={category.percentage}
                  />
                  <Text style={styles.percent}>%</Text>
                  {draftCategories.length > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("budget.removeCategory")}
                      onPress={() => {
                        setDraftCategories((current) =>
                          current.filter((_, itemIndex) => itemIndex !== index),
                        );
                        setCategoryNameErrors((current) =>
                          current
                            .filter((item) => item !== index)
                            .map((item) => (item > index ? item - 1 : item)),
                        );
                        setCategoryPercentageErrors((current) =>
                          current
                            .filter((item) => item !== index)
                            .map((item) => (item > index ? item - 1 : item)),
                        );
                        setAllocationTotalError(false);
                      }}
                    >
                      <Text style={styles.link}>×</Text>
                    </Pressable>
                  ) : null}
                </View>
                {categoryNameErrors.includes(index) ? (
                  <Text
                    accessibilityLiveRegion="polite"
                    style={styles.fieldError}
                  >
                    {t("budget.categoryNameRequired")}
                  </Text>
                ) : null}
                {categoryPercentageErrors.includes(index) ? (
                  <FieldError message={t("budget.percentageRequired")} />
                ) : null}
              </View>
            ))}
            <Text
              style={allocationTotalError ? styles.fieldError : styles.muted}
              accessibilityLiveRegion={
                allocationTotalError ? "polite" : undefined
              }
            >
              {t("budget.total", { percentage: percentageTotal })}
            </Text>
            {allocationTotalError ? (
              <FieldError message={t("budget.invalidTotal")} />
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setDraftCategories((current) => [
                  ...current,
                  { name: "", percentage: "0" },
                ]);
                setAllocationTotalError(false);
              }}
            >
              <Text style={styles.link}>{t("budget.addCategory")}</Text>
            </Pressable>
            <ActionButton
              disabled={isSaving}
              label={
                isSaving
                  ? t("common.saving")
                  : editingBudgetId
                    ? t("budget.saveChanges")
                    : t("budget.setup")
              }
              onPress={() =>
                editingBudgetId
                  ? void saveBudgetChanges()
                  : void createBudgetAndSetup()
              }
            />
          </View>
        ) : (
          <View
            style={[styles.emptyCard, isCompact && styles.emptyCardCompact]}
          >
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
        )}
      </ScrollView>
      {isNative && !isCreatingBudget && !editingBudgetId ? (
        <MobileNavigation
          current={
            workspaceView === "invoices"
              ? "movement"
              : workspaceView === "savings"
                ? "budgets"
                : workspaceView
          }
          onSelect={(destination) => {
            if (destination === "profile") {
              setShowAccountSettings(true);
              return;
            }
            setWorkspaceView(destination);
          }}
          t={t}
        />
      ) : null}
    </View>
  );
}

function Choice({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.choice,
        selected && styles.choiceSelected,
        disabled && styles.choiceDisabled,
      ]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

function MobileTab({
  icon,
  label,
  selected,
  onPress,
}: {
  icon: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.mobileTab, selected && styles.mobileTabSelected]}
    >
      <Text
        style={[styles.mobileTabIcon, selected && styles.mobileTabIconSelected]}
      >
        {icon}
      </Text>
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[styles.mobileTabText, selected && styles.mobileTabTextSelected]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function MobileNavigation({
  current,
  onSelect,
  t,
}: {
  current: MobileDestination;
  onSelect: (destination: MobileDestination) => void;
  t: TFunction;
}) {
  const destinations: {
    key: MobileDestination;
    label: string;
    icon: string;
  }[] = [
    { key: "budgets", label: t("mobileNav.budgets"), icon: "▤" },
    { key: "movement", label: t("mobileNav.movements"), icon: "↔" },
    { key: "dashboard", label: t("mobileNav.home"), icon: "⌂" },
    { key: "statistics", label: t("mobileNav.statistics"), icon: "▥" },
    { key: "profile", label: t("mobileNav.profile"), icon: "◉" },
  ];

  return (
    <View style={styles.mobileTabBar} accessibilityRole="tablist">
      {destinations.map((destination) => (
        <MobileTab
          key={destination.key}
          icon={destination.icon}
          label={destination.label}
          selected={current === destination.key}
          onPress={() => onSelect(destination.key)}
        />
      ))}
    </View>
  );
}

function DesktopNavigation({
  current,
  onSelect,
  t,
}: {
  current: MobileDestination;
  onSelect: (destination: MobileDestination) => void;
  t: TFunction;
}) {
  const destinations: {
    key: MobileDestination;
    label: string;
  }[] = [
    { key: "budgets", label: t("mobileNav.budgets") },
    { key: "movement", label: t("mobileNav.movements") },
    { key: "dashboard", label: t("mobileNav.home") },
    { key: "statistics", label: t("mobileNav.statistics") },
    { key: "profile", label: t("mobileNav.profile") },
  ];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.desktopNavigation} accessibilityRole="tablist">
        {destinations.map((destination) => (
          <Pressable
            key={destination.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: current === destination.key }}
            onPress={() => onSelect(destination.key)}
            style={[
              styles.desktopNavigationItem,
              current === destination.key &&
                styles.desktopNavigationItemSelected,
            ]}
          >
            <Text
              style={[
                styles.desktopNavigationText,
                current === destination.key &&
                  styles.desktopNavigationTextSelected,
              ]}
            >
              {destination.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

type WorkspaceSection = "budgets" | "savings" | MovementTab | "invoices";

function SectionNavigation({
  view,
  selectedMovement,
  onSelect,
  t,
}: {
  view: WorkspaceView;
  selectedMovement: MovementTab;
  onSelect: (section: WorkspaceSection) => void;
  t: TFunction;
}) {
  const sections: { key: WorkspaceSection; label: string }[] =
    view === "budgets" || view === "savings"
      ? [
          { key: "budgets", label: t("workspaceSections.budgets") },
          { key: "savings", label: t("workspaceSections.savings") },
        ]
      : view === "movement" || view === "invoices"
        ? [
            { key: "income", label: t("workspaceSections.income") },
            { key: "expense", label: t("workspaceSections.expenses") },
            { key: "adjustment", label: t("workspaceSections.adjustments") },
            { key: "invoices", label: t("workspaceSections.invoices") },
          ]
        : [];

  if (!sections.length) return null;

  return (
    <View style={styles.workspaceSectionNavigation}>
      <Text style={styles.workspaceSectionLabel}>
        {view === "budgets" || view === "savings"
          ? t("mobileNav.budgets")
          : t("mobileNav.movements")}
      </Text>
      <View style={styles.rowWrap}>
        {sections.map((section) => (
          <Choice
            key={section.key}
            label={section.label}
            selected={
              section.key === "budgets"
                ? view === "budgets"
                : section.key === "savings"
                  ? view === "savings"
                  : section.key === "invoices"
                    ? view === "invoices"
                    : view === "movement" && section.key === selectedMovement
            }
            onPress={() => onSelect(section.key)}
          />
        ))}
      </View>
    </View>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={styles.fieldError}>
      {message}
    </Text>
  );
}

function ActionButton({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.action, disabled && styles.disabled]}
    >
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function SecondaryActionButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.secondaryAction}
    >
      <Text style={styles.secondaryActionText}>{label}</Text>
    </Pressable>
  );
}

function CancelActionButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.cancelAction}
    >
      <Text style={styles.cancelActionText}>{label}</Text>
    </Pressable>
  );
}

function ArchiveActionButton({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.archiveAction, disabled && styles.disabled]}
    >
      <Text style={styles.archiveActionText}>{label}</Text>
    </Pressable>
  );
}

function Summary({
  label,
  value,
  format,
}: {
  label: string;
  value: number;
  format: Intl.NumberFormat;
}) {
  return (
    <View style={styles.summaryItem}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.summaryValue}>{format.format(value)}</Text>
    </View>
  );
}

function DashboardCard({
  label,
  value,
  recent,
  empty,
  format,
  compact = false,
  onPress,
}: {
  label: string;
  value: string;
  recent: { label: string; date: string; amount: number }[];
  empty: string;
  format: Intl.NumberFormat;
  compact?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.summaryItem, compact && styles.summaryItemCompact]}
    >
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
      {recent.length ? (
        <View style={styles.cardRecentList}>
          {recent.map((item, index) => (
            <View key={`${item.date}-${index}`} style={styles.cardRecentItem}>
              <View style={styles.cardRecentText}>
                <Text numberOfLines={1} style={styles.cardRecentLabel}>
                  {item.label}
                </Text>
                <Text style={styles.cardRecentDate}>{item.date}</Text>
              </View>
              <Text style={styles.cardRecentAmount}>
                {format.format(item.amount)}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.cardHint}>{empty}</Text>
      )}
      <Text style={styles.link}>{t("dashboard.openDetails")}</Text>
    </Pressable>
  );
}

function StatisticsMetric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statisticsMetric}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

function DashboardShortcut({
  title,
  description,
  action,
  onPress,
}: {
  title: string;
  description: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}. ${action}`}
      onPress={onPress}
      style={styles.dashboardShortcut}
    >
      <Text style={styles.dashboardShortcutTitle}>{title}</Text>
      <Text style={styles.cardHint}>{description}</Text>
      <Text style={styles.link}>{action} ›</Text>
    </Pressable>
  );
}

function InlineLoadFailure({
  message,
  retryLabel,
  onRetry,
}: {
  message: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.inlineLoadFailure}>
      <Text accessibilityRole="alert" style={styles.error}>
        {message}
      </Text>
      <SecondaryActionButton label={retryLabel} onPress={onRetry} />
    </View>
  );
}

function ExpenseCategoryDonut({
  items,
  total,
  format,
  accessibilityLabel,
}: {
  items: ExpenseCategoryShare[];
  total: number;
  format: Intl.NumberFormat;
  accessibilityLabel: string;
}) {
  const { t, i18n } = useTranslation();
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const colors = [
    "#285c3c",
    "#d27b4b",
    "#3d7891",
    "#9873a5",
    "#c55353",
    "#9d8a37",
  ];
  return (
    <View style={styles.donutLayout}>
      <View style={styles.donutGraphic}>
        <Svg
          accessible
          accessibilityLabel={accessibilityLabel}
          height={168}
          viewBox="0 0 168 168"
          width={168}
        >
          <Circle
            cx={84}
            cy={84}
            fill="none"
            r={radius}
            stroke="#e7eee8"
            strokeWidth={22}
          />
          {items.map((item, index) => {
            const length = (item.percentage / 100) * circumference;
            const currentOffset = items
              .slice(0, index)
              .reduce(
                (total, previous) =>
                  total + (previous.percentage / 100) * circumference,
                0,
              );
            return (
              <Circle
                key={item.category.id}
                cx={84}
                cy={84}
                fill="none"
                r={radius}
                rotation={-90}
                origin={[84, 84]}
                stroke={colors[index % colors.length]}
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-currentOffset}
                strokeWidth={22}
              />
            );
          })}
        </Svg>
        <View style={styles.donutCenter}>
          <Text style={styles.donutCenterLabel}>{t("movement.expense")}</Text>
          <Text numberOfLines={1} style={styles.donutCenterValue}>
            {format.format(total)}
          </Text>
        </View>
      </View>
      <View style={styles.donutLegend}>
        {items.map((item, index) => (
          <View key={item.category.id} style={styles.donutLegendRow}>
            <View
              style={[
                styles.donutSwatch,
                { backgroundColor: colors[index % colors.length] },
              ]}
            />
            <View style={styles.donutLegendText}>
              <Text numberOfLines={1} style={styles.entryTitle}>
                {item.category.name}
              </Text>
              <Text style={styles.muted}>
                {format.format(item.amount)} ·{" "}
                {t("dashboard.categoryShare", {
                  percentage: new Intl.NumberFormat(i18n.language, {
                    maximumFractionDigits: 0,
                  }).format(item.percentage),
                })}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function CategoryProgressList({
  balances,
  format,
}: {
  balances: CategoryBalance[];
  format: Intl.NumberFormat;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.categoryProgressList}>
      {balances.map((item) => {
        const overAllocated = item.spent > item.allocated;
        const progress =
          item.allocated > 0
            ? Math.min(100, (item.spent / item.allocated) * 100)
            : item.spent > 0
              ? 100
              : 0;
        const accessibilityLabel = t("dashboard.categoryProgressAccessible", {
          category: item.category.name,
          spent: format.format(item.spent),
          allocated: format.format(item.allocated),
          remaining: format.format(item.balance),
        });
        return (
          <View
            key={item.category.id}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={accessibilityLabel}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progress) }}
            style={styles.categoryProgressItem}
          >
            <View style={styles.categoryProgressHeading}>
              <Text style={styles.entryTitle}>{item.category.name}</Text>
              <Text style={styles.entryAmount}>
                {t("dashboard.balance")}: {format.format(item.balance)}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  overAllocated && styles.progressFillOver,
                  { width: `${progress}%` },
                ]}
              />
            </View>
            <Text style={styles.muted}>
              {t("dashboard.spent")}: {format.format(item.spent)} ·{" "}
              {t("dashboard.allocated")}: {format.format(item.allocated)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function ExpenseLabelBreakdown({
  items,
  format,
}: {
  items: ExpenseLabelShare[];
  format: Intl.NumberFormat;
}) {
  const { i18n } = useTranslation();
  const percentageFormat = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  const categories = [
    ...new Map(items.map((item) => [item.category.id, item.category])).values(),
  ];
  return (
    <View style={styles.categoryProgressList}>
      {categories.map((category) => {
        const categoryItems = items.filter(
          (item) => item.category.id === category.id,
        );
        return (
          <View key={category.id} style={styles.categoryProgressItem}>
            <Text style={styles.entryTitle}>{category.name}</Text>
            {categoryItems.map((item) => (
              <View
                key={`${category.id}:${item.label}`}
                style={styles.labelBreakdownRow}
              >
                <View style={styles.categoryProgressHeading}>
                  <Text style={styles.muted}>
                    {item.label} · {percentageFormat.format(item.percentage)}%
                  </Text>
                  <Text style={styles.entryAmount}>
                    {format.format(item.amount)}
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.min(100, item.percentage)}%` },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

function AnnualBarChart({ months }: { months: MonthlySummary[] }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const largestValue = Math.max(
    1,
    ...months.flatMap((month) => [
      month.income,
      month.expense,
      Math.max(0, month.remaining),
    ]),
  );
  const numberFormat = new Intl.NumberFormat(language, {
    maximumFractionDigits: 2,
  });
  const monthFormat = new Intl.DateTimeFormat(language, { month: "short" });

  return (
    <View>
      <View style={styles.chartLegend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.incomeSwatch]} />
          <Text style={styles.muted}>{t("dashboard.incomeLegend")}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.expenseSwatch]} />
          <Text style={styles.muted}>{t("dashboard.expenseLegend")}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.remainingSwatch]} />
          <Text style={styles.muted}>{t("dashboard.remainingTitle")}</Text>
        </View>
      </View>
      <View style={styles.chart}>
        {months.map((item) => {
          const date = new Date(`${item.month}-01T12:00:00`);
          const label = monthFormat.format(date).replace(".", "");
          const incomeHeight =
            item.income > 0
              ? Math.max(2, Math.round((item.income / largestValue) * 88))
              : 0;
          const expenseHeight =
            item.expense > 0
              ? Math.max(2, Math.round((item.expense / largestValue) * 88))
              : 0;
          const remainingHeight =
            item.remaining > 0
              ? Math.max(2, Math.round((item.remaining / largestValue) * 88))
              : 0;
          return (
            <View
              key={item.month}
              accessible
              accessibilityLabel={`${label}: ${t("dashboard.incomeLegend")} ${numberFormat.format(item.income)}, ${t("dashboard.expenseLegend")} ${numberFormat.format(item.expense)}, ${t("dashboard.remainingTitle")} ${numberFormat.format(item.remaining)}`}
              style={styles.chartColumn}
            >
              <View style={styles.chartBars}>
                <View
                  style={[
                    styles.chartBar,
                    styles.incomeBar,
                    { height: incomeHeight },
                  ]}
                />
                <View
                  style={[
                    styles.chartBar,
                    styles.expenseBar,
                    { height: expenseHeight },
                  ]}
                />
                <View
                  style={[
                    styles.chartBar,
                    styles.remainingBar,
                    { height: remainingHeight },
                  ]}
                />
              </View>
              <Text style={styles.chartMonth}>{label}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function EntryList({
  empty,
  items,
  format,
}: {
  empty: string;
  items: { label: string; date: string; amount: number }[];
  format: Intl.NumberFormat;
}) {
  if (!items.length) return <Text style={styles.muted}>{empty}</Text>;
  return (
    <View style={styles.list}>
      {items.map((item, index) => (
        <View key={`${item.date}-${index}`} style={styles.entry}>
          <View style={styles.entryText}>
            <Text style={styles.entryTitle}>{item.label}</Text>
            <Text style={styles.muted}>{item.date}</Text>
          </View>
          <Text style={styles.entryAmount}>{format.format(item.amount)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  mobileWorkspaceShell: {
    flex: 1,
    backgroundColor: "#f5f7f2",
  },
  desktopNavigation: {
    flexDirection: "row",
    flexWrap: "nowrap",
    gap: 8,
    padding: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#dce5dd",
    backgroundColor: "#fff",
  },
  desktopNavigationItem: {
    minHeight: 42,
    flex: 1,
    minWidth: 86,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  desktopNavigationItemSelected: { backgroundColor: "#e6f0e7" },
  desktopNavigationText: {
    color: "#627168",
    fontSize: 14,
    fontWeight: "600",
  },
  desktopNavigationTextSelected: { color: "#285c3c", fontWeight: "800" },
  workspaceSectionNavigation: {
    gap: 7,
    paddingTop: 2,
  },
  workspaceSectionLabel: {
    color: "#627168",
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  mobileTabBar: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 4,
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: "#dce5dd",
  },
  mobileTab: {
    minHeight: 52,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 0,
    gap: 2,
    borderRadius: 10,
  },
  mobileTabSelected: { backgroundColor: "#e6f0e7" },
  mobileTabIcon: { color: "#627168", fontSize: 18, lineHeight: 20 },
  mobileTabIconSelected: { color: "#285c3c" },
  mobileTabText: {
    width: "100%",
    color: "#627168",
    fontSize: 10,
    fontWeight: "600",
    textAlign: "center",
  },
  mobileTabTextSelected: { color: "#285c3c", fontWeight: "800" },
  budgetHub: { gap: 12 },
  budgetHubEntry: { gap: 8 },
  budgetHubItem: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#fff",
    borderColor: "#dce5dd",
    borderWidth: 1,
    borderRadius: 14,
  },
  budgetHubItemSelected: { borderColor: "#285c3c", backgroundColor: "#f7faf7" },
  budgetHubArrow: { color: "#285c3c", fontSize: 28, lineHeight: 30 },
  budgetManageActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  archiveConfirmation: {
    gap: 8,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#fff8ed",
    borderWidth: 1,
    borderColor: "#ead2af",
  },
  archivedBudgetSection: { gap: 10, marginTop: 8 },
  archivedBudgetItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#dce5dd",
    borderRadius: 12,
    backgroundColor: "#f8f9f8",
  },
  budgetAllocationTags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 7,
  },
  budgetAllocationTag: {
    overflow: "hidden",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#c8dccb",
    backgroundColor: "#edf5ee",
    color: "#285c3c",
    paddingHorizontal: 9,
    paddingVertical: 4,
    fontSize: 12,
    fontWeight: "600",
  },
  budgetAllocationHint: { color: "#68766c", fontSize: 12, marginTop: 6 },
  secondaryAction: {
    minHeight: 44,
    alignSelf: "flex-start",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#9fb8a4",
    borderRadius: 10,
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  secondaryActionText: { color: "#285c3c", fontSize: 15, fontWeight: "700" },
  cancelAction: {
    minHeight: 42,
    alignSelf: "flex-start",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#c4cbc6",
    borderRadius: 9,
    backgroundColor: "#f5f6f5",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  cancelActionText: { color: "#4d5851", fontSize: 14, fontWeight: "600" },
  archiveAction: {
    minHeight: 44,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#b66b56",
    borderRadius: 10,
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  archiveActionText: { color: "#843b2a", fontSize: 15, fontWeight: "700" },
  page: {
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 56,
    maxWidth: 900,
    width: "100%",
    alignSelf: "center",
    gap: 14,
    backgroundColor: "#f5f7f2",
  },
  pageCompact: { paddingHorizontal: 16, paddingTop: 18 },
  pageNative: { paddingBottom: 112 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: "#f5f7f2",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 14,
  },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerCompact: { alignItems: "center", flexDirection: "row", gap: 8 },
  headerActionsCompact: {
    alignItems: "center",
    flexWrap: "nowrap",
    gap: 4,
  },
  headerCreateButton: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  eyebrow: {
    color: "#35684b",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.8,
  },
  brand: { color: "#18291f", fontSize: 28, fontWeight: "700", marginTop: 4 },
  brandCompact: { fontSize: 21, marginTop: 2 },
  newBudgetChoice: { width: 44, paddingHorizontal: 0, alignItems: "center" },
  disclaimer: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#e6f0e7",
    borderColor: "#c5d9c7",
    borderWidth: 1,
    gap: 4,
  },
  disclaimerCompact: { padding: 12, gap: 2 },
  disclaimerTitle: { color: "#234b34", fontWeight: "700", fontSize: 15 },
  disclaimerToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  disclosureButton: {
    alignSelf: "flex-start",
    marginTop: 4,
    paddingVertical: 6,
  },
  disclaimerText: { color: "#365643", fontSize: 14, lineHeight: 21 },
  sectionTitle: {
    color: "#18291f",
    fontSize: 18,
    fontWeight: "700",
    marginTop: 8,
  },
  detailHeader: { gap: 4, marginTop: 4, marginBottom: 4 },
  label: { color: "#26382d", fontSize: 14, fontWeight: "600", marginTop: 10 },
  muted: { color: "#627168", fontSize: 14, lineHeight: 20 },
  link: {
    color: "#285c3c",
    fontSize: 14,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  card: {
    padding: 18,
    backgroundColor: "#fff",
    borderColor: "#dce5dd",
    borderWidth: 1,
    borderRadius: 14,
    gap: 7,
  },
  emptyCard: {
    padding: 28,
    backgroundColor: "#fff",
    borderColor: "#dce5dd",
    borderWidth: 1,
    borderRadius: 18,
    gap: 12,
    alignItems: "flex-start",
  },
  emptyCardCompact: { padding: 20 },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#e6f0e7",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyIconText: { color: "#285c3c", fontSize: 28, lineHeight: 32 },
  emptyTitle: { color: "#18291f", fontSize: 22, fontWeight: "700" },
  emptyDescription: { color: "#4c5d52", fontSize: 15, lineHeight: 23 },
  emptySteps: { gap: 8, paddingTop: 4 },
  emptyStep: { color: "#365643", fontSize: 14, lineHeight: 21 },
  input: {
    minHeight: 46,
    borderColor: "#bdcbbf",
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: "#fff",
    color: "#18291f",
    paddingHorizontal: 13,
    fontSize: 16,
  },
  inputInvalid: { borderColor: "#a33024" },
  fieldError: { color: "#a33024", fontSize: 13, lineHeight: 18 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: {
    minHeight: 40,
    justifyContent: "center",
    borderColor: "#bdcbbf",
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  choiceSelected: { backgroundColor: "#e6f0e7", borderColor: "#43805a" },
  choiceDisabled: { opacity: 0.78 },
  choiceText: { color: "#34473b", fontSize: 14 },
  choiceTextSelected: { color: "#234b34", fontWeight: "700" },
  incomeRecord: {
    gap: 9,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#e3e9e4",
  },
  incomeCorrectionEntry: {
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: "#43805a",
    gap: 3,
  },
  correctionForm: {
    gap: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#f4f7f4",
  },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  categoryItem: { gap: 4 },
  categoryName: { flex: 1 },
  percentage: { width: 76, textAlign: "right" },
  percent: { color: "#627168" },
  action: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#285c3c",
    borderRadius: 10,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  disabled: { opacity: 0.55 },
  actionText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  notice: { color: "#285c3c", fontSize: 14, lineHeight: 20 },
  error: { color: "#a33024", fontSize: 14, lineHeight: 20 },
  summary: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  summaryCards: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  summaryCardsCompact: { flexDirection: "row" },
  periodNavigation: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 6,
  },
  periodNavigationButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#c5d9c7",
    backgroundColor: "#fff",
  },
  periodNavigationArrow: {
    color: "#285c3c",
    fontSize: 26,
    lineHeight: 30,
    fontWeight: "600",
  },
  periodNavigationLabel: {
    flex: 1,
    color: "#26382d",
    textAlign: "center",
    fontSize: 14,
    fontWeight: "600",
  },
  summaryItem: {
    flex: 1,
    minWidth: 210,
    backgroundColor: "#fff",
    padding: 18,
    borderColor: "#dce5dd",
    borderWidth: 1,
    borderRadius: 14,
    gap: 8,
  },
  summaryItemCompact: { flexBasis: "46%", minWidth: 0, padding: 12 },
  summaryItemWideCompact: { flexBasis: "100%", minWidth: 0, padding: 14 },
  summaryValue: { color: "#18291f", fontSize: 18, fontWeight: "700" },
  cardHint: { color: "#627168", fontSize: 13, lineHeight: 19 },
  cardRecentList: { gap: 5, marginTop: 4 },
  cardRecentItem: {
    minHeight: 25,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  cardRecentText: { flex: 1, gap: 2 },
  cardRecentLabel: { flex: 1, color: "#365643", fontSize: 12 },
  cardRecentDate: { color: "#627168", fontSize: 11 },
  cardRecentAmount: { color: "#26382d", fontSize: 12, fontWeight: "600" },
  statisticsPreview: {
    padding: 18,
    backgroundColor: "#fff",
    borderColor: "#dce5dd",
    borderWidth: 1,
    borderRadius: 14,
    gap: 14,
  },
  dashboardShortcuts: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  dashboardShortcut: {
    flex: 1,
    minWidth: 240,
    gap: 8,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#dce5dd",
    backgroundColor: "#fff",
  },
  dashboardShortcutTitle: {
    color: "#18291f",
    fontSize: 17,
    fontWeight: "700",
  },
  inlineLoadFailure: { gap: 8, alignItems: "flex-start" },
  statisticsHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  monthSummaryRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statisticsMetrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statisticsMetric: {
    flex: 1,
    minWidth: 145,
    gap: 5,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#f4f7f4",
  },
  inlineAction: { alignSelf: "flex-start", paddingTop: 12 },
  donutLayout: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
  },
  donutGraphic: {
    width: 168,
    height: 168,
    alignItems: "center",
    justifyContent: "center",
  },
  donutCenter: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  donutCenterLabel: { color: "#627168", fontSize: 12 },
  donutCenterValue: {
    maxWidth: 112,
    color: "#18291f",
    fontSize: 15,
    fontWeight: "700",
  },
  donutLegend: { flex: 1, minWidth: 190, gap: 10 },
  donutLegendRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  donutLegendText: { flex: 1, gap: 2 },
  donutSwatch: { width: 12, height: 12, borderRadius: 3 },
  categoryProgressList: { gap: 12 },
  categoryProgressItem: {
    gap: 5,
    paddingVertical: 9,
    borderBottomColor: "#edf1ed",
    borderBottomWidth: 1,
  },
  labelBreakdownRow: { gap: 4, paddingTop: 5 },
  categoryProgressHeading: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 6,
  },
  progressTrack: {
    height: 8,
    overflow: "hidden",
    borderRadius: 4,
    backgroundColor: "#e7eee8",
  },
  progressFill: { height: "100%", backgroundColor: "#43805a" },
  progressFillOver: { backgroundColor: "#a33024" },
  chartLegend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 8,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendSwatch: { width: 10, height: 10, borderRadius: 3 },
  incomeSwatch: { backgroundColor: "#285c3c" },
  expenseSwatch: { backgroundColor: "#d27b4b" },
  remainingSwatch: { backgroundColor: "#779a62" },
  chart: {
    minHeight: 128,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 4,
    paddingTop: 14,
    borderBottomColor: "#dce5dd",
    borderBottomWidth: 1,
  },
  chartColumn: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  chartBars: {
    height: 100,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
  },
  chartBar: {
    width: 7,
    minHeight: 0,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  incomeBar: { backgroundColor: "#285c3c" },
  expenseBar: { backgroundColor: "#d27b4b" },
  remainingBar: { backgroundColor: "#779a62" },
  chartMonth: { color: "#627168", fontSize: 10, textTransform: "capitalize" },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  balanceValue: { alignItems: "flex-end", gap: 2 },
  annualRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: 10,
  },
  annualInput: { gap: 4, width: 140 },
  yearInput: { width: 100 },
  list: { backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 14 },
  loadMoreButton: {
    alignSelf: "center",
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  scheduleList: { marginTop: 8, borderTopColor: "#edf1ed", borderTopWidth: 1 },
  scheduleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  scheduleItem: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 10,
    borderBottomColor: "#edf1ed",
    borderBottomWidth: 1,
  },
  entry: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderBottomColor: "#edf1ed",
    borderBottomWidth: 1,
  },
  entryText: { flex: 1, gap: 3 },
  entryTitle: { color: "#26382d", fontSize: 14, fontWeight: "600" },
  entryAmount: { color: "#18291f", fontSize: 14, fontWeight: "700" },
});
