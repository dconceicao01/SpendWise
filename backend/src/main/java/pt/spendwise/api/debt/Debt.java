package pt.spendwise.api.debt;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.annotation.JsonNaming;

/** Money lent to or borrowed from someone. The other person is only a name typed by the owner. */
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record Debt(
        UUID id,
        DebtDirection direction,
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

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Payment(UUID id, BigDecimal amount, LocalDate paidOn) {}
}
