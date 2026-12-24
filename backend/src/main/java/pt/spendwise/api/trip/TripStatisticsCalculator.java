package pt.spendwise.api.trip;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/** Statistics for one trip in its configured currency, excluding recorded settlements. */
public final class TripStatisticsCalculator {
    private TripStatisticsCalculator() {}

    public record Expense(LocalDate date, String category, UUID paidBy, BigDecimal amount,
                          Map<UUID, BigDecimal> shares) {}
    public record CategoryTotal(String category, BigDecimal amount) {}
    public record DayTotal(LocalDate date, BigDecimal amount) {}
    public record ParticipantTotal(UUID participantId, BigDecimal paid, BigDecimal share) {}
    public record Result(BigDecimal total, List<CategoryTotal> categories, List<DayTotal> days,
                         List<ParticipantTotal> participants) {}

    public static Result calculate(java.util.Set<UUID> members, List<Expense> expenses) {
        // Reuse the same validation as the settlement calculation.
        TripSettlementCalculator.calculate(members, expenses.stream()
                .map(e -> new TripSettlementCalculator.Expense(e.paidBy(), e.amount(), e.shares())).toList(), List.of());
        Map<String, BigDecimal> categories = new TreeMap<>();
        Map<LocalDate, BigDecimal> days = new TreeMap<>();
        Map<UUID, BigDecimal> paid = new TreeMap<>();
        Map<UUID, BigDecimal> shares = new TreeMap<>();
        members.forEach(id -> { paid.put(id, BigDecimal.ZERO); shares.put(id, BigDecimal.ZERO); });
        BigDecimal total = BigDecimal.ZERO;
        for (Expense expense : expenses) {
            if (expense.date() == null || expense.category() == null || expense.category().isBlank()) {
                throw new IllegalArgumentException("Expense date and category are required");
            }
            total = total.add(expense.amount());
            categories.merge(expense.category().strip(), expense.amount(), BigDecimal::add);
            days.merge(expense.date(), expense.amount(), BigDecimal::add);
            paid.merge(expense.paidBy(), expense.amount(), BigDecimal::add);
            expense.shares().forEach((id, amount) -> shares.merge(id, amount, BigDecimal::add));
        }
        return new Result(total,
                categories.entrySet().stream().map(e -> new CategoryTotal(e.getKey(), e.getValue()))
                        .sorted(Comparator.comparing(CategoryTotal::amount).reversed().thenComparing(CategoryTotal::category)).toList(),
                days.entrySet().stream().map(e -> new DayTotal(e.getKey(), e.getValue())).toList(),
                paid.entrySet().stream().map(e -> new ParticipantTotal(e.getKey(), e.getValue(), shares.get(e.getKey()))).toList());
    }
}
