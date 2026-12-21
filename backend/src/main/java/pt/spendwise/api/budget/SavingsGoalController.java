package pt.spendwise.api.budget;

import jakarta.validation.Valid;
import java.net.URI;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/budgets/{budgetId}/savings-goals")
public class SavingsGoalController {
    private final SavingsGoalService service;

    public SavingsGoalController(SavingsGoalService service) {
        this.service = service;
    }

    @GetMapping
    public List<SavingsGoalResponse> listGoals(@PathVariable UUID budgetId) {
        return service.listGoals(budgetId);
    }

    @PostMapping
    public ResponseEntity<SavingsGoalResponse> createGoal(
            @PathVariable UUID budgetId, @Valid @RequestBody CreateSavingsGoalRequest request) {
        SavingsGoalResponse goal = service.createGoal(budgetId, request);
        return ResponseEntity.created(URI.create("/api/v1/budgets/" + budgetId + "/savings-goals/" + goal.id()))
                .body(goal);
    }

    @PutMapping("/{goalId}")
    public SavingsGoalResponse updateGoal(
            @PathVariable UUID budgetId, @PathVariable UUID goalId,
            @Valid @RequestBody CreateSavingsGoalRequest request) {
        return service.updateGoal(budgetId, goalId, request);
    }

    @PostMapping("/{goalId}/archive")
    public SavingsGoalResponse archiveGoal(@PathVariable UUID budgetId, @PathVariable UUID goalId) {
        return service.setGoalArchived(budgetId, goalId, true);
    }

    @PostMapping("/{goalId}/restore")
    public SavingsGoalResponse restoreGoal(@PathVariable UUID budgetId, @PathVariable UUID goalId) {
        return service.setGoalArchived(budgetId, goalId, false);
    }

    @GetMapping("/reservations")
    public List<SavingsReservationResponse> listReservations(
            @PathVariable UUID budgetId,
            @RequestParam UUID periodId,
            @RequestParam(defaultValue = "20") int limit,
            @RequestParam(defaultValue = "0") int offset) {
        return service.listReservations(budgetId, periodId, limit, offset);
    }

    @GetMapping("/{goalId}/reservations")
    public List<SavingsReservationResponse> listGoalReservations(
            @PathVariable UUID budgetId, @PathVariable UUID goalId,
            @RequestParam(defaultValue = "20") int limit,
            @RequestParam(defaultValue = "0") int offset) {
        return service.listGoalReservations(budgetId, goalId, limit, offset);
    }

    @GetMapping("/totals")
    public List<SavingsGoalTotalResponse> listGoalTotals(@PathVariable UUID budgetId) {
        return service.listGoalTotals(budgetId);
    }

    @GetMapping("/reservations/period-total")
    public BigDecimal periodReservationTotal(
            @PathVariable UUID budgetId,
            @RequestParam UUID periodId) {
        return service.periodReservationTotal(budgetId, periodId);
    }

    @PostMapping("/reservations")
    public ResponseEntity<SavingsReservationResponse> reserve(
            @PathVariable UUID budgetId, @Valid @RequestBody CreateSavingsReservationRequest request) {
        SavingsReservationResponse reservation = service.reserve(budgetId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(reservation);
    }
}
