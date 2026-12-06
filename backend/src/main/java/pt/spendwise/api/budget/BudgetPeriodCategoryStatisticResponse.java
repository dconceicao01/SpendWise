package pt.spendwise.api.budget;

import java.math.BigDecimal;
import java.util.UUID;
import com.fasterxml.jackson.annotation.JsonProperty;

public record BudgetPeriodCategoryStatisticResponse(
        @JsonProperty("category_id") UUID categoryId,
        @JsonProperty("allocated_amount") BigDecimal allocatedAmount,
        @JsonProperty("spent_amount") BigDecimal spentAmount,
        @JsonProperty("adjusted_amount") BigDecimal adjustedAmount,
        @JsonProperty("balance_amount") BigDecimal balanceAmount) {
}
