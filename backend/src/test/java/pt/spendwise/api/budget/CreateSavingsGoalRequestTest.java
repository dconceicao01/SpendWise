package pt.spendwise.api.budget;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.Validation;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class CreateSavingsGoalRequestTest {
    @Test
    void requiresPercentageAndAllowsAnOmittedTarget() {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            var validator = factory.getValidator();
            assertThat(validator.validate(new CreateSavingsGoalRequest(
                    "Reserva", null, null, new BigDecimal("5.00")))).isEmpty();
            assertThat(validator.validate(new CreateSavingsGoalRequest(
                    "Reserva", new BigDecimal("100"), null, null)))
                    .anyMatch(violation -> violation.getPropertyPath().toString().equals("automaticPercentage"));
        }
    }
}
