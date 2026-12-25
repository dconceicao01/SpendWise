package pt.spendwise.api.supabase;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Repository;
import org.springframework.web.client.RestClientResponseException;
import pt.spendwise.api.budget.CreateExpenseRequest;
import pt.spendwise.api.settlement.BudgetSettlement;
import pt.spendwise.api.settlement.BudgetSettlementRepository;
import pt.spendwise.api.settlement.ExpensePaymentRequest;
import pt.spendwise.api.settlement.ExpensePayments;
import pt.spendwise.api.settlement.RecordSettlementRequest;
import pt.spendwise.api.settlement.SettlementUnavailableException;

@Repository
public class SupabaseBudgetSettlementRepository implements BudgetSettlementRepository {

    /** What the Data API answers when a function does not exist. */
    private static final String FUNCTION_NOT_FOUND = "PGRST202";
    private static final ParameterizedTypeReference<BudgetSettlement> SETTLEMENT = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<ExpensePayments> PAYMENTS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<UUID> ID = new ParameterizedTypeReference<>() {};

    private final SupabaseDataApiClient dataApiClient;

    public SupabaseBudgetSettlementRepository(SupabaseDataApiClient dataApiClient) {
        this.dataApiClient = dataApiClient;
    }

    @Override
    public BudgetSettlement find(UUID budgetId) {
        return call("get_budget_settlement", Map.of("p_budget_id", budgetId), SETTLEMENT);
    }

    @Override
    public ExpensePayments findExpensePayments(UUID budgetId, UUID periodId) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("p_budget_id", budgetId);
        body.put("p_period_id", periodId);
        return call("list_expense_payments", body, PAYMENTS);
    }

    @Override
    public UUID recordExpense(UUID budgetId, CreateExpenseRequest expense, ExpensePaymentRequest payment) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("p_budget_id", budgetId);
        body.put("p_period_id", expense.periodId());
        body.put("p_category_id", expense.categoryId());
        body.put("p_label_id", expense.labelId());
        body.put("p_amount", expense.amount());
        body.put("p_spent_on", expense.spentOn().toString());
        body.put("p_description", expense.description());
        body.put("p_invoice_status", expense.invoiceStatus().name());
        body.put("p_supplier_nipc", expense.supplierNipc());
        body.put("p_paid_by_member_id", payment.paidByMemberId());
        body.put("p_shares", payment.shares());
        return call("record_shared_expense", body, ID);
    }

    @Override
    public void setExpensePayment(UUID budgetId, UUID expenseId, ExpensePaymentRequest payment) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("p_budget_id", budgetId);
        body.put("p_expense_id", expenseId);
        body.put("p_paid_by_member_id", payment == null ? null : payment.paidByMemberId());
        body.put("p_shares", payment == null ? null : payment.shares());
        call("set_expense_payment", body, ID);
    }

    @Override
    public void recordSettlement(UUID budgetId, RecordSettlementRequest request) {
        call("record_budget_settlement", Map.of(
                "p_budget_id", budgetId,
                "p_from_member_id", request.fromMemberId(),
                "p_to_member_id", request.toMemberId(),
                "p_amount", request.amount()), ID);
    }

    @Override
    public void voidSettlement(UUID budgetId, UUID settlementId) {
        call("void_budget_settlement", Map.of("p_budget_id", budgetId, "p_settlement_id", settlementId), ID);
    }

    private <T> T call(String function, Map<String, Object> body, ParameterizedTypeReference<T> type) {
        try {
            return dataApiClient.callFunction(function, body, type);
        } catch (RestClientResponseException exception) {
            if (exception.getResponseBodyAsString().contains(FUNCTION_NOT_FOUND)) {
                throw new SettlementUnavailableException(exception);
            }
            throw exception;
        }
    }
}
