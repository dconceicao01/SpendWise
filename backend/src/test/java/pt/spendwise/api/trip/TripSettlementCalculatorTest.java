package pt.spendwise.api.trip;

import static org.junit.jupiter.api.Assertions.*;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class TripSettlementCalculatorTest {
    private final UUID a = new UUID(0, 1);
    private final UUID b = new UUID(0, 2);
    private final UUID c = new UUID(0, 3);

    @Test
    void calculatesCustomSharesAndAccountsForRecordedSettlement() {
        var expense = new TripSettlementCalculator.Expense(a, new BigDecimal("120"),
                Map.of(a, new BigDecimal("40"), b, new BigDecimal("50"), c, new BigDecimal("30")));
        var payment = new TripSettlementCalculator.Settlement(b, a, new BigDecimal("20"));
        var result = TripSettlementCalculator.calculate(Set.of(a, b, c), List.of(expense), List.of(payment));
        assertEquals(2, result.suggestions().size());
        assertEquals(new BigDecimal("60"), result.balances().get(0).amount());
        assertEquals(new BigDecimal("-30"), result.balances().get(1).amount());
        assertEquals(new BigDecimal("-30"), result.balances().get(2).amount());
    }

    @Test
    void rejectsUnbalancedSharesAndUnknownParticipants() {
        var invalid = new TripSettlementCalculator.Expense(a, new BigDecimal("10"), Map.of(b, new BigDecimal("9")));
        assertThrows(IllegalArgumentException.class,
                () -> TripSettlementCalculator.calculate(Set.of(a, b), List.of(invalid), List.of()));
        var unknown = new TripSettlementCalculator.Expense(a, new BigDecimal("10"), Map.of(c, new BigDecimal("10")));
        assertThrows(IllegalArgumentException.class,
                () -> TripSettlementCalculator.calculate(Set.of(a, b), List.of(unknown), List.of()));
    }

    @Test
    void settlesExactlyWithoutFloatingPointRounding() {
        var expense = new TripSettlementCalculator.Expense(a, new BigDecimal("0.03"),
                Map.of(a, new BigDecimal("0.01"), b, new BigDecimal("0.02")));
        var result = TripSettlementCalculator.calculate(Set.of(a, b), List.of(expense), List.of());
        assertEquals(new BigDecimal("0.02"), result.suggestions().get(0).amount());
    }
}
