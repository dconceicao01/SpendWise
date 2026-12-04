package pt.spendwise.api.budget;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SavingsGoalRepository {
    List<SavingsGoalResponse> findGoals(UUID budgetId);
    List<SavingsReservationResponse> findReservations(UUID budgetId);
    Optional<SavingsGoalResponse> createGoal(UUID budgetId, CreateSavingsGoalRequest request);
    Optional<SavingsReservationResponse> createReservation(UUID budgetId, CreateSavingsReservationRequest request);
}
