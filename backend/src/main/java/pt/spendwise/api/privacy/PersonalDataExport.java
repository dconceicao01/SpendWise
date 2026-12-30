package pt.spendwise.api.privacy;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.util.List;
import pt.spendwise.api.debt.Debt;
import pt.spendwise.api.debt.DebtPerson;

public record PersonalDataExport(
        @JsonProperty("generated_at") Instant generatedAt,
        ExportProfile profile,
        List<BudgetDataExport> budgets,
        @JsonProperty("debt_people") List<DebtPerson> debtPeople,
        List<Debt> debts,
        /** Null while bank connections are not available. */
        @JsonProperty("bank_data") Object bankData) {

    public PersonalDataExport {
        budgets = List.copyOf(budgets);
        debtPeople = List.copyOf(debtPeople);
        debts = List.copyOf(debts);
    }
}
