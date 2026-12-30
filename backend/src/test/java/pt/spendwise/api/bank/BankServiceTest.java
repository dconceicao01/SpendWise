package pt.spendwise.api.bank;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import pt.spendwise.api.bank.BankRepository.AccountRow;
import pt.spendwise.api.bank.BankRepository.SavedConnection;
import pt.spendwise.api.bank.BankRepository.SyncAccount;
import pt.spendwise.api.bank.BankRepository.SyncTarget;
import pt.spendwise.api.bank.BankService.PersonRequest;
import pt.spendwise.api.bank.EnableBankingClient.Account;
import pt.spendwise.api.bank.EnableBankingClient.AccountNumber;
import pt.spendwise.api.bank.EnableBankingClient.Bank;
import pt.spendwise.api.bank.EnableBankingClient.Session;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class BankServiceTest {

    private static final UUID ID = UUID.fromString("ed7a90f2-f8f1-4f72-b5e5-1e4a09c20f66");
    private static final UUID OTHER_ID = UUID.fromString("ed7a90f2-f8f1-4f72-b5e5-1e4a09c20f67");
    private static final LocalDate DAY = LocalDate.of(2026, 12, 20);

    private final BankRepository repository = mock(BankRepository.class);
    private final EnableBankingClient client = mock(EnableBankingClient.class);
    private BankService service;

    @BeforeEach
    void setUp() {
        when(repository.canStoreConnections()).thenReturn(true);
        when(repository.overview()).thenReturn(Map.of("has_access", true, "connections", List.of()));
        when(client.banks("PT")).thenReturn(List.of(
                new Bank("Caixa", "PT", 15552000L, List.of("Psu-Ip-Address")),
                new Bank("Strict", "PT", null, List.of("Psu-Geo-Location"))));
        service = service(TestKeys.credentials());
    }

    @Test
    void staysUnavailableWithoutKeysAccessOrDatabase() {
        assertThat(service(new EnableBankingCredentials("", "")).overview()).isEqualTo(Map.of("available", false));
        verify(repository, never()).overview();

        when(repository.overview()).thenReturn(Map.of("has_access", false, "connections", List.of()));
        assertThat(service.overview()).containsEntry("available", false);

        when(repository.overview()).thenThrow(new BankUnavailableException(null));
        assertThat(service.overview()).isEqualTo(Map.of("available", false));
    }

    @Test
    void sendsThePersonToTheirBank() {
        when(repository.beginAuthorization("Caixa", "PT")).thenReturn("token");
        when(client.startAuthorization(any(), any(), eq("app.token"), eq("https://web.example/bank/callback"), eq("pt")))
                .thenReturn("https://bank.example/go");

        assertThat(service.connect(new ConnectBankRequest("Caixa", ConnectBankRequest.Client.APP, "pt")))
                .isEqualTo("https://bank.example/go");
        assertStatus(HttpStatus.BAD_REQUEST,
                () -> service.connect(new ConnectBankRequest("Unknown", ConnectBankRequest.Client.APP, "pt")));
    }

    @Test
    void keepsNoAccountNumberWhenConnecting() {
        when(repository.claimAuthorization("token")).thenReturn(ID);
        when(client.createSession("code")).thenReturn(new Session("session", List.of(
                new Account("u1", new AccountNumber("PT50 0035 0000 1234 4821"), "CONTA À ORDEM", null, "EUR", "hash"),
                new Account("u2", null, null, null, "EUR", "other-hash")), null));
        when(repository.saveConnection(eq(ID), eq("session"), any(), anyList()))
                .thenReturn(new SavedConnection(OTHER_ID, List.of("old")));

        assertThat(service.complete(new CompleteBankRequest("web.token", "code")))
                .containsEntry("connection_id", OTHER_ID);

        ArgumentCaptor<List<AccountRow>> rows = ArgumentCaptor.captor();
        verify(repository).saveConnection(eq(ID), eq("session"), any(Instant.class), rows.capture());
        assertThat(rows.getValue()).extracting(AccountRow::name).containsExactly("Conta à Ordem", "Conta");
        assertThat(rows.getValue()).extracting(AccountRow::lastFour).containsExactly("4821", null);
        assertThat(rows.getValue().toString()).doesNotContain("00001234");
        verify(client).deleteSession("old");
    }

    @Test
    void refusesAnAuthorizationOfSomebodyElseBeforeAskingTheBank() {
        when(repository.claimAuthorization("token")).thenThrow(databaseError("P0002"));

        assertStatus(HttpStatus.NOT_FOUND, () -> service.complete(new CompleteBankRequest("web.token", "code")));
        verifyNoInteractions(client);
    }

    @Test
    void oneConnectionThatFailsDoesNotStopTheOthers() {
        when(repository.beginSync(ID)).thenReturn(List.of(target(ID, "Caixa", "u1"), target(OTHER_ID, "Strict", "u2")));
        when(client.bookedTransactions(eq("u1"), any(), any()))
                .thenThrow(new EnableBankingException(EnableBankingException.Reason.EXPIRED));

        service.refresh(ID, new PersonRequest("192.0.2.1", "Phone"));

        verify(client).bookedTransactions("u1", DAY,
                Map.of("Psu-Ip-Address", "192.0.2.1", "Psu-User-Agent", "Phone"));
        // A bank that asks for more than is known gets nothing.
        verify(client).bookedTransactions("u2", DAY, Map.of());
        verify(repository).finishSync(ID, "EXPIRED");
        verify(repository).finishSync(OTHER_ID, "OK");
        verify(repository).markSeen();
    }

    @Test
    void theScheduledUpdateNeedsItsPassword() {
        when(repository.claimSyncRun("wrong")).thenReturn(false);
        assertStatus(HttpStatus.FORBIDDEN, () -> service.runScheduledUpdate("wrong"));
        verify(repository, never()).beginSync(any());

        when(repository.claimSyncRun("right")).thenReturn(true);
        when(repository.beginSync(null)).thenReturn(List.of(target(ID, "Caixa", "u1")));
        service.runScheduledUpdate("right");
        verify(client).bookedTransactions("u1", DAY, Map.of());
        verify(repository, never()).markSeen();
    }

    @Test
    void explainsRefusedAnswers() {
        var request = new ResolveBankTransactionRequest(ResolveBankTransactionRequest.Action.IGNORE, null);
        doThrow(databaseError("23514")).when(repository).resolve(ID, request);
        assertStatus(HttpStatus.CONFLICT, () -> service.resolve(ID, request));
        doThrow(databaseError("42501")).when(repository).resolve(ID, request);
        assertStatus(HttpStatus.FORBIDDEN, () -> service.resolve(ID, request));
    }

    @Test
    void leavingNeverFailsBecauseOfTheBank() {
        when(repository.sessions()).thenThrow(databaseError("XX000"));
        assertThat(service.sessionsOfLeavingPerson()).isEmpty();
        doThrow(new EnableBankingException(EnableBankingException.Reason.FAILED)).when(client).deleteSession(anyString());
        service.closeSessions(List.of("session"));
        verify(client).deleteSession(startsWith("session"));
    }

    private BankService service(EnableBankingCredentials credentials) {
        return new BankService(repository, client, credentials, new BankTransactionReader(credentials),
                "https://web.example/invitations/accept");
    }

    private static SyncTarget target(UUID id, String bank, String account) {
        return new SyncTarget(id, bank, "PT", List.of(new SyncAccount(id, account, DAY)));
    }

    private static RestClientResponseException databaseError(String code) {
        return new RestClientResponseException("error", HttpStatusCode.valueOf(400), "", null,
                ("{\"code\":\"" + code + "\"}").getBytes(), null);
    }

    private static void assertStatus(HttpStatus status, org.assertj.core.api.ThrowableAssert.ThrowingCallable call) {
        assertThatThrownBy(call).isInstanceOfSatisfying(ResponseStatusException.class,
                exception -> assertThat(exception.getStatusCode()).isEqualTo(status));
    }
}
