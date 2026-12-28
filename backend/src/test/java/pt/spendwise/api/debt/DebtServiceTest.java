package pt.spendwise.api.debt;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DebtServiceTest {

    private static final UUID DEBT_ID = UUID.randomUUID();
    private static final RecordDebtPaymentRequest PAYMENT =
            new RecordDebtPaymentRequest(BigDecimal.TEN, LocalDate.of(2026, 12, 24));
    private static final DebtPerson ANA = new DebtPerson(UUID.randomUUID(), "Ana");
    private static final Debt DEBT = new Debt(DEBT_ID, DebtDirection.OWED_TO_ME, ANA.id(), "Ana", "EUR",
            new BigDecimal("20"), BigDecimal.TEN, LocalDate.of(2026, 12, 1), null, null, List.of());

    private DebtRepository repository;
    private DebtService service;

    @BeforeEach
    void setUp() {
        repository = mock(DebtRepository.class);
        service = new DebtService(repository);
    }

    @Test
    void answersEveryChangeWithTheUpdatedList() {
        when(repository.findAll()).thenReturn(List.of(DEBT));
        when(repository.findPeople()).thenReturn(List.of(ANA));

        assertThat(service.recordPayment(DEBT_ID, PAYMENT))
                .isEqualTo(new DebtListResponse(true, List.of(ANA), List.of(DEBT)));
        verify(repository).recordPayment(DEBT_ID, PAYMENT);
    }

    @Test
    void readsReportAMissingMigrationWithoutFailing() {
        when(repository.findPeople()).thenThrow(new DebtsUnavailableException(null));

        assertThat(service.list()).isEqualTo(new DebtListResponse(false, List.of(), List.of()));
    }

    @Test
    void writesAreRefusedWhileTheMigrationIsMissing() {
        doThrow(new DebtsUnavailableException(null)).when(repository).recordPayment(DEBT_ID, PAYMENT);

        assertStatus(HttpStatus.SERVICE_UNAVAILABLE);
    }

    @ParameterizedTest
    @CsvSource({"400,23514,CONFLICT", "409,23505,CONFLICT", "400,22023,BAD_REQUEST", "403,42501,FORBIDDEN", "400,P0002,NOT_FOUND",
            "500,XX000,BAD_GATEWAY"})
    void translatesDatabaseErrors(int status, String code, HttpStatus expected) {
        doThrow(new HttpClientErrorException(HttpStatus.valueOf(status), "error",
                ("{\"code\":\"" + code + "\"}").getBytes(StandardCharsets.UTF_8), StandardCharsets.UTF_8))
                .when(repository).recordPayment(DEBT_ID, PAYMENT);

        assertStatus(expected);
    }

    private void assertStatus(HttpStatus expected) {
        assertThatThrownBy(() -> service.recordPayment(DEBT_ID, PAYMENT))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        exception -> assertThat(exception.getStatusCode()).isEqualTo(expected));
    }
}
