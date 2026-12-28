package pt.spendwise.api.debt;

import java.util.UUID;

/** Someone in the owner's private list. Only a name, never an account. */
public record DebtPerson(UUID id, String name) {
}
