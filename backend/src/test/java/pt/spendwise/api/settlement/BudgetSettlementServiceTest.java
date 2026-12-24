package pt.spendwise.api.settlement;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.server.ResponseStatusException;
import pt.spendwise.api.authorization.BudgetAction;
import pt.spendwise.api.authorization.BudgetAuthorizationService;
import pt.spendwise.api.authorization.BudgetRole;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class BudgetSettlementServiceTest {

    private static final UUID BUDGET_ID = UUID.randomUUID();
    private static final UUID ANA = UUID.randomUUID();
    private static final UUID RUI = UUID.randomUUID();
    private static final RecordSettlementRequest PAYMENT = new RecordSettlementRequest(RUI, ANA, BigDecimal.TEN);

    private BudgetSettlementRepository repository;
    private BudgetAuthorizationService authorizationService;
    private BudgetSettlementService service;

    @BeforeEach
    void setUp() {
        repository = mock(BudgetSettlementRepository.class);
        authorizationService = mock(BudgetAuthorizationService.class);
        service = new BudgetSettlementService(repository, authorizationService);
    }

    @Test
    void suggestsThePaymentsThatSettleTheBalances() {
        when(repository.find(BUDGET_ID)).thenReturn(new BudgetSettlement(ANA, true, List.of(
                new BudgetSettlement.Member(ANA, "Ana", BudgetRole.OWNER, true, new BigDecimal("33.33")),
                new BudgetSettlement.Member(RUI, "Rui", BudgetRole.CONTRIBUTOR, true, new BigDecimal("-33.33"))),
                List.of()));

        BudgetSettlementResponse response = service.get(BUDGET_ID);

        assertThat(response.available()).isTrue();
        assertThat(response.suggestions()).containsExactly(
                new BudgetSettlementResponse.SuggestedPayment(RUI, ANA, new BigDecimal("33.33")));
    }

    @Test
    void readsReportAMissingMigrationWithoutFailing() {
        when(repository.find(BUDGET_ID)).thenThrow(new SettlementUnavailableException(null));
        when(repository.findExpensePayments(any(), any())).thenThrow(new SettlementUnavailableException(null));

        assertThat(service.get(BUDGET_ID).available()).isFalse();
        assertThat(service.listExpensePayments(BUDGET_ID, UUID.randomUUID())).isEqualTo(ExpensePayments.NONE);
    }

    @Test
    void writesAreRefusedWhileTheMigrationIsMissing() {
        doThrow(new SettlementUnavailableException(null)).when(repository).recordSettlement(BUDGET_ID, PAYMENT);

        assertStatus(HttpStatus.SERVICE_UNAVAILABLE);
    }

    @Test
    void recordingRequiresPermissionToRecordMovements() {
        doThrow(new AccessDeniedException("Budget access denied"))
                .when(authorizationService).requireAllowed(BUDGET_ID, BudgetAction.RECORD_MOVEMENT);

        assertThatThrownBy(() -> service.recordSettlement(BUDGET_ID, PAYMENT))
                .isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(repository);
    }

    @ParameterizedTest
    @CsvSource({"400,23514,CONFLICT", "400,22023,BAD_REQUEST", "403,42501,FORBIDDEN", "400,P0002,NOT_FOUND",
            "500,XX000,BAD_GATEWAY"})
    void translatesDatabaseErrors(int status, String code, HttpStatus expected) {
        doThrow(new HttpClientErrorException(HttpStatus.valueOf(status), "error",
                ("{\"code\":\"" + code + "\"}").getBytes(StandardCharsets.UTF_8), StandardCharsets.UTF_8))
                .when(repository).recordSettlement(BUDGET_ID, PAYMENT);

        assertStatus(expected);
    }

    private void assertStatus(HttpStatus expected) {
        assertThatThrownBy(() -> service.recordSettlement(BUDGET_ID, PAYMENT))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        exception -> assertThat(exception.getStatusCode()).isEqualTo(expected));
    }
}
