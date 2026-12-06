package pt.spendwise.api.budget;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.util.UUID;

public record SavingsGoalTotalResponse(
        @JsonProperty("goal_id") UUID goalId,
        @JsonProperty("reserved_amount") BigDecimal reservedAmount) {
}
