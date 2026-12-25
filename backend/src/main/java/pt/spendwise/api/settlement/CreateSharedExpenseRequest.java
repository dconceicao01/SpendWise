package pt.spendwise.api.settlement;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import pt.spendwise.api.budget.CreateExpenseRequest;

public record CreateSharedExpenseRequest(
        @NotNull @Valid CreateExpenseRequest expense,
        @NotNull @Valid ExpensePaymentRequest payment) {
}
