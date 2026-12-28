package pt.spendwise.api.debt;

import java.util.List;

/** {@code available} is false while the database does not support debts. */
public record DebtListResponse(boolean available, List<DebtPerson> people, List<Debt> debts) {

    static final DebtListResponse UNAVAILABLE = new DebtListResponse(false, List.of(), List.of());

    public DebtListResponse {
        people = List.copyOf(people);
        debts = List.copyOf(debts);
    }

    static DebtListResponse of(List<DebtPerson> people, List<Debt> debts) {
        return new DebtListResponse(true, people, debts);
    }
}
