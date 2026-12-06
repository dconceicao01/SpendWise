package pt.spendwise.api.budget;

import java.util.List;
import java.util.UUID;

public interface BudgetStatisticsRepository {
    List<BudgetMonthlyStatisticResponse> findMonths(UUID budgetId, int year);

    List<BudgetCategoryExpenseStatisticResponse> findAnnualCategories(UUID budgetId, int year);

    List<BudgetLabelExpenseStatisticResponse> findAnnualLabels(UUID budgetId, int year);

    BudgetMovementTotalsRow findPeriodTotals(UUID budgetId, UUID periodId);

    List<BudgetPeriodCategoryStatisticResponse> findPeriodCategories(UUID budgetId, UUID periodId);

    List<BudgetLabelExpenseStatisticResponse> findPeriodLabels(UUID budgetId, UUID periodId);

    record BudgetMovementTotalsRow(
            java.math.BigDecimal incomeAmount,
            java.math.BigDecimal expenseAmount,
            java.math.BigDecimal adjustmentAmount) {
    }
}
