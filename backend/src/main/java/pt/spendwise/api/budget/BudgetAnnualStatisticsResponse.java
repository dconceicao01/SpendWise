package pt.spendwise.api.budget;

import java.math.BigDecimal;
import java.util.List;

public record BudgetAnnualStatisticsResponse(
        int year,
        BigDecimal income,
        BigDecimal expense,
        BigDecimal adjustment,
        List<BudgetMonthlyStatisticResponse> months,
        List<BudgetCategoryExpenseStatisticResponse> categories,
        List<BudgetLabelExpenseStatisticResponse> labels) {
    public BudgetAnnualStatisticsResponse {
        months = List.copyOf(months);
        categories = List.copyOf(categories);
        labels = List.copyOf(labels);
    }
}
