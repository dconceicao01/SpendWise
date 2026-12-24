import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { spendwiseApi, type ExpenseEntry } from "@/lib/spendwise-api";
import type { BudgetData } from "./useBudgetData";
import type { Feedback } from "./useFeedback";
import type { WorkspaceNavigationState } from "./useWorkspaceNavigationState";

export function useInvoices({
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
  const {
    isLoadingMore,
    setFieldErrors,
    setIsError,
    setIsLoadingMore,
    setNotice,
  } = feedback;
  const { setWorkspaceView } = navigation;
  const { selectedBudgetId } = data;

  const [requestedInvoices, setRequestedInvoices] = useState<ExpenseEntry[]>(
    [],
  );
  const [invoiceYear, setInvoiceYear] = useState(
    String(new Date().getFullYear()),
  );
  const [invoiceMonth, setInvoiceMonth] = useState("");
  const [isLoadingInvoices, setIsLoadingInvoices] = useState(false);
  const [hasMoreInvoices, setHasMoreInvoices] = useState(false);
  const [invoiceListFailed, setInvoiceListFailed] = useState(false);
  const invoiceRequestId = useRef(0);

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
    [
      accessToken,
      invoiceMonth,
      invoiceYear,
      selectedBudgetId,
      setFieldErrors,
      t,
    ],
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
    setIsError,
    setIsLoadingMore,
    setNotice,
    t,
  ]);

  function openInvoices(year = invoiceYear) {
    setInvoiceYear(year);
    setInvoiceMonth("");
    setRequestedInvoices([]);
    setInvoiceListFailed(false);
    setWorkspaceView("invoices");
    void loadRequestedInvoices(year, "");
  }

  function resetInvoices() {
    invoiceRequestId.current += 1;
    setRequestedInvoices([]);
    setInvoiceListFailed(false);
  }
  return {
    requestedInvoices,
    invoiceYear,
    setInvoiceYear,
    invoiceMonth,
    setInvoiceMonth,
    isLoadingInvoices,
    hasMoreInvoices,
    invoiceListFailed,
    loadRequestedInvoices,
    loadMoreInvoices,
    openInvoices,
    resetInvoices,
  };
}

export type Invoices = ReturnType<typeof useInvoices>;
