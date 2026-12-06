package pt.spendwise.api.budget;

import java.math.BigDecimal;
import java.time.LocalDate;
import com.fasterxml.jackson.annotation.JsonProperty;

public record BudgetMonthlyStatisticResponse(
        @JsonProperty("month_start") LocalDate monthStart,
        @JsonProperty("income_amount") BigDecimal incomeAmount,
        @JsonProperty("expense_amount") BigDecimal expenseAmount,
        @JsonProperty("adjustment_amount") BigDecimal adjustmentAmount) {
}
