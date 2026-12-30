package pt.spendwise.api.bank;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The first group runs as the signed-in person, limited by the database to their own data. The second group
 * holds what only the API may say or ask, because it comes from the bank or belongs to everybody.
 */
public interface BankRepository {

    Map<String, Object> overview();

    Object export();

    String beginAuthorization(String bankName, String bankCountry);

    UUID claimAuthorization(String state);

    void saveAccounts(UUID connectionId, SaveBankAccountsRequest request);

    /** Answers with the sessions to close at the bank. */
    List<String> deleteConnection(UUID connectionId);

    List<String> sessions();

    void saveNotices(SaveBankNoticesRequest request);

    void markSeen();

    Map<String, Object> takeNotice();

    void resolve(UUID transactionId, ResolveBankTransactionRequest request);

    int confirm(List<UUID> transactionIds);

    boolean canStoreConnections();

    SavedConnection saveConnection(UUID authorizationId, String sessionId, Instant validUntil, List<AccountRow> accounts);

    /** What is due for one person, or for everybody without an id. */
    List<SyncTarget> beginSync(UUID userId);

    void saveTransactions(UUID accountId, List<?> transactions);

    void finishSync(UUID connectionId, String outcome);

    boolean claimSyncRun(String token);

    record AccountRow(
            @JsonProperty("account_key") String accountKey,
            String uid,
            String name,
            @JsonProperty("last_four") String lastFour,
            @JsonProperty("currency_code") String currencyCode) {
    }

    record SavedConnection(
            @JsonProperty("connection_id") UUID connectionId,
            @JsonProperty("old_sessions") List<String> oldSessions) {
    }

    record SyncTarget(
            @JsonProperty("connection_id") UUID connectionId,
            @JsonProperty("bank_name") String bankName,
            @JsonProperty("bank_country") String bankCountry,
            List<SyncAccount> accounts) {
    }

    record SyncAccount(UUID id, String uid, LocalDate from) {
    }
}
