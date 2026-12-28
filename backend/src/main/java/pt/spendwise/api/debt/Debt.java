package pt.spendwise.api.debt;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.annotation.JsonNaming;

/** Money lent to or borrowed from someone in the owner's list of people. */
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record Debt(
        UUID id,
        DebtDirection direction,
        UUID personId,
        String personName,
        String currencyCode,
        BigDecimal amount,
        BigDecimal remaining,
        LocalDate incurredOn,
        LocalDate dueOn,
        String note,
        List<Payment> payments) {

    public Debt {
        payments = List.copyOf(payments);
    }

    /** Payments with the same {@code jointId} were recorded together, to cover several debts. */
    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Payment(UUID id, BigDecimal amount, LocalDate paidOn, UUID jointId) {}
}
