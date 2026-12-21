package pt.spendwise.api.budget;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SavingsGoalRepository {
    List<SavingsGoalResponse> findGoals(UUID budgetId);
    List<SavingsReservationResponse> findReservations(UUID budgetId);
    List<SavingsReservationResponse> findReservations(UUID budgetId, UUID periodId, int limit, int offset);
    List<SavingsReservationResponse> findGoalReservations(UUID budgetId, UUID goalId, int limit, int offset);
    List<SavingsGoalTotalResponse> findGoalTotals(UUID budgetId);
    java.math.BigDecimal findPeriodReservationTotal(UUID budgetId, UUID periodId);
    Optional<SavingsGoalResponse> updateGoal(UUID budgetId, UUID goalId, CreateSavingsGoalRequest request);
    Optional<SavingsGoalResponse> setGoalArchived(UUID budgetId, UUID goalId, boolean archived);
    Optional<SavingsGoalResponse> createGoal(UUID budgetId, CreateSavingsGoalRequest request);
    Optional<SavingsReservationResponse> createReservation(UUID budgetId, CreateSavingsReservationRequest request);
}
