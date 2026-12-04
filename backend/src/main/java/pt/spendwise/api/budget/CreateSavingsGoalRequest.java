package pt.spendwise.api.budget;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record CreateSavingsGoalRequest(
        @NotBlank @Size(max = 120) String name,
        @NotNull @DecimalMin(value = "0.01") @DecimalMax(value = "999999999999999.9999") @Digits(integer = 15, fraction = 4) @JsonProperty("target_amount") BigDecimal targetAmount,
        @JsonProperty("target_date") LocalDate targetDate,
        @DecimalMin(value = "0.01") @DecimalMax(value = "100.00") @Digits(integer = 3, fraction = 2) @JsonProperty("automatic_percentage") BigDecimal automaticPercentage) {}
