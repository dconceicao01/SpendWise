package pt.spendwise.api.budget;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record SavingsGoalResponse(
        UUID id,
        @JsonProperty("budget_id") UUID budgetId,
        String name,
        @JsonProperty("target_amount") BigDecimal targetAmount,
        @JsonProperty("target_date") LocalDate targetDate,
        @JsonProperty("automatic_percentage") BigDecimal automaticPercentage,
        @JsonProperty("archived_at") Instant archivedAt,
        @JsonProperty("created_at") Instant createdAt,
        @JsonProperty("updated_at") Instant updatedAt) {}
