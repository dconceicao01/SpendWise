package pt.spendwise.api.privacy;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.util.List;
import pt.spendwise.api.debt.Debt;

public record PersonalDataExport(
        @JsonProperty("generated_at") Instant generatedAt,
        ExportProfile profile,
        List<BudgetDataExport> budgets,
        List<Debt> debts) {

    public PersonalDataExport {
        budgets = List.copyOf(budgets);
        debts = List.copyOf(debts);
    }
}
