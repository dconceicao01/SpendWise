package pt.spendwise.api.budget;

import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientResponseException;
import pt.spendwise.api.authorization.BudgetAction;
import pt.spendwise.api.authorization.BudgetAuthorizationService;

@Service
public class SavingsGoalService {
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

    public SavingsGoalResponse createGoal(UUID budgetId, CreateSavingsGoalRequest request) {
        authorizationService.requireAllowed(budgetId, BudgetAction.MANAGE_SAVINGS);
        try {
            return repository.createGoal(budgetId, request)
                    .orElseThrow(() -> new IllegalStateException("Created savings goal is not visible"));
        } catch (RestClientResponseException exception) {
            throw BudgetDomainErrors.translate(exception, "Savings goal is invalid or automatic percentages exceed 100");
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
