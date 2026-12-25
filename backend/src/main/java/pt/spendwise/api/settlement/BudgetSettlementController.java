package pt.spendwise.api.settlement;

import jakarta.validation.Valid;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/budgets/{budgetId}/settlement")
public class BudgetSettlementController {

    private final BudgetSettlementService service;

    public BudgetSettlementController(BudgetSettlementService service) {
        this.service = service;
    }

    @GetMapping
    public BudgetSettlementResponse get(@PathVariable UUID budgetId) {
        return service.get(budgetId);
    }

    @GetMapping("/expenses")
    public ExpensePayments listExpensePayments(@PathVariable UUID budgetId, @RequestParam UUID periodId) {
        return service.listExpensePayments(budgetId, periodId);
    }

    @PostMapping("/expenses")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, UUID> recordExpense(
            @PathVariable UUID budgetId, @Valid @RequestBody CreateSharedExpenseRequest request) {
        return Map.of("id", service.recordExpense(budgetId, request.expense(), request.payment()));
    }

    @PutMapping("/expenses/{expenseId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setExpensePayment(
            @PathVariable UUID budgetId,
            @PathVariable UUID expenseId,
            @Valid @RequestBody ExpensePaymentRequest request) {
        service.setExpensePayment(budgetId, expenseId, request);
    }

    @DeleteMapping("/expenses/{expenseId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void clearExpensePayment(@PathVariable UUID budgetId, @PathVariable UUID expenseId) {
        service.setExpensePayment(budgetId, expenseId, null);
    }

    @PostMapping("/payments")
    @ResponseStatus(HttpStatus.CREATED)
    public BudgetSettlementResponse recordSettlement(
            @PathVariable UUID budgetId, @Valid @RequestBody RecordSettlementRequest request) {
        return service.recordSettlement(budgetId, request);
    }

    @PostMapping("/payments/{settlementId}/undo")
    public BudgetSettlementResponse undoSettlement(@PathVariable UUID budgetId, @PathVariable UUID settlementId) {
        return service.voidSettlement(budgetId, settlementId);
    }
}
