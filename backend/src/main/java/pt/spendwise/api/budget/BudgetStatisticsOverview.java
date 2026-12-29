package pt.spendwise.api.budget;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.annotation.JsonNaming;

/**
 * A period and up to six before it, oldest first. The elapsed days are those of
 * the period going on today, and are null when none of these periods is.
 */
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record BudgetStatisticsOverview(Integer elapsedDays, List<Period> periods) {

    public BudgetStatisticsOverview {
        periods = List.copyOf(periods);
    }

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Period(
            UUID periodId,
            LocalDate startsOn,
            LocalDate endsOn,
            BigDecimal income,
            BigDecimal expense,
            BigDecimal adjustment,
            List<Spending> spending,
            List<Expense> biggest) {

        public Period {
            spending = List.copyOf(spending);
            biggest = List.copyOf(biggest);
        }
    }

    /** The amount to day stops at the same day of the period as today. */
    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Spending(
            UUID categoryId,
            String categoryName,
            UUID labelId,
            String labelName,
            @JsonProperty("is_fixed") boolean isFixed,
            BigDecimal amount,
            BigDecimal amountToDay) {}

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Expense(
            UUID id,
            LocalDate spentOn,
            String description,
            String categoryName,
            String labelName,
            BigDecimal amount) {}
}
