package pt.spendwise.api.privacy;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import pt.spendwise.api.settlement.BudgetSettlement;
import pt.spendwise.api.settlement.ExpensePayments;
import pt.spendwise.api.settlement.ExpenseShare;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.annotation.JsonNaming;

/** The person's own part of the balances in a shared budget. Nobody else is identified. */
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record ExportSettlement(BigDecimal balance, List<Expense> expenses, List<Payment> payments) {

    static ExportSettlement of(BudgetSettlement settlement, ExpensePayments expensePayments) {
        UUID me = settlement.myMemberId();
        return new ExportSettlement(
                settlement.members().stream()
                        .filter(member -> member.memberId().equals(me))
                        .map(BudgetSettlement.Member::balance)
                        .findFirst().orElse(BigDecimal.ZERO),
                expensePayments.payments().stream()
                        .map(payment -> new Expense(
                                payment.expenseId(),
                                payment.paidByMemberId().equals(me),
                                payment.shares().stream()
                                        .filter(share -> share.memberId().equals(me))
                                        .map(ExpenseShare::amount)
                                        .findFirst().orElse(BigDecimal.ZERO)))
                        .filter(expense -> expense.paidByMe() || expense.myShare().signum() > 0)
                        .toList(),
                settlement.settlements().stream()
                        .filter(payment -> Objects.equals(payment.fromMemberId(), me)
                                || Objects.equals(payment.toMemberId(), me))
                        .map(payment -> new Payment(
                                payment.id(), payment.fromMemberId().equals(me) ? "PAID" : "RECEIVED",
                                payment.amount(), payment.createdAt(), payment.voidedAt()))
                        .toList());
    }

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Expense(UUID expenseId, boolean paidByMe, BigDecimal myShare) {}

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Payment(UUID id, String direction, BigDecimal amount, Instant createdAt, Instant voidedAt) {}
}
