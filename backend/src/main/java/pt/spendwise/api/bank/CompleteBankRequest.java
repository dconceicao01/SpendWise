package pt.spendwise.api.bank;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** What the bank's page sent back. */
public record CompleteBankRequest(
        @NotNull @Pattern(regexp = "(app|web)\\.[0-9a-f]{64}") String state,
        @NotBlank @Size(max = 2048) String code) {
}
