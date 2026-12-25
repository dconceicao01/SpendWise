package pt.spendwise.api.settlement;

import java.util.UUID;
import pt.spendwise.api.budget.CreateExpenseRequest;

/**
 * Every method throws {@link SettlementUnavailableException} when the database does not have
 * migration 20261224223000 yet.
 */
public interface BudgetSettlementRepository {

    BudgetSettlement find(UUID budgetId);

    /** Without a period, the payments of the whole budget. */
    ExpensePayments findExpensePayments(UUID budgetId, UUID periodId);

    UUID recordExpense(UUID budgetId, CreateExpenseRequest expense, ExpensePaymentRequest payment);

    /** Without a payment, the expense goes back to the shared pot. */
    void setExpensePayment(UUID budgetId, UUID expenseId, ExpensePaymentRequest payment);

    void recordSettlement(UUID budgetId, RecordSettlementRequest request);

    void voidSettlement(UUID budgetId, UUID settlementId);
}
