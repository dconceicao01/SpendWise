package pt.spendwise.api.supabase;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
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
import pt.spendwise.api.budget.SavingsGoalTotalResponse;
import pt.spendwise.api.budget.SavingsGoalResponse;
import pt.spendwise.api.budget.SavingsReservationResponse;

@Repository
public class SupabaseSavingsGoalRepository implements SavingsGoalRepository {
    // configuration_effective_on only exists after migration 20261221103211. Naming it makes every
    // goal request fail on a database without it; "*" returns it only when it is there.
    private static final String GOAL_COLUMNS = "*";
    private static final String RESERVATION_COLUMNS = "id,budget_id,goal_id,period_id,reservation_type,amount,percentage_snapshot,created_at";
    private static final ParameterizedTypeReference<List<SavingsGoalResponse>> GOAL_ROWS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<SavingsReservationResponse>> RESERVATION_ROWS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<SavingsGoalTotalResponse>> GOAL_TOTAL_ROWS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<ReservationTotalRow>> RESERVATION_TOTAL_ROWS = new ParameterizedTypeReference<>() {};
    private final SupabaseDataApiClient dataApiClient;

    public SupabaseSavingsGoalRepository(SupabaseDataApiClient dataApiClient) {
        this.dataApiClient = dataApiClient;
    }

    @Override
    public List<SavingsGoalResponse> findGoals(UUID budgetId) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", GOAL_COLUMNS);
        query.put("budget_id", "eq." + budgetId);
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
    public List<SavingsReservationResponse> findReservations(UUID budgetId, UUID periodId, int limit, int offset) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", RESERVATION_COLUMNS);
        query.put("budget_id", "eq." + budgetId);
        query.put("period_id", "eq." + periodId);
        query.put("order", "created_at.desc,id.desc");
        query.put("limit", Integer.toString(limit));
        query.put("offset", Integer.toString(offset));
        List<SavingsReservationResponse> rows = dataApiClient.request(HttpMethod.GET, "savings_goal_reservations", query, null, RESERVATION_ROWS);
        return rows == null ? List.of() : List.copyOf(rows);
    }

    @Override
    public List<SavingsReservationResponse> findGoalReservations(UUID budgetId, UUID goalId, int limit, int offset) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", RESERVATION_COLUMNS);
        query.put("budget_id", "eq." + budgetId);
        query.put("goal_id", "eq." + goalId);
        query.put("order", "created_at.desc,id.desc");
        query.put("limit", Integer.toString(limit));
        query.put("offset", Integer.toString(offset));
        List<SavingsReservationResponse> rows = dataApiClient.request(HttpMethod.GET, "savings_goal_reservations", query, null, RESERVATION_ROWS);
        return rows == null ? List.of() : List.copyOf(rows);
    }

    @Override
    public List<SavingsGoalTotalResponse> findGoalTotals(UUID budgetId) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", "goal_id,reserved_amount");
        query.put("budget_id", "eq." + budgetId);
        List<SavingsGoalTotalResponse> rows = dataApiClient.request(HttpMethod.GET, "budget_savings_goal_totals", query, null, GOAL_TOTAL_ROWS);
        return rows == null ? List.of() : List.copyOf(rows);
    }

    @Override
    public BigDecimal findPeriodReservationTotal(UUID budgetId, UUID periodId) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", "reserved_amount");
        query.put("budget_id", "eq." + budgetId);
        query.put("period_id", "eq." + periodId);
        query.put("limit", "1");
        List<ReservationTotalRow> rows = dataApiClient.request(
                HttpMethod.GET, "budget_period_savings_reservation_totals", query, null, RESERVATION_TOTAL_ROWS);
        return rows == null ? BigDecimal.ZERO : rows.stream().findFirst()
                .map(ReservationTotalRow::reservedAmount).orElse(BigDecimal.ZERO);
    }

    @Override
    public Optional<SavingsGoalResponse> updateGoal(UUID budgetId, UUID goalId, CreateSavingsGoalRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", request.name().strip());
        body.put("target_amount", request.targetAmount());
        body.put("target_date", request.targetDate());
        body.put("automatic_percentage", request.automaticPercentage());
        return patchGoal(budgetId, goalId, body);
    }

    @Override
    public Optional<SavingsGoalResponse> setGoalArchived(UUID budgetId, UUID goalId, boolean archived) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("archived_at", archived ? java.time.Instant.now().toString() : null);
        return patchGoal(budgetId, goalId, body);
    }

    private Optional<SavingsGoalResponse> patchGoal(UUID budgetId, UUID goalId, Map<String, Object> body) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", GOAL_COLUMNS);
        query.put("budget_id", "eq." + budgetId);
        query.put("id", "eq." + goalId);
        return first(dataApiClient.requestReturningRepresentation(
                HttpMethod.PATCH, "savings_goals", query, body, GOAL_ROWS));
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

    private record ReservationTotalRow(@JsonProperty("reserved_amount") BigDecimal reservedAmount) {
    }
}
