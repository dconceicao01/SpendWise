package pt.spendwise.api.debt;

/** The database does not support debts yet. */
public class DebtsUnavailableException extends RuntimeException {

    public DebtsUnavailableException(Throwable cause) {
        super("Debts are not available in this database", cause);
    }
}
