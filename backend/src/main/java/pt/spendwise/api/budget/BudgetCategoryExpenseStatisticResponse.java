package pt.spendwise.api.budget;

import java.math.BigDecimal;
import java.util.UUID;
import com.fasterxml.jackson.annotation.JsonProperty;

public record BudgetCategoryExpenseStatisticResponse(
        @JsonProperty("category_id") UUID categoryId,
        @JsonProperty("amount") BigDecimal amount) {
}
