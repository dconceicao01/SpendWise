package pt.spendwise.api.budget;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** The database has not received the recurring expenses migration yet. */
public class ExpenseSchedulesUnavailableException extends ResponseStatusException {

    public ExpenseSchedulesUnavailableException() {
        super(HttpStatus.SERVICE_UNAVAILABLE, "Recurring expenses are not available yet");
    }
}
