package pt.spendwise.api.debt;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

/**
 * The debts the signed-in person keeps track of. They never move money or touch a budget.
 * The database limits every operation to the person's own debts.
 */
@Service
public class DebtService {

    private final DebtRepository repository;

    public DebtService(DebtRepository repository) {
        this.repository = repository;
    }

    public DebtListResponse list() {
        return find().map(DebtListResponse::of).orElse(DebtListResponse.UNAVAILABLE);
    }

    /** Empty while the database does not support debts, so that the rest of the app keeps working. */
    public Optional<List<Debt>> find() {
        try {
            return Optional.of(translatingErrors(repository::findAll));
        } catch (DebtsUnavailableException exception) {
            return Optional.empty();
        }
    }

    public DebtListResponse create(SaveDebtRequest request) {
        return write(() -> repository.save(null, request));
    }

    public DebtListResponse update(UUID debtId, SaveDebtRequest request) {
        return write(() -> repository.save(debtId, request));
    }

    public DebtListResponse delete(UUID debtId) {
        return write(() -> repository.delete(debtId));
    }

    public DebtListResponse recordPayment(UUID debtId, RecordDebtPaymentRequest request) {
        return write(() -> repository.recordPayment(debtId, request));
    }

    public DebtListResponse deletePayment(UUID debtId, UUID paymentId) {
        return write(() -> repository.deletePayment(debtId, paymentId));
    }

    private DebtListResponse write(Runnable operation) {
        try {
            return translatingErrors(() -> {
                operation.run();
                return DebtListResponse.of(repository.findAll());
            });
        } catch (DebtsUnavailableException exception) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Debts are not available yet");
        }
    }

    private static <T> T translatingErrors(Supplier<T> operation) {
        try {
            return operation.get();
        } catch (RestClientResponseException exception) {
            String response = exception.getResponseBodyAsString();
            int status = exception.getStatusCode().value();
            if (status == 401 || status == 403 || response.contains("42501")) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Debt access denied");
            }
            if (response.contains("P0002")) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Record not found");
            }
            if (response.contains("23514")) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "The amount does not match what is left to pay");
            }
            if (response.contains("22023")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Debt details are invalid");
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Debts could not be reached");
        }
    }
}
