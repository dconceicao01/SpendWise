package pt.spendwise.api.settlement;

/** The database does not support balances between members yet. */
public class SettlementUnavailableException extends RuntimeException {

    public SettlementUnavailableException(Throwable cause) {
        super("Settling up is not available in this database", cause);
    }
}
