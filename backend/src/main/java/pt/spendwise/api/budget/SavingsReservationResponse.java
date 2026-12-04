package pt.spendwise.api.budget;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record SavingsReservationResponse(
        UUID id,
        @JsonProperty("budget_id") UUID budgetId,
        @JsonProperty("goal_id") UUID goalId,
        @JsonProperty("period_id") UUID periodId,
        @JsonProperty("reservation_type") String reservationType,
        BigDecimal amount,
        @JsonProperty("percentage_snapshot") BigDecimal percentageSnapshot,
        @JsonProperty("created_at") Instant createdAt) {}
