package pt.spendwise.api.debt;

import java.util.List;

/** {@code available} is false while the database does not support debts. */
public record DebtListResponse(boolean available, List<Debt> debts) {

    static final DebtListResponse UNAVAILABLE = new DebtListResponse(false, List.of());

    public DebtListResponse {
        debts = List.copyOf(debts);
    }

    static DebtListResponse of(List<Debt> debts) {
        return new DebtListResponse(true, debts);
    }
}
