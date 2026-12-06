package pt.spendwise.api.budget;

import java.math.BigDecimal;
import java.util.UUID;
import com.fasterxml.jackson.annotation.JsonProperty;

public record BudgetLabelExpenseStatisticResponse(
        @JsonProperty("category_id") UUID categoryId,
        @JsonProperty("label_id") UUID labelId,
        @JsonProperty("label_name") String labelName,
        @JsonProperty("amount") BigDecimal amount) {
}
