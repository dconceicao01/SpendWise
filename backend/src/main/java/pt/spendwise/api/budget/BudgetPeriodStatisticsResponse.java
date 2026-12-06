package pt.spendwise.api.budget;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record BudgetPeriodStatisticsResponse(
        UUID periodId,
        BigDecimal income,
        BigDecimal expense,
        BigDecimal adjustment,
        List<BudgetPeriodCategoryStatisticResponse> categories,
        List<BudgetLabelExpenseStatisticResponse> labels) {
    public BudgetPeriodStatisticsResponse {
        categories = List.copyOf(categories);
        labels = List.copyOf(labels);
    }
}
