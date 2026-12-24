package pt.spendwise.api.settlement;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import pt.spendwise.api.trip.TripSettlementCalculator;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.annotation.JsonNaming;

@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record BudgetSettlementResponse(
        boolean available,
        UUID myMemberId,
        boolean inUse,
        List<BudgetSettlement.Member> members,
        List<SuggestedPayment> suggestions,
        List<BudgetSettlement.Payment> settlements) {

    static final BudgetSettlementResponse UNAVAILABLE =
            new BudgetSettlementResponse(false, null, false, List.of(), List.of(), List.of());

    static BudgetSettlementResponse of(BudgetSettlement settlement) {
        List<SuggestedPayment> suggestions = TripSettlementCalculator.suggest(settlement.members().stream()
                        .map(member -> new TripSettlementCalculator.Balance(member.memberId(), member.balance()))
                        .toList()).stream()
                .map(payment -> new SuggestedPayment(payment.from(), payment.to(), payment.amount()))
                .toList();
        return new BudgetSettlementResponse(true, settlement.myMemberId(), settlement.inUse(),
                settlement.members(), suggestions, settlement.settlements());
    }

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record SuggestedPayment(UUID fromMemberId, UUID toMemberId, BigDecimal amount) {}
}
