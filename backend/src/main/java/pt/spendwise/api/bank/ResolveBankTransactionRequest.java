package pt.spendwise.api.bank;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** The person's answer. Each action uses only the details it needs. */
public record ResolveBankTransactionRequest(@NotNull Action action, @Valid Details details) {

    public enum Action { EXPENSE, INCOME, TRIP, LINK, REFUND, DEBT, SETTLEMENT, IGNORE, NOT_THE_SAME }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Details(
            @JsonProperty("budget_id") UUID budgetId,
            @JsonProperty("category_id") UUID categoryId,
            @JsonProperty("label_id") UUID labelId,
            @JsonProperty("paid_by_member_id") UUID paidByMemberId,
            @Size(max = 500) String description,
            Boolean remember,
            @JsonProperty("trip_id") UUID tripId,
            @Size(max = 80) String category,
            @JsonProperty("link_kind") String linkKind,
            @JsonProperty("link_id") UUID linkId,
            @JsonProperty("expense_id") UUID expenseId,
            @JsonProperty("person_id") UUID personId,
            @JsonProperty("member_id") UUID memberId) {
    }
}
