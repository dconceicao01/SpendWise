package pt.spendwise.api.bank;

/** The database does not support bank connections yet, or the API may not store them. */
public class BankUnavailableException extends RuntimeException {

    public BankUnavailableException(Throwable cause) {
        super("Bank connections are not available", cause);
    }
}
