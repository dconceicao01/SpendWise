package pt.spendwise.api.debt;

import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Every change answers with the updated list. */
@RestController
@RequestMapping("/api/v1/debts")
public class DebtController {

    private final DebtService service;

    public DebtController(DebtService service) {
        this.service = service;
    }

    @GetMapping
    public DebtListResponse list() {
        return service.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public DebtListResponse create(@Valid @RequestBody SaveDebtRequest request) {
        return service.create(request);
    }

    @PutMapping("/{debtId}")
    public DebtListResponse update(@PathVariable UUID debtId, @Valid @RequestBody SaveDebtRequest request) {
        return service.update(debtId, request);
    }

    @DeleteMapping("/{debtId}")
    public DebtListResponse delete(@PathVariable UUID debtId) {
        return service.delete(debtId);
    }

    @PostMapping("/{debtId}/payments")
    @ResponseStatus(HttpStatus.CREATED)
    public DebtListResponse recordPayment(
            @PathVariable UUID debtId, @Valid @RequestBody RecordDebtPaymentRequest request) {
        return service.recordPayment(debtId, request);
    }

    @DeleteMapping("/{debtId}/payments/{paymentId}")
    public DebtListResponse deletePayment(@PathVariable UUID debtId, @PathVariable UUID paymentId) {
        return service.deletePayment(debtId, paymentId);
    }
}
