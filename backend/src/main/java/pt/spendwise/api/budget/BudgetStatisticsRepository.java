package pt.spendwise.api.budget;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface BudgetStatisticsRepository {
    List<BudgetMonthlyStatisticResponse> findMonths(UUID budgetId, int year);

    List<BudgetCategoryExpenseStatisticResponse> findAnnualCategories(UUID budgetId, int year);

    List<BudgetLabelExpenseStatisticResponse> findAnnualLabels(UUID budgetId, int year);

    BudgetMovementTotalsRow findPeriodTotals(UUID budgetId, UUID periodId);

    List<BudgetPeriodCategoryStatisticResponse> findPeriodCategories(UUID budgetId, UUID periodId);

    List<BudgetLabelExpenseStatisticResponse> findPeriodLabels(UUID budgetId, UUID periodId);

    BudgetStatisticsOverview findOverview(UUID budgetId, UUID periodId, LocalDate today);

    /** Adjustments that correct an expense, dated on that expense. */
    List<ExpenseCorrectionRow> findAnnualExpenseCorrections(UUID budgetId, int year);

    List<ExpenseCorrectionRow> findPeriodExpenseCorrections(UUID budgetId, UUID periodId);

    record ExpenseCorrectionRow(
            java.time.LocalDate occurredOn,
            UUID categoryId,
            UUID labelId,
            java.math.BigDecimal amountDelta) {
    }

    record BudgetMovementTotalsRow(
            java.math.BigDecimal incomeAmount,
            java.math.BigDecimal expenseAmount,
            java.math.BigDecimal adjustmentAmount) {
    }
}
