package pt.spendwise.api.settlement;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.UUID;

public record RecordSettlementRequest(
        @NotNull @JsonProperty("from_member_id") UUID fromMemberId,
        @NotNull @JsonProperty("to_member_id") UUID toMemberId,
        @NotNull @DecimalMin("0.0001") @Digits(integer = 15, fraction = 4) BigDecimal amount) {
}
