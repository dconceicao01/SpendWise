package pt.spendwise.api.trip;

import static org.junit.jupiter.api.Assertions.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class TripStatisticsCalculatorTest {
    @Test
    void aggregatesByCategoryDayAndParticipant() {
        UUID a = new UUID(0, 1), b = new UUID(0, 2);
        var day = LocalDate.of(2027, 7, 1);
        var expenses = List.of(
                new TripStatisticsCalculator.Expense(day, "Hotel", a, new BigDecimal("100"),
                        Map.of(a, new BigDecimal("50"), b, new BigDecimal("50"))),
                new TripStatisticsCalculator.Expense(day.plusDays(1), "Food", b, new BigDecimal("20"),
                        Map.of(a, new BigDecimal("10"), b, new BigDecimal("10"))));
        var result = TripStatisticsCalculator.calculate(Set.of(a, b), expenses);
        assertEquals(new BigDecimal("120"), result.total());
        assertEquals("Hotel", result.categories().get(0).category());
        assertEquals(2, result.days().size());
        assertEquals(new BigDecimal("60"), result.participants().get(0).share());
        assertEquals(new BigDecimal("100"), result.participants().get(0).paid());
    }
}
