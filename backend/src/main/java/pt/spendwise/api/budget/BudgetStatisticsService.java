package pt.spendwise.api.budget;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import pt.spendwise.api.authorization.BudgetAction;
import pt.spendwise.api.authorization.BudgetAuthorizationService;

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

        List<BudgetMonthlyStatisticResponse> months = repository.findMonths(budgetId, year);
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
                repository.findAnnualCategories(budgetId, year),
                repository.findAnnualLabels(budgetId, year));
    }

    public BudgetPeriodStatisticsResponse period(UUID budgetId, UUID periodId) {
        authorizationService.requireAllowed(budgetId, BudgetAction.READ);
        BudgetStatisticsRepository.BudgetMovementTotalsRow totals = repository.findPeriodTotals(budgetId, periodId);
        return new BudgetPeriodStatisticsResponse(
                periodId,
                totals.incomeAmount(),
                totals.expenseAmount(),
                totals.adjustmentAmount(),
                repository.findPeriodCategories(budgetId, periodId),
                repository.findPeriodLabels(budgetId, periodId));
    }
}
