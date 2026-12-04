package pt.spendwise.api.supabase;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Repository;
import pt.spendwise.api.budget.CreateSavingsGoalRequest;
import pt.spendwise.api.budget.CreateSavingsReservationRequest;
import pt.spendwise.api.budget.SavingsGoalRepository;
import pt.spendwise.api.budget.SavingsGoalResponse;
import pt.spendwise.api.budget.SavingsReservationResponse;

@Repository
public class SupabaseSavingsGoalRepository implements SavingsGoalRepository {
    private static final String GOAL_COLUMNS = "id,budget_id,name,target_amount,target_date,automatic_percentage,archived_at,created_at,updated_at";
    private static final String RESERVATION_COLUMNS = "id,budget_id,goal_id,period_id,reservation_type,amount,percentage_snapshot,created_at";
    private static final ParameterizedTypeReference<List<SavingsGoalResponse>> GOAL_ROWS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<SavingsReservationResponse>> RESERVATION_ROWS = new ParameterizedTypeReference<>() {};
    private final SupabaseDataApiClient dataApiClient;

    public SupabaseSavingsGoalRepository(SupabaseDataApiClient dataApiClient) {
        this.dataApiClient = dataApiClient;
    }

    @Override
    public List<SavingsGoalResponse> findGoals(UUID budgetId) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", GOAL_COLUMNS);
        query.put("budget_id", "eq." + budgetId);
        query.put("archived_at", "is.null");
        query.put("order", "created_at.asc");
        List<SavingsGoalResponse> rows = dataApiClient.request(HttpMethod.GET, "savings_goals", query, null, GOAL_ROWS);
        return rows == null ? List.of() : List.copyOf(rows);
    }

    @Override
    public List<SavingsReservationResponse> findReservations(UUID budgetId) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", RESERVATION_COLUMNS);
        query.put("budget_id", "eq." + budgetId);
        query.put("order", "created_at.asc");
        List<SavingsReservationResponse> rows = dataApiClient.request(HttpMethod.GET, "savings_goal_reservations", query, null, RESERVATION_ROWS);
        return rows == null ? List.of() : List.copyOf(rows);
    }

    @Override
    public Optional<SavingsGoalResponse> createGoal(UUID budgetId, CreateSavingsGoalRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("budget_id", budgetId);
        body.put("name", request.name().strip());
        body.put("target_amount", request.targetAmount());
        body.put("target_date", request.targetDate());
        body.put("automatic_percentage", request.automaticPercentage());
        Map<String, String> query = Map.of("select", GOAL_COLUMNS);
        return first(dataApiClient.requestReturningRepresentation(HttpMethod.POST, "savings_goals", query, body, GOAL_ROWS));
    }

    @Override
    public Optional<SavingsReservationResponse> createReservation(UUID budgetId, CreateSavingsReservationRequest request) {
        Map<String, Object> body = Map.of(
                "budget_id", budgetId,
                "goal_id", request.goalId(),
                "period_id", request.periodId(),
                "reservation_type", "MANUAL",
                "amount", request.amount());
        Map<String, String> query = Map.of("select", RESERVATION_COLUMNS);
        return first(dataApiClient.requestReturningRepresentation(
                HttpMethod.POST, "savings_goal_reservations", query, body, RESERVATION_ROWS));
    }

    private static <T> Optional<T> first(List<T> rows) {
        return rows == null ? Optional.empty() : rows.stream().findFirst();
    }
}
