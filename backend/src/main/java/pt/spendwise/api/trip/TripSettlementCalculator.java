package pt.spendwise.api.trip;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Calculates virtual balances; it never initiates a payment. */
public final class TripSettlementCalculator {
    private TripSettlementCalculator() {}

    public record Expense(UUID paidBy, BigDecimal amount, Map<UUID, BigDecimal> shares) {}
    public record Settlement(UUID from, UUID to, BigDecimal amount) {}
    public record Balance(UUID participantId, BigDecimal amount) {}
    public record Result(List<Balance> balances, List<Settlement> suggestions) {}

    public static Result calculate(Set<UUID> participants, List<Expense> expenses,
                                   List<Settlement> recordedSettlements) {
        if (participants == null || participants.isEmpty() || participants.stream().anyMatch(java.util.Objects::isNull)) {
            throw new IllegalArgumentException("Participants are required");
        }
        Map<UUID, BigDecimal> balances = new HashMap<>();
        participants.forEach(id -> balances.put(id, BigDecimal.ZERO));
        for (Expense expense : expenses) {
            requireMember(balances, expense.paidBy());
            requirePositive(expense.amount());
            if (expense.shares() == null || expense.shares().isEmpty()) {
                throw new IllegalArgumentException("Expense shares are required");
            }
            BigDecimal total = BigDecimal.ZERO;
            for (var share : expense.shares().entrySet()) {
                requireMember(balances, share.getKey());
                if (share.getValue() == null || share.getValue().signum() < 0
                        || share.getValue().scale() > 4) {
                    throw new IllegalArgumentException("Invalid expense share");
                }
                total = total.add(share.getValue());
                balances.compute(share.getKey(), (id, value) -> value.subtract(share.getValue()));
            }
            if (total.compareTo(expense.amount()) != 0) {
                throw new IllegalArgumentException("Shares must equal the expense amount");
            }
            balances.compute(expense.paidBy(), (id, value) -> value.add(expense.amount()));
        }
        for (Settlement settlement : recordedSettlements) {
            requireMember(balances, settlement.from());
            requireMember(balances, settlement.to());
            requirePositive(settlement.amount());
            if (settlement.from().equals(settlement.to())) {
                throw new IllegalArgumentException("Settlement participants must differ");
            }
            balances.compute(settlement.from(), (id, value) -> value.add(settlement.amount()));
            balances.compute(settlement.to(), (id, value) -> value.subtract(settlement.amount()));
        }
        List<Balance> ordered = balances.entrySet().stream()
                .sorted(Map.Entry.comparingByKey())
                .map(entry -> new Balance(entry.getKey(), entry.getValue())).toList();
        return new Result(ordered, suggest(ordered));
    }

    /** The payments that would settle these balances, starting with the largest amounts. */
    public static List<Settlement> suggest(List<Balance> balances) {
        List<Balance> debtors = new ArrayList<>();
        List<Balance> creditors = new ArrayList<>();
        for (Balance balance : balances) {
            if (balance.amount().signum() < 0) debtors.add(new Balance(balance.participantId(), balance.amount().negate()));
            if (balance.amount().signum() > 0) creditors.add(balance);
        }
        Comparator<Balance> largestFirst = Comparator.comparing(Balance::amount).reversed()
                .thenComparing(Balance::participantId);
        debtors.sort(largestFirst);
        creditors.sort(largestFirst);
        List<Settlement> suggestions = new ArrayList<>();
        int d = 0, c = 0;
        BigDecimal debt = debtors.isEmpty() ? BigDecimal.ZERO : debtors.get(0).amount();
        BigDecimal credit = creditors.isEmpty() ? BigDecimal.ZERO : creditors.get(0).amount();
        while (d < debtors.size() && c < creditors.size()) {
            BigDecimal amount = debt.min(credit);
            suggestions.add(new Settlement(debtors.get(d).participantId(), creditors.get(c).participantId(), amount));
            debt = debt.subtract(amount);
            credit = credit.subtract(amount);
            if (debt.signum() == 0 && ++d < debtors.size()) debt = debtors.get(d).amount();
            if (credit.signum() == 0 && ++c < creditors.size()) credit = creditors.get(c).amount();
        }
        return List.copyOf(suggestions);
    }

    private static void requireMember(Map<UUID, BigDecimal> balances, UUID id) {
        if (id == null || !balances.containsKey(id)) throw new IllegalArgumentException("Unknown participant");
    }

    private static void requirePositive(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0 || amount.scale() > 4) {
            throw new IllegalArgumentException("Invalid amount");
        }
    }
}
