package pt.spendwise.api.debt;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SaveDebtPersonRequest(@NotBlank @Size(max = 80) String name) {
}
