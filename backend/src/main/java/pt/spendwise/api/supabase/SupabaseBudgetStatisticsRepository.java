package pt.spendwise.api.supabase;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Repository;
import pt.spendwise.api.budget.BudgetCategoryExpenseStatisticResponse;
import pt.spendwise.api.budget.BudgetLabelExpenseStatisticResponse;
import pt.spendwise.api.budget.BudgetMonthlyStatisticResponse;
import pt.spendwise.api.budget.BudgetPeriodCategoryStatisticResponse;
import pt.spendwise.api.budget.BudgetStatisticsOverview;
import pt.spendwise.api.budget.BudgetStatisticsRepository;

@Repository
public class SupabaseBudgetStatisticsRepository implements BudgetStatisticsRepository {
    private static final ParameterizedTypeReference<List<BudgetMonthlyStatisticResponse>> MONTH_ROWS =
            new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<BudgetCategoryExpenseStatisticResponse>> CATEGORY_ROWS =
            new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<BudgetLabelExpenseStatisticResponse>> LABEL_ROWS =
            new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<BudgetPeriodCategoryStatisticResponse>> PERIOD_CATEGORY_ROWS =
            new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<PeriodMovementRow>> PERIOD_MOVEMENT_ROWS =
            new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<CorrectionRow>> CORRECTION_ROWS =
            new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<BudgetStatisticsOverview> OVERVIEW =
            new ParameterizedTypeReference<>() {};
    private static final int CORRECTION_PAGE_SIZE = 500;

    private final SupabaseDataApiClient dataApiClient;

    public SupabaseBudgetStatisticsRepository(SupabaseDataApiClient dataApiClient) {
        this.dataApiClient = dataApiClient;
    }

    @Override
    public List<BudgetMonthlyStatisticResponse> findMonths(UUID budgetId, int year) {
        LocalDate start = LocalDate.of(year, 1, 1);
        LocalDate end = start.plusYears(1);
        Map<String, String> query = budgetQuery(budgetId, "month_start, income_amount, expense_amount, adjustment_amount");
        query.put("month_start", "gte." + start);
        query.put("order", "month_start.asc");
        query.put("and", "(month_start.lt." + end + ")");
        return rows(dataApiClient.request(HttpMethod.GET, "budget_monthly_movement_statistics", query, null, MONTH_ROWS));
    }

    @Override
    public List<BudgetCategoryExpenseStatisticResponse> findAnnualCategories(UUID budgetId, int year) {
        Map<String, String> query = budgetQuery(budgetId, "category_id, amount:spent_amount");
        query.put("year", "eq." + year);
        query.put("order", "spent_amount.desc,category_id.asc");
        return rows(dataApiClient.request(HttpMethod.GET, "budget_annual_category_statistics", query, null, CATEGORY_ROWS));
    }

    @Override
    public List<BudgetLabelExpenseStatisticResponse> findAnnualLabels(UUID budgetId, int year) {
        Map<String, String> query = budgetQuery(budgetId, "category_id, label_id, label_name, amount:spent_amount");
        query.put("year", "eq." + year);
        query.put("order", "spent_amount.desc,label_name.asc");
        return rows(dataApiClient.request(HttpMethod.GET, "budget_annual_label_statistics", query, null, LABEL_ROWS));
    }

    @Override
    public BudgetMovementTotalsRow findPeriodTotals(UUID budgetId, UUID periodId) {
        Map<String, String> query = budgetQuery(budgetId, "income_amount, expense_amount, adjustment_amount");
        query.put("period_id", "eq." + periodId);
        query.put("limit", "1");
        return rows(dataApiClient.request(HttpMethod.GET, "budget_period_movement_statistics", query, null, PERIOD_MOVEMENT_ROWS))
                .stream()
                .findFirst()
                .map(row -> new BudgetMovementTotalsRow(row.incomeAmount(), row.expenseAmount(), row.adjustmentAmount()))
                .orElse(new BudgetMovementTotalsRow(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO));
    }

