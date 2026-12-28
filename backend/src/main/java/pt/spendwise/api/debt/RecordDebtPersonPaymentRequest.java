package pt.spendwise.api.debt;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * One payment for everything between the owner and a person in one currency.
 * The direction says who still owes. Zero closes debts that already cancel out.
 */
public record RecordDebtPersonPaymentRequest(
        @NotNull DebtDirection direction,
        @NotNull @Pattern(regexp = "[A-Z]{3}") @JsonProperty("currency_code") String currencyCode,
        @NotNull @DecimalMin("0") @Digits(integer = 15, fraction = 4) BigDecimal amount,
        @NotNull @JsonProperty("paid_on") LocalDate paidOn) {
}
