package pt.spendwise.api.settlement;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import pt.spendwise.api.authorization.BudgetRole;
import tools.jackson.databind.PropertyNamingStrategies;
import tools.jackson.databind.annotation.JsonNaming;

/** The balances between the members of a shared budget, and the payments they recorded. */
@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
public record BudgetSettlement(UUID myMemberId, boolean inUse, List<Member> members, List<Payment> settlements) {

    public BudgetSettlement {
        members = List.copyOf(members);
        settlements = List.copyOf(settlements);
    }

    /** A positive balance is what the others owe this member; a negative one is what this member owes. */
    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Member(UUID memberId, String displayName, BudgetRole role, boolean active, BigDecimal balance) {}

    @JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)
    public record Payment(
            UUID id,
            UUID fromMemberId,
            UUID toMemberId,
            UUID recordedByMemberId,
            BigDecimal amount,
            Instant createdAt,
            Instant voidedAt) {}
}
