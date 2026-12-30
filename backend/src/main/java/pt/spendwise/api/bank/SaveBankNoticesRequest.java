package pt.spendwise.api.bank;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotNull;

public record SaveBankNoticesRequest(
        @NotNull Frequency frequency,
        @JsonProperty("hide_amounts") boolean hideAmounts) {

    public enum Frequency { EACH, DAILY, NEVER }
}
