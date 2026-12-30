package pt.spendwise.api.bank;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public record SaveBankAccountsRequest(
        @NotEmpty @Size(max = 50) List<@NotNull @Valid Account> accounts,
        @JsonProperty("include_past") boolean includePast) {

    public record Account(
            @NotNull UUID id,
            @NotNull Boolean enabled,
            @JsonProperty("budget_id") UUID budgetId,
            @JsonProperty("paid_by_me") boolean paidByMe) {
    }
}
