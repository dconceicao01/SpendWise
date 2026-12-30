package pt.spendwise.api.bank;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ConnectBankRequest(
        @JsonProperty("bank_name") @NotBlank @Size(max = 120) String bankName,
        @NotNull Client client,
        @NotNull @Pattern(regexp = "[a-z]{2}") String language) {

    public enum Client { APP, WEB }
}
