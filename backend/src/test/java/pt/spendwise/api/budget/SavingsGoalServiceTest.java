package pt.spendwise.api.budget;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pt.spendwise.api.authorization.BudgetAction;
import pt.spendwise.api.authorization.BudgetAuthorizationService;

class SavingsGoalServiceTest {
    private static final UUID BUDGET_ID = UUID.fromString("45000000-0000-0000-0000-000000000001");
    private static final UUID GOAL_ID = UUID.fromString("45000000-0000-0000-0000-000000000002");
    private static final UUID PERIOD_ID = UUID.fromString("45000000-0000-0000-0000-000000000003");

    private SavingsGoalRepository repository;
    private BudgetAuthorizationService authorizationService;
    private SavingsGoalService service;

    @BeforeEach
    void setUp() {
        repository = mock(SavingsGoalRepository.class);
        authorizationService = mock(BudgetAuthorizationService.class);
        service = new SavingsGoalService(repository, authorizationService);
    }

    @Test
    void listsGoalsForAnyActiveMember() {
        SavingsGoalResponse goal = new SavingsGoalResponse(
                GOAL_ID, BUDGET_ID, "Viagem", new BigDecimal("600.00"), null,
                new BigDecimal("20.00"), null, Instant.parse("2026-12-01T00:00:00Z"),
                Instant.parse("2026-12-01T00:00:00Z"));
        when(repository.findGoals(BUDGET_ID)).thenReturn(List.of(goal));

        assertThat(service.listGoals(BUDGET_ID)).containsExactly(goal);

        verify(authorizationService).requireAllowed(BUDGET_ID, BudgetAction.READ);
    }

    @Test
    void listsGoalHistoryOnlyAfterReadAuthorizationAndLimitsPageSize() {
        when(repository.findGoalReservations(BUDGET_ID, GOAL_ID, 100, 0)).thenReturn(List.of());

        assertThat(service.listGoalReservations(BUDGET_ID, GOAL_ID, 500, 0)).isEmpty();
        verify(authorizationService).requireAllowed(BUDGET_ID, BudgetAction.READ);
        verify(repository).findGoalReservations(BUDGET_ID, GOAL_ID, 100, 0);
    }

    @Test
    void createsGoalAndManualReservationOnlyAfterContributorAuthorization() {
        CreateSavingsGoalRequest goalRequest = new CreateSavingsGoalRequest(
                "  Viagem  ", new BigDecimal("600.00"), null, new BigDecimal("20.00"));
        SavingsGoalResponse goal = new SavingsGoalResponse(
                GOAL_ID, BUDGET_ID, "Viagem", new BigDecimal("600.00"), null,
                new BigDecimal("20.00"), null, Instant.parse("2026-12-01T00:00:00Z"),
                Instant.parse("2026-12-01T00:00:00Z"));
        when(repository.createGoal(BUDGET_ID, goalRequest)).thenReturn(Optional.of(goal));

        assertThat(service.createGoal(BUDGET_ID, goalRequest)).isEqualTo(goal);
        verify(authorizationService).requireAllowed(BUDGET_ID, BudgetAction.MANAGE_SAVINGS);

        CreateSavingsReservationRequest reservationRequest = new CreateSavingsReservationRequest(
                GOAL_ID, PERIOD_ID, new BigDecimal("75.00"));
        SavingsReservationResponse reservation = new SavingsReservationResponse(
                UUID.randomUUID(), BUDGET_ID, GOAL_ID, PERIOD_ID, "MANUAL",
                new BigDecimal("75.00"), null, Instant.parse("2026-12-01T00:00:00Z"));
        when(repository.createReservation(BUDGET_ID, reservationRequest)).thenReturn(Optional.of(reservation));

        assertThat(service.reserve(BUDGET_ID, reservationRequest)).isEqualTo(reservation);
        verify(authorizationService, org.mockito.Mockito.times(2))
                .requireAllowed(BUDGET_ID, BudgetAction.MANAGE_SAVINGS);
    }
    @Test
    void updatesAndArchivesOnlyAfterSavingsAuthorization() {
        CreateSavingsGoalRequest request = new CreateSavingsGoalRequest(
                "Reserva", null, null, new BigDecimal("15.00"));
        SavingsGoalResponse goal = new SavingsGoalResponse(
                GOAL_ID, BUDGET_ID, "Reserva", null, null, new BigDecimal("15.00"),
                null, Instant.parse("2026-12-01T00:00:00Z"), Instant.parse("2026-12-01T00:00:00Z"));
        when(repository.updateGoal(BUDGET_ID, GOAL_ID, request)).thenReturn(Optional.of(goal));
        when(repository.setGoalArchived(BUDGET_ID, GOAL_ID, true)).thenReturn(Optional.of(goal));
        when(repository.setGoalArchived(BUDGET_ID, GOAL_ID, false)).thenReturn(Optional.of(goal));

        assertThat(service.updateGoal(BUDGET_ID, GOAL_ID, request)).isEqualTo(goal);
        assertThat(service.setGoalArchived(BUDGET_ID, GOAL_ID, true)).isEqualTo(goal);
        assertThat(service.setGoalArchived(BUDGET_ID, GOAL_ID, false)).isEqualTo(goal);
        verify(authorizationService, org.mockito.Mockito.times(3))
                .requireAllowed(BUDGET_ID, BudgetAction.MANAGE_SAVINGS);
    }

    @Test
    void returnsNotFoundForMissingGoal() {
        org.assertj.core.api.Assertions.assertThatThrownBy(
                () -> service.setGoalArchived(BUDGET_ID, GOAL_ID, true))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class)
                .hasMessageContaining("404");
    }
    @Test
    void rejectsGoalManagementWhenAuthorizationFails() {
        org.mockito.Mockito.doThrow(new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.FORBIDDEN))
                .when(authorizationService).requireAllowed(BUDGET_ID, BudgetAction.MANAGE_SAVINGS);

        org.assertj.core.api.Assertions.assertThatThrownBy(
                () -> service.setGoalArchived(BUDGET_ID, GOAL_ID, true))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        org.mockito.Mockito.verifyNoInteractions(repository);
    }
}
