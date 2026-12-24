package pt.spendwise.api.privacy;

import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.annotation.JsonNaming;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import pt.spendwise.api.budget.IncomeScheduleFrequency;
import pt.spendwise.api.budget.IncomeScheduleStatus;
import pt.spendwise.api.budget.MonthlyShortMonthBehavior;

@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record ExportExpenseSchedule(
        UUID id,
        UUID categoryId,
        UUID labelId,
        BigDecimal amount,
        String description,
        IncomeScheduleFrequency frequency,
        MonthlyShortMonthBehavior monthlyShortMonthBehavior,
        LocalDate startDate,
        LocalDate endDate,
        LocalDate nextOccurrenceOn,
        IncomeScheduleStatus status,
        Instant createdAt,
        Instant updatedAt) {
}
