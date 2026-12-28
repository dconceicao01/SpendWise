import { useEffect, useRef } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ActionButton, FieldError } from "./WorkspaceUi";
import { currentExpenseAmount } from "@/features/budget/expense-amount";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

export function InvoicesView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { formatAmount } = workspace.format;
  const { clearFieldError, fieldErrors, isLoadingMore } = workspace.feedback;
  const { categories, selectedBudgetId } = workspace.data;
  const {
    hasMoreInvoices,
    invoiceListFailed,
    invoiceMonth,
    invoiceYear,
    isLoadingInvoices,
    loadMoreInvoices,
    loadRequestedInvoices,
    requestedInvoices,
    setInvoiceMonth,
    setInvoiceYear,
  } = workspace.invoices;

  const loadLatest = useRef(loadRequestedInvoices);
  useEffect(() => {
    loadLatest.current = loadRequestedInvoices;
  });
  useEffect(() => {
    if (selectedBudgetId) void loadLatest.current();
  }, [selectedBudgetId]);

  return (
    <View style={styles.card}>
      <Text style={styles.label}>{t("movement.invoiceYear")}</Text>
      <TextInput
        accessibilityLabel={t("movement.invoiceYear")}
        keyboardType="number-pad"
        maxLength={4}
        onChangeText={(value) => {
          setInvoiceYear(value);
          clearFieldError("invoiceYear");
        }}
        style={[styles.input, fieldErrors.invoiceYear && styles.inputInvalid]}
        value={invoiceYear}
      />
      <FieldError message={fieldErrors.invoiceYear} />
      <Text style={styles.label}>{t("movement.invoiceMonth")}</Text>
      <TextInput
        accessibilityLabel={t("movement.invoiceMonth")}
        keyboardType="number-pad"
        maxLength={2}
        onChangeText={(value) => {
          setInvoiceMonth(value.replace(/[^0-9]/g, ""));
          clearFieldError("invoiceMonth");
        }}
        style={[styles.input, fieldErrors.invoiceMonth && styles.inputInvalid]}
        value={invoiceMonth}
        placeholder={t("movement.invoiceMonthPlaceholder")}
      />
      <FieldError message={fieldErrors.invoiceMonth} />
      <Text style={styles.muted}>{t("movement.invoiceMonthHelp")}</Text>
      <ActionButton
        disabled={isLoadingInvoices}
        label={
          isLoadingInvoices ? t("common.loading") : t("movement.loadInvoices")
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
                    (category) => category.id === item.category_id,
                  )?.name ?? t("movement.expense")}{" "}
                  · {item.label?.name ?? t("movement.unclassifiedLabel")}
                </Text>
                <Text style={styles.muted}>
                  {[item.spent_on, item.description]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                <Text style={styles.muted}>
                  {t("movement.supplierNipc")}: {item.supplier_nipc}
                </Text>
              </View>
              <Text style={styles.entryAmount}>
                {formatAmount.format(-currentExpenseAmount(item))}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.muted}>{t("movement.invoiceListEmpty")}</Text>
      )}
      {hasMoreInvoices ? (
        <Pressable
          accessibilityRole="button"
          disabled={isLoadingMore}
          onPress={() => void loadMoreInvoices()}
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
