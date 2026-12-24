package pt.spendwise.api.supabase;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Repository;
import org.springframework.web.client.RestClientResponseException;
import pt.spendwise.api.budget.CreateExpenseScheduleRequest;
import pt.spendwise.api.budget.ExpenseScheduleRepository;
import pt.spendwise.api.budget.ExpenseScheduleResponse;
import pt.spendwise.api.budget.ExpenseSchedulesUnavailableException;
import pt.spendwise.api.budget.IncomeScheduleStatus;

@Repository
public class SupabaseExpenseScheduleRepository implements ExpenseScheduleRepository {

    private static final String SELECT_SCHEDULE =
            "id,budget_id,category_id,label_id,created_by_member_id,amount,description,frequency,monthly_short_month_behavior,start_date,end_date,next_occurrence_on,status,created_at,updated_at";
    private static final ParameterizedTypeReference<List<ExpenseScheduleResponse>> SCHEDULE_ROWS =
            new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<UUID> UUID_RESULT =
            new ParameterizedTypeReference<>() {};

    private final SupabaseDataApiClient dataApiClient;

    public SupabaseExpenseScheduleRepository(SupabaseDataApiClient dataApiClient) {
        this.dataApiClient = dataApiClient;
    }

    @Override
    public List<ExpenseScheduleResponse> findForBudget(UUID budgetId, int limit, int offset) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", SELECT_SCHEDULE);
        query.put("budget_id", "eq." + budgetId);
        query.put("order", "next_occurrence_on.asc,created_at.desc,id.asc");
        query.put("limit", Integer.toString(limit));
        query.put("offset", Integer.toString(offset));
        return findRows(query);
    }

    @Override
    public Optional<ExpenseScheduleResponse> create(UUID budgetId, CreateExpenseScheduleRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("p_budget_id", budgetId);
        body.put("p_category_id", request.categoryId());
        body.put("p_label_id", request.labelId());
        body.put("p_amount", request.amount());
        body.put("p_frequency", request.frequency().name());
        body.put("p_start_date", request.startDate().toString());
        body.put("p_end_date", request.endDate() == null ? null : request.endDate().toString());
        body.put("p_monthly_short_month_behavior", request.monthlyShortMonthBehavior().name());
        body.put("p_description", request.description());
        UUID id = whenAvailable(
                () -> dataApiClient.callFunction("create_expense_schedule", body, UUID_RESULT));
        return id == null ? Optional.empty() : findById(budgetId, id);
    }

    @Override
    public Optional<ExpenseScheduleResponse> updateStatus(
            UUID budgetId, UUID scheduleId, IncomeScheduleStatus status) {
        UUID id = whenAvailable(() -> dataApiClient.callFunction(
                "update_expense_schedule_status",
                Map.of("p_budget_id", budgetId, "p_schedule_id", scheduleId, "p_status", status.name()),
                UUID_RESULT));
        return id == null ? Optional.empty() : findById(budgetId, id);
    }

    private Optional<ExpenseScheduleResponse> findById(UUID budgetId, UUID scheduleId) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", SELECT_SCHEDULE);
        query.put("budget_id", "eq." + budgetId);
        query.put("id", "eq." + scheduleId);
        query.put("limit", "1");
        return findRows(query).stream().findFirst();
    }

    private List<ExpenseScheduleResponse> findRows(Map<String, String> query) {
        List<ExpenseScheduleResponse> rows = whenAvailable(
                () -> dataApiClient.request(HttpMethod.GET, "expense_schedules", query, null, SCHEDULE_ROWS));
        return rows == null ? List.of() : List.copyOf(rows);
    }

    /**
     * The API is deployed on merge, while migrations are applied by hand. Until
     * 20261224220500 reaches a database, the Data API answers that the table
     * (PGRST205, 42P01) or function (PGRST202) does not exist.
     */
    private <T> T whenAvailable(Supplier<T> request) {
        try {
            return request.get();
        } catch (RestClientResponseException exception) {
            String response = exception.getResponseBodyAsString();
            if (response.contains("PGRST205") || response.contains("PGRST202") || response.contains("42P01")) {
                throw new ExpenseSchedulesUnavailableException();
            }
            throw exception;
        }
    }
}