    @Override
    public List<BudgetPeriodCategoryStatisticResponse> findPeriodCategories(UUID budgetId, UUID periodId) {
        Map<String, String> query = budgetQuery(budgetId, "category_id, allocated_amount, spent_amount, adjusted_amount, balance_amount");
        query.put("period_id", "eq." + periodId);
        query.put("order", "category_id.asc");
        return rows(dataApiClient.request(HttpMethod.GET, "budget_period_category_statistics", query, null, PERIOD_CATEGORY_ROWS));
    }

    @Override
    public List<BudgetLabelExpenseStatisticResponse> findPeriodLabels(UUID budgetId, UUID periodId) {
        Map<String, String> query = budgetQuery(budgetId, "category_id, label_id, label_name, amount:spent_amount");
        query.put("period_id", "eq." + periodId);
        query.put("order", "spent_amount.desc,label_name.asc");
        return rows(dataApiClient.request(HttpMethod.GET, "budget_period_label_statistics", query, null, LABEL_ROWS));
    }

    @Override
    public BudgetStatisticsOverview findOverview(UUID budgetId, UUID periodId, LocalDate today) {
        return dataApiClient.callFunction(
                "budget_statistics_overview",
                Map.of("p_budget_id", budgetId, "p_period_id", periodId, "p_today", today.toString()),
                OVERVIEW);
    }

    @Override
    public List<ExpenseCorrectionRow> findAnnualExpenseCorrections(UUID budgetId, int year) {
        LocalDate start = LocalDate.of(year, 1, 1);
        return findExpenseCorrections(
                budgetId, "and", "(occurred_on.gte." + start + ",occurred_on.lt." + start.plusYears(1) + ")");
    }

    @Override
    public List<ExpenseCorrectionRow> findPeriodExpenseCorrections(UUID budgetId, UUID periodId) {
        return findExpenseCorrections(budgetId, "period_id", "eq." + periodId);
    }

    private List<ExpenseCorrectionRow> findExpenseCorrections(UUID budgetId, String filter, String value) {
        List<ExpenseCorrectionRow> corrections = new ArrayList<>();
        List<CorrectionRow> page;
        do {
            Map<String, String> query = budgetQuery(
                    budgetId, "occurred_on,category_id,amount_delta,expense:expense_entries(label_id)");
            query.put("corrected_expense_entry_id", "not.is.null");
            query.put(filter, value);
            query.put("order", "id.asc");
            query.put("limit", String.valueOf(CORRECTION_PAGE_SIZE));
            query.put("offset", String.valueOf(corrections.size()));
            page = rows(dataApiClient.request(HttpMethod.GET, "budget_adjustments", query, null, CORRECTION_ROWS));
            page.forEach(row -> corrections.add(new ExpenseCorrectionRow(
                    row.occurredOn(), row.categoryId(), row.expense().labelId(), row.amountDelta())));
        } while (page.size() == CORRECTION_PAGE_SIZE);
        return corrections;
    }

    private Map<String, String> budgetQuery(UUID budgetId, String select) {
        Map<String, String> query = new LinkedHashMap<>();
        query.put("select", select);
        query.put("budget_id", "eq." + budgetId);
        return query;
    }

    private static <T> List<T> rows(List<T> value) {
        return value == null ? List.of() : List.copyOf(value);
    }

    private record CorrectionRow(
            @JsonProperty("occurred_on") LocalDate occurredOn,
            @JsonProperty("category_id") UUID categoryId,
            @JsonProperty("amount_delta") BigDecimal amountDelta,
            CorrectedExpenseRow expense) {
    }

    private record CorrectedExpenseRow(@JsonProperty("label_id") UUID labelId) {
    }

    private record PeriodMovementRow(
            @JsonProperty("income_amount") BigDecimal incomeAmount,
            @JsonProperty("expense_amount") BigDecimal expenseAmount,
            @JsonProperty("adjustment_amount") BigDecimal adjustmentAmount) {
    }
}
