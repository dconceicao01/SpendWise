package pt.spendwise.api.budget;

import java.time.LocalDate;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/budgets/{budgetId}/statistics")
public class BudgetStatisticsController {
    private final BudgetStatisticsService service;

    public BudgetStatisticsController(BudgetStatisticsService service) {
        this.service = service;
    }

    @GetMapping("/annual")
    public BudgetAnnualStatisticsResponse annual(
            @PathVariable UUID budgetId,
            @RequestParam int year) {
        return service.annual(budgetId, year);
    }

    @GetMapping("/period")
    public BudgetPeriodStatisticsResponse period(
            @PathVariable UUID budgetId,
            @RequestParam UUID periodId) {
        return service.period(budgetId, periodId);
    }

    @GetMapping("/overview")
    public BudgetStatisticsOverview overview(
            @PathVariable UUID budgetId,
            @RequestParam UUID periodId,
            @RequestParam LocalDate today) {
        return service.overview(budgetId, periodId, today);
    }
}
