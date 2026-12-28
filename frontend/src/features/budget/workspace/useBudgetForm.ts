import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  SpendWiseApiError,
  spendwiseApi,
  type Budget,
  type BudgetCategory,
  type BudgetPeriodFrequency,
} from "@/lib/spendwise-api";
import { draftFromTemplate, type CategoryTemplate } from "./category-templates";
import type { DraftCategory } from "./types";
import type { BudgetData } from "./useBudgetData";
import type { Feedback } from "./useFeedback";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";
import {
  initialListLimit,
  isValidDate,
  periodEndForFrequency,
  today,
} from "./workspace-rules";

export function useBudgetForm({
  accessToken,
  feedback,
  navigation,
  data,
}: {
  accessToken: string;
  feedback: Feedback;
  navigation: WorkspaceNavigationState;
  data: BudgetData;
}) {
  const { t } = useTranslation();
  const { setFieldErrors, setIsError, setIsSaving, setNotice } = feedback;
  const { setWorkspaceView } = navigation;
  const {
    categories,
    loadBudgets,
    loadWorkspace,
    selectedBudgetId,
    setAllocationSets,
    setBudgets,
    setCategories,
    setPeriods,
    setSelectedBudgetId,
    setSelectedPeriodId,
  } = data;

  const [visibleBudgetCount, setVisibleBudgetCount] =
    useState(initialListLimit);
  const [visibleArchivedBudgetCount, setVisibleArchivedBudgetCount] =
    useState(initialListLimit);
  const [isCreatingBudget, setIsCreatingBudget] = useState(false);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [confirmArchiveBudgetId, setConfirmArchiveBudgetId] = useState<
    string | null
  >(null);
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
  const [categoryTemplate, setCategoryTemplate] =
    useState<CategoryTemplate | null>(null);
  const [categoryNameErrors, setCategoryNameErrors] = useState<number[]>([]);
  const [categoryPercentageErrors, setCategoryPercentageErrors] = useState<
    number[]
  >([]);
  const [allocationTotalError, setAllocationTotalError] = useState(false);
  const percentageTotal = draftCategories.reduce(
    (total, category) =>
      total + (Number(category.percentage.replace(",", ".")) || 0),
    0,
  );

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
      setWorkspaceView("dashboard");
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
        // The budget works without these types, and they can be added later.
        await Promise.allSettled(
          createdCategories.flatMap((category, index) =>
            (draftCategories[index].expenseTypes ?? []).map((name) =>
              spendwiseApi.createExpenseLabel(
                accessToken,
                budget.id,
                category.id,
                name,
              ),
            ),
          ),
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

  /** Replaces the categories in the form. Null starts from an empty one. */
  function chooseCategoryTemplate(template: CategoryTemplate | null) {
    setCategoryTemplate(template);
    setDraftCategories(
      template
        ? draftFromTemplate(template, t)
        : [{ name: "", percentage: "100" }],
    );
    setCategoryNameErrors([]);
    setCategoryPercentageErrors([]);
    setAllocationTotalError(false);
  }

  function startCreatingBudget() {
    setBudgetName("");
    setStartsOn(today());
    setBudgetEndOn("");
    setBudgetPeriodFrequency("MONTHLY");
    chooseCategoryTemplate(null);
    setFieldErrors({});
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

  const setCategoryField = (
    index: number,
    field: keyof DraftCategory,
    value: string,
  ) => {
    setDraftCategories((current) =>
      current.map((category, itemIndex) =>
        itemIndex === index
          ? {
              ...category,
              [field]: value,
              // The suggested types may not suit a category that was renamed.
              ...(field === "name" ? { expenseTypes: undefined } : {}),
            }
          : category,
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

  function addCategory() {
    setDraftCategories((current) => [
      ...current,
      { name: "", percentage: "0" },
    ]);
    setAllocationTotalError(false);
  }

  function removeCategory(index: number) {
    const dropIndex = (current: number[]) =>
      current
        .filter((item) => item !== index)
        .map((item) => (item > index ? item - 1 : item));
    setDraftCategories((current) =>
      current.filter((_, itemIndex) => itemIndex !== index),
    );
    setCategoryNameErrors(dropIndex);
    setCategoryPercentageErrors(dropIndex);
    setAllocationTotalError(false);
  }

  function closeBudgetForm() {
    setIsCreatingBudget(false);
    setEditingBudgetId(null);
    setFieldErrors({});
    setCategoryNameErrors([]);
    setCategoryPercentageErrors([]);
    setAllocationTotalError(false);
  }
  return {
    visibleBudgetCount,
    setVisibleBudgetCount,
    visibleArchivedBudgetCount,
    setVisibleArchivedBudgetCount,
    isCreatingBudget,
    editingBudgetId,
    confirmArchiveBudgetId,
    setConfirmArchiveBudgetId,
    budgetName,
    setBudgetName,
    budgetType,
    setBudgetType,
    currency,
    setCurrency,
    startsOn,
    setStartsOn,
    budgetEndOn,
    setBudgetEndOn,
    budgetPeriodFrequency,
    setBudgetPeriodFrequency,
    additionalPeriodStart,
    setAdditionalPeriodStart,
    additionalPeriodEnd,
    setAdditionalPeriodEnd,
    draftCategories,
    categoryTemplate,
    chooseCategoryTemplate,
    categoryNameErrors,
    categoryPercentageErrors,
    allocationTotalError,
    percentageTotal,
    createBudgetAndSetup,
    addPeriod,
    startCreatingBudget,
    startEditingBudget,
    saveBudgetChanges,
    archiveBudget,
    restoreBudget,
    setCategoryField,
    addCategory,
    removeCategory,
    closeBudgetForm,
  };
}

export type BudgetForm = ReturnType<typeof useBudgetForm>;
