package pt.spendwise.api.settlement;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public record ExpensePaymentRequest(
        @NotNull @JsonProperty("paid_by_member_id") UUID paidByMemberId,
        @NotNull @Size(min = 1, max = 100) List<@NotNull @Valid ExpenseShare> shares) {
}
