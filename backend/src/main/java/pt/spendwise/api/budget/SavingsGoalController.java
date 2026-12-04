package pt.spendwise.api.budget;

import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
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

    @GetMapping("/reservations")
    public List<SavingsReservationResponse> listReservations(@PathVariable UUID budgetId) {
        return service.listReservations(budgetId);
    }

    @PostMapping("/reservations")
    public ResponseEntity<SavingsReservationResponse> reserve(
            @PathVariable UUID budgetId, @Valid @RequestBody CreateSavingsReservationRequest request) {
        SavingsReservationResponse reservation = service.reserve(budgetId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(reservation);
    }
}
