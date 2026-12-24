package pt.spendwise.api.budget;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ExpenseScheduleRepository {

    List<ExpenseScheduleResponse> findForBudget(UUID budgetId, int limit, int offset);

    Optional<ExpenseScheduleResponse> create(UUID budgetId, CreateExpenseScheduleRequest request);

    Optional<ExpenseScheduleResponse> updateStatus(
            UUID budgetId, UUID scheduleId, IncomeScheduleStatus status);
}
