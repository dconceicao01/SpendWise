package pt.spendwise.api.settlement;

import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import pt.spendwise.api.authorization.BudgetAction;
import pt.spendwise.api.authorization.BudgetAuthorizationService;
import pt.spendwise.api.budget.CreateExpenseRequest;

/** Who paid the expenses of a shared budget, and who owes whom. It never moves money. */
@Service
public class BudgetSettlementService {

    private final BudgetSettlementRepository repository;
    private final BudgetAuthorizationService authorizationService;

    public BudgetSettlementService(
            BudgetSettlementRepository repository, BudgetAuthorizationService authorizationService) {
        this.repository = repository;
        this.authorizationService = authorizationService;
    }

    public BudgetSettlementResponse get(UUID budgetId) {
        return find(budgetId).map(BudgetSettlementResponse::of).orElse(BudgetSettlementResponse.UNAVAILABLE);
    }

    /** Empty while the database does not support balances, so that the rest of the app keeps working. */
    public Optional<BudgetSettlement> find(UUID budgetId) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        try {
            return Optional.of(translatingErrors(() -> repository.find(budgetId)));
        } catch (SettlementUnavailableException exception) {
            return Optional.empty();
        }
    }

    public ExpensePayments listExpensePayments(UUID budgetId, UUID periodId) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        try {
            return translatingErrors(() -> repository.findExpensePayments(budgetId, periodId));
        } catch (SettlementUnavailableException exception) {
            return ExpensePayments.NONE;
        }
    }

    public UUID recordExpense(UUID budgetId, CreateExpenseRequest expense, ExpensePaymentRequest payment) {
        return write(budgetId, () -> repository.recordExpense(budgetId, expense, payment));
    }

    public void setExpensePayment(UUID budgetId, UUID expenseId, ExpensePaymentRequest payment) {
        write(budgetId, () -> {
            repository.setExpensePayment(budgetId, expenseId, payment);
            return null;
        });
    }

    public BudgetSettlementResponse recordSettlement(UUID budgetId, RecordSettlementRequest request) {
        return write(budgetId, () -> {
            repository.recordSettlement(budgetId, request);
            return BudgetSettlementResponse.of(repository.find(budgetId));
        });
    }

    public BudgetSettlementResponse voidSettlement(UUID budgetId, UUID settlementId) {
        return write(budgetId, () -> {
            repository.voidSettlement(budgetId, settlementId);
            return BudgetSettlementResponse.of(repository.find(budgetId));
        });
    }

    private <T> T write(UUID budgetId, Supplier<T> operation) {
        authorizationService.requireAllowed(budgetId, BudgetAction.RECORD_MOVEMENT);
        try {
            return translatingErrors(operation);
        } catch (SettlementUnavailableException exception) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Settling up is not available yet");
        }
    }

    private static <T> T translatingErrors(Supplier<T> operation) {
        try {
            return operation.get();
        } catch (RestClientResponseException exception) {
            String response = exception.getResponseBodyAsString();
            int status = exception.getStatusCode().value();
            if (status == 401 || status == 403 || response.contains("42501")) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Budget access denied");
            }
            if (response.contains("P0002")) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Record not found");
            }
            if (status == 409 || response.contains("23514") || response.contains("23503")) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "The record does not match the current balances");
            }
            if (response.contains("22023")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Payment details are invalid");
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Balances could not be reached");
        }
    }
}
