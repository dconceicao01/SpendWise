package pt.spendwise.api.settlement;

import java.util.List;
import java.util.UUID;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.annotation.JsonNaming;

/** Who paid each expense. Expenses that are not listed were paid from the shared pot. */
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record ExpensePayments(List<ExpensePayment> payments, List<UUID> tripExpenseIds) {

    static final ExpensePayments NONE = new ExpensePayments(List.of(), List.of());

    public ExpensePayments {
        payments = List.copyOf(payments);
        tripExpenseIds = List.copyOf(tripExpenseIds);
    }

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record ExpensePayment(UUID expenseId, UUID paidByMemberId, List<ExpenseShare> shares) {}
}
