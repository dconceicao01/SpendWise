package pt.spendwise.api.budget;

import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import pt.spendwise.api.authorization.BudgetAction;
import pt.spendwise.api.authorization.BudgetAuthorizationService;

@Service
public class SavingsGoalService {
    private static final int MAX_PAGE_SIZE = 100;
    private final SavingsGoalRepository repository;
    private final BudgetAuthorizationService authorizationService;

    public SavingsGoalService(SavingsGoalRepository repository, BudgetAuthorizationService authorizationService) {
        this.repository = repository;
        this.authorizationService = authorizationService;
    }

    public List<SavingsGoalResponse> listGoals(UUID budgetId) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        return repository.findGoals(budgetId);
    }

    public List<SavingsReservationResponse> listReservations(UUID budgetId) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        return repository.findReservations(budgetId);
    }

    public List<SavingsReservationResponse> listReservations(UUID budgetId, UUID periodId, int limit, int offset) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        if (periodId == null || limit < 1 || offset < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Reservation page is invalid");
        }
        return repository.findReservations(budgetId, periodId, Math.min(limit, MAX_PAGE_SIZE), offset);
    }

    public List<SavingsReservationResponse> listGoalReservations(UUID budgetId, UUID goalId, int limit, int offset) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        if (goalId == null || limit < 1 || offset < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Reservation page is invalid");
        }
        return repository.findGoalReservations(budgetId, goalId, Math.min(limit, MAX_PAGE_SIZE), offset);
    }

    public List<SavingsGoalTotalResponse> listGoalTotals(UUID budgetId) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        return repository.findGoalTotals(budgetId);
    }

    public java.math.BigDecimal periodReservationTotal(UUID budgetId, UUID periodId) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        if (periodId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Period is required");
        }
        return repository.findPeriodReservationTotal(budgetId, periodId);
    }

    public SavingsGoalResponse createGoal(UUID budgetId, CreateSavingsGoalRequest request) {
        authorizationService.requireAllowed(budgetId, BudgetAction.MANAGE_SAVINGS);
        try {
            return repository.createGoal(budgetId, request)
                    .orElseThrow(() -> new IllegalStateException("Created savings goal is not visible"));
        } catch (RestClientResponseException exception) {
            throw BudgetDomainErrors.translate(exception, "Savings goal is invalid or automatic percentages exceed 100");
        }
    }

    public SavingsGoalResponse updateGoal(UUID budgetId, UUID goalId, CreateSavingsGoalRequest request) {
        authorizationService.requireAllowed(budgetId, BudgetAction.MANAGE_SAVINGS);
        try {
            return repository.updateGoal(budgetId, goalId, request)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Savings goal not found"));
        } catch (RestClientResponseException exception) {
            throw BudgetDomainErrors.translate(exception, "Savings goal configuration is invalid");
        }
    }

    public SavingsGoalResponse setGoalArchived(UUID budgetId, UUID goalId, boolean archived) {
        authorizationService.requireAllowed(budgetId, BudgetAction.MANAGE_SAVINGS);
        try {
            return repository.setGoalArchived(budgetId, goalId, archived)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Savings goal not found"));
        } catch (RestClientResponseException exception) {
            throw BudgetDomainErrors.translate(exception, "Savings goal configuration is invalid");
        }
    }

    public SavingsReservationResponse reserve(UUID budgetId, CreateSavingsReservationRequest request) {
        authorizationService.requireAllowed(budgetId, BudgetAction.MANAGE_SAVINGS);
        try {
            return repository.createReservation(budgetId, request)
                    .orElseThrow(() -> new IllegalStateException("Created reservation is not visible"));
        } catch (RestClientResponseException exception) {
            throw BudgetDomainErrors.translate(exception, "Reservation exceeds the unspent amount in this period");
        }
    }
}
