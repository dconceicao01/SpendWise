package pt.spendwise.api.budget;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import java.util.function.Predicate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import pt.spendwise.api.authorization.BudgetAction;
import pt.spendwise.api.authorization.BudgetAuthorizationService;
import pt.spendwise.api.budget.BudgetStatisticsRepository.ExpenseCorrectionRow;

@Service
public class BudgetStatisticsService {
    private final BudgetStatisticsRepository repository;
    private final BudgetAuthorizationService authorizationService;

    public BudgetStatisticsService(
            BudgetStatisticsRepository repository,
            BudgetAuthorizationService authorizationService) {
        this.repository = repository;
        this.authorizationService = authorizationService;
    }

    public BudgetAnnualStatisticsResponse annual(UUID budgetId, int year) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        try {
            if (year < 1 || year > 9998) throw new DateTimeException("Unsupported year");
            LocalDate.of(year, 1, 1);
        } catch (DateTimeException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Statistics year is invalid");
        }

        List<ExpenseCorrectionRow> corrections = repository.findAnnualExpenseCorrections(budgetId, year);
        List<BudgetMonthlyStatisticResponse> months = repository.findMonths(budgetId, year).stream()
                .map(month -> {
                    BigDecimal corrected = total(corrections, correction ->
                            YearMonth.from(correction.occurredOn()).equals(YearMonth.from(month.monthStart())));
                    return new BudgetMonthlyStatisticResponse(
                            month.monthStart(),
                            month.incomeAmount(),
                            month.expenseAmount().subtract(corrected),
                            month.adjustmentAmount().subtract(corrected));
                })
                .toList();
        BigDecimal income = months.stream().map(BudgetMonthlyStatisticResponse::incomeAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal expense = months.stream().map(BudgetMonthlyStatisticResponse::expenseAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal adjustment = months.stream().map(BudgetMonthlyStatisticResponse::adjustmentAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new BudgetAnnualStatisticsResponse(
                year,
                income,
                expense,
                adjustment,
                months,
                repository.findAnnualCategories(budgetId, year).stream()
                        .map(category -> new BudgetCategoryExpenseStatisticResponse(
                                category.categoryId(),
                                category.amount().subtract(total(corrections, inCategory(category.categoryId())))))
                        .toList(),
                correctLabels(repository.findAnnualLabels(budgetId, year), corrections));
    }

    public BudgetPeriodStatisticsResponse period(UUID budgetId, UUID periodId) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        List<ExpenseCorrectionRow> corrections = repository.findPeriodExpenseCorrections(budgetId, periodId);
        BigDecimal corrected = total(corrections, correction -> true);
        BudgetStatisticsRepository.BudgetMovementTotalsRow totals = repository.findPeriodTotals(budgetId, periodId);
        return new BudgetPeriodStatisticsResponse(
                periodId,
                totals.incomeAmount(),
                totals.expenseAmount().subtract(corrected),
                totals.adjustmentAmount().subtract(corrected),
                repository.findPeriodCategories(budgetId, periodId).stream()
                        .map(category -> {
                            BigDecimal categoryCorrected = total(corrections, inCategory(category.categoryId()));
                            return new BudgetPeriodCategoryStatisticResponse(
                                    category.categoryId(),
                                    category.allocatedAmount(),
                                    category.spentAmount().subtract(categoryCorrected),
                                    category.adjustedAmount().subtract(categoryCorrected),
                                    category.balanceAmount());
                        })
                        .toList(),
                correctLabels(repository.findPeriodLabels(budgetId, periodId), corrections));
    }

    /** The day comes from the person's device, since the server is in another time zone. */
    public BudgetStatisticsOverview overview(UUID budgetId, UUID periodId, LocalDate today) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        return repository.findOverview(budgetId, periodId, today);
    }

    /**
     * The database views count a corrected expense at its first amount and the
     * correction as an adjustment. Here the correction moves into the expense, so
     * totals show what was really spent and what is left stays the same.
     */
    private static List<BudgetLabelExpenseStatisticResponse> correctLabels(
            List<BudgetLabelExpenseStatisticResponse> labels, List<ExpenseCorrectionRow> corrections) {
        return labels.stream()
                .map(label -> new BudgetLabelExpenseStatisticResponse(
                        label.categoryId(),
                        label.labelId(),
                        label.labelName(),
                        label.amount().subtract(
                                total(corrections, correction -> label.labelId().equals(correction.labelId())))))
                .filter(label -> label.amount().signum() != 0)
                .toList();
    }

    private static Predicate<ExpenseCorrectionRow> inCategory(UUID categoryId) {
        return correction -> categoryId.equals(correction.categoryId());
    }

    private static BigDecimal total(
            List<ExpenseCorrectionRow> corrections, Predicate<ExpenseCorrectionRow> included) {
        return corrections.stream()
                .filter(included)
                .map(ExpenseCorrectionRow::amountDelta)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
