package pt.spendwise.api.bank;

/** Enable Banking, or the bank behind it, did not answer as expected. */
public class EnableBankingException extends RuntimeException {

    /** What it means for the connection. */
    public enum Reason {
        /** The person's permission ended or was withdrawn. */
        EXPIRED,
        /** The bank allows no more updates for now. */
        RATE_LIMITED,
        FAILED
    }

    private final Reason reason;

    public EnableBankingException(Reason reason) {
        // Without the provider's answer, which can hold details about the person's accounts.
        super("Enable Banking request failed: " + reason);
        this.reason = reason;
    }

    public Reason reason() {
        return reason;
    }
}
