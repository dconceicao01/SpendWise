package pt.spendwise.api.budget;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pt.spendwise.api.authorization.BudgetAction;
import pt.spendwise.api.authorization.BudgetAuthorizationService;
import pt.spendwise.api.budget.BudgetStatisticsRepository.BudgetMovementTotalsRow;
import pt.spendwise.api.budget.BudgetStatisticsRepository.ExpenseCorrectionRow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class BudgetStatisticsServiceTest {

    private static final UUID BUDGET_ID = UUID.randomUUID();
    private static final UUID PERIOD_ID = UUID.randomUUID();
    private static final UUID FOOD = UUID.randomUUID();
    private static final UUID LEISURE = UUID.randomUUID();
    private static final UUID GROCERIES = UUID.randomUUID();
    private static final UUID CINEMA = UUID.randomUUID();
    private static final List<BudgetLabelExpenseStatisticResponse> LABELS = List.of(
            new BudgetLabelExpenseStatisticResponse(FOOD, GROCERIES, "Groceries", amount("200")),
            new BudgetLabelExpenseStatisticResponse(LEISURE, CINEMA, "Cinema", amount("30")));

    private BudgetStatisticsRepository repository;
    private BudgetStatisticsService service;

    @BeforeEach
    void setUp() {
        repository = mock(BudgetStatisticsRepository.class);
        service = new BudgetStatisticsService(repository, mock(BudgetAuthorizationService.class));
    }

    @Test
    void countsCorrectedExpensesAtTheirNewAmountInThePeriod() {
        when(repository.findPeriodTotals(BUDGET_ID, PERIOD_ID)).thenReturn(
                new BudgetMovementTotalsRow(amount("1000"), amount("230"), amount("190")));
        when(repository.findPeriodCategories(BUDGET_ID, PERIOD_ID)).thenReturn(List.of(
                new BudgetPeriodCategoryStatisticResponse(
                        FOOD, amount("600"), amount("200"), amount("160"), amount("560")),
                new BudgetPeriodCategoryStatisticResponse(
                        LEISURE, amount("400"), amount("30"), amount("30"), amount("400"))));
        when(repository.findPeriodLabels(BUDGET_ID, PERIOD_ID)).thenReturn(LABELS);
        when(repository.findPeriodExpenseCorrections(BUDGET_ID, PERIOD_ID)).thenReturn(List.of(
                correction("2026-12-10", FOOD, GROCERIES, "150"),
                correction("2026-12-11", LEISURE, CINEMA, "30")));

        BudgetPeriodStatisticsResponse statistics = service.period(BUDGET_ID, PERIOD_ID);

        assertThat(statistics.expense()).isEqualByComparingTo("50");
        assertThat(statistics.adjustment()).isEqualByComparingTo("10");
        assertThat(statistics.categories().getFirst().spentAmount()).isEqualByComparingTo("50");
        assertThat(statistics.categories().getFirst().adjustedAmount()).isEqualByComparingTo("10");
        assertThat(statistics.categories().getFirst().balanceAmount()).isEqualByComparingTo("560");
        assertThat(statistics.labels()).singleElement()
                .satisfies(label -> assertThat(label.amount()).isEqualByComparingTo("50"));
    }

    @Test
    void countsCorrectedExpensesInTheirOwnMonthOfTheYear() {
        when(repository.findMonths(BUDGET_ID, 2026)).thenReturn(List.of(
                new BudgetMonthlyStatisticResponse(
                        LocalDate.of(2026, 11, 1), amount("0"), amount("30"), amount("0")),
                new BudgetMonthlyStatisticResponse(
                        LocalDate.of(2026, 12, 1), amount("1000"), amount("200"), amount("-25"))));
        when(repository.findAnnualCategories(BUDGET_ID, 2026)).thenReturn(List.of(
                new BudgetCategoryExpenseStatisticResponse(FOOD, amount("200")),
                new BudgetCategoryExpenseStatisticResponse(LEISURE, amount("30"))));
        when(repository.findAnnualLabels(BUDGET_ID, 2026)).thenReturn(LABELS);
        when(repository.findAnnualExpenseCorrections(BUDGET_ID, 2026)).thenReturn(List.of(
                correction("2026-12-10", FOOD, GROCERIES, "-25")));

        BudgetAnnualStatisticsResponse statistics = service.annual(BUDGET_ID, 2026);

        assertThat(statistics.expense()).isEqualByComparingTo("255");
        assertThat(statistics.adjustment()).isEqualByComparingTo("0");
        assertThat(statistics.months()).extracting(month -> month.expenseAmount().intValue())
                .containsExactly(30, 225);
        assertThat(statistics.categories()).extracting(category -> category.amount().intValue())
                .containsExactly(225, 30);
        assertThat(statistics.labels()).extracting(label -> label.amount().intValue())
                .containsExactly(225, 30);
    }

    @Test
    void checksTheMembershipBeforeReadingTheOverview() {
        BudgetAuthorizationService authorization = mock(BudgetAuthorizationService.class);
        doThrow(new IllegalStateException("denied")).when(authorization).requireAllowed(BUDGET_ID, BudgetAction.READ);

        assertThatThrownBy(() -> new BudgetStatisticsService(repository, authorization)
                        .overview(BUDGET_ID, PERIOD_ID, LocalDate.of(2026, 12, 18)))
                .hasMessage("denied");
        verifyNoInteractions(repository);
    }

    private static ExpenseCorrectionRow correction(String date, UUID category, UUID label, String delta) {
        return new ExpenseCorrectionRow(LocalDate.parse(date), category, label, amount(delta));
    }

    private static BigDecimal amount(String value) {
        return new BigDecimal(value);
    }
}
