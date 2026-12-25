package pt.spendwise.api.debt;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record SaveDebtRequest(
        @NotNull DebtDirection direction,
        @NotBlank @Size(max = 80) @JsonProperty("person_name") String personName,
        @NotNull @Pattern(regexp = "[A-Z]{3}") @JsonProperty("currency_code") String currencyCode,
        @NotNull @DecimalMin("0.0001") @Digits(integer = 15, fraction = 4) BigDecimal amount,
        @NotNull @JsonProperty("incurred_on") LocalDate incurredOn,
        @JsonProperty("due_on") LocalDate dueOn,
        @Size(max = 240) String note) {
}
