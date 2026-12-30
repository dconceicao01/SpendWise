package pt.spendwise.api.supabase;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Repository;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import pt.spendwise.api.bank.BankRepository;
import pt.spendwise.api.bank.BankUnavailableException;
import pt.spendwise.api.bank.ResolveBankTransactionRequest;
import pt.spendwise.api.bank.SaveBankAccountsRequest;
import pt.spendwise.api.bank.SaveBankNoticesRequest;

@Repository
public class SupabaseBankRepository implements BankRepository {

    /** What the Data API answers when a function does not exist. */
    private static final String FUNCTION_NOT_FOUND = "PGRST202";
    private static final ParameterizedTypeReference<Map<String, Object>> OBJECT = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<Object> ANY = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<UUID> ID = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<Integer> COUNT = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<Boolean> ANSWER = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<String>> TEXTS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<SyncTarget>> TARGETS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<SavedConnection> SAVED = new ParameterizedTypeReference<>() {};

    private final SupabaseDataApiClient dataApiClient;
    private final RestClient restClient;
    private final String secretKey;

    public SupabaseBankRepository(
            SupabaseDataApiClient dataApiClient,
            @Qualifier("supabaseDataApiRestClient") RestClient supabaseDataApiRestClient,
            @Value("${SUPABASE_SECRET_KEY:}") String secretKey) {
        this.dataApiClient = dataApiClient;
        this.restClient = supabaseDataApiRestClient;
        this.secretKey = secretKey;
    }

    @Override
    public Map<String, Object> overview() {
        return asPerson("get_bank_overview", Map.of(), OBJECT);
    }

    @Override
    public Object export() {
        return asPerson("export_bank_data", Map.of(), ANY);
    }

    @Override
    public String beginAuthorization(String bankName, String bankCountry) {
        return asPerson("begin_bank_authorization",
                Map.of("p_bank_name", bankName, "p_bank_country", bankCountry), ANY).toString();
    }

    @Override
    public UUID claimAuthorization(String state) {
        return asPerson("claim_bank_authorization", Map.of("p_state", state), ID);
    }

    @Override
    public void saveAccounts(UUID connectionId, SaveBankAccountsRequest request) {
        asPerson("save_bank_accounts", Map.of("p_connection_id", connectionId,
                "p_accounts", request.accounts(), "p_include_past", request.includePast()), ANY);
    }

    @Override
    public List<String> deleteConnection(UUID connectionId) {
        return asPerson("delete_bank_connection", Map.of("p_connection_id", connectionId), TEXTS);
    }

    @Override
    public List<String> sessions() {
        return asPerson("list_bank_sessions", Map.of(), TEXTS);
    }

    @Override
    public void saveNotices(SaveBankNoticesRequest request) {
        asPerson("save_bank_notices", Map.of("p_frequency", request.frequency().name(),
                "p_hide_amounts", request.hideAmounts()), ANY);
    }

    @Override
    public void markSeen() {
        asPerson("mark_bank_seen", Map.of(), ANY);
    }

    @Override
    public Map<String, Object> takeNotice() {
        return asPerson("take_bank_notice", Map.of(), OBJECT);
    }

    @Override
    public void resolve(UUID transactionId, ResolveBankTransactionRequest request) {
        asPerson("resolve_bank_transaction", Map.of("p_transaction_id", transactionId,
                "p_action", request.action().name(),
                "p", request.details() == null ? Map.of() : request.details()), ANY);
    }

    @Override
    public int confirm(List<UUID> transactionIds) {
        return asPerson("confirm_bank_transactions", Map.of("p_transaction_ids", transactionIds), COUNT);
    }

    @Override
    public boolean canStoreConnections() {
        return !secretKey.isBlank();
    }

    @Override
    public SavedConnection saveConnection(
            UUID authorizationId, String sessionId, Instant validUntil, List<AccountRow> accounts) {
        return asApi("save_bank_connection", Map.of("p_authorization_id", authorizationId,
                "p_session_id", sessionId, "p_valid_until", validUntil.toString(), "p_accounts", accounts), SAVED);
    }

    @Override
    public List<SyncTarget> beginSync(UUID userId) {
        Map<String, Object> body = new HashMap<>();
        body.put("p_user_id", userId);
        return asApi("begin_bank_sync", body, TARGETS);
    }

    @Override
    public void saveTransactions(UUID accountId, List<?> transactions) {
        asApi("save_bank_transactions", Map.of("p_account_id", accountId, "p_transactions", transactions), COUNT);
    }

    @Override
    public void finishSync(UUID connectionId, String outcome) {
        asApi("finish_bank_sync", Map.of("p_connection_id", connectionId, "p_outcome", outcome), ANY);
    }

    @Override
    public boolean claimSyncRun(String token) {
        return Boolean.TRUE.equals(asApi("claim_bank_sync_run", Map.of("p_token", token), ANSWER));
    }

    private <T> T asPerson(String function, Map<String, Object> body, ParameterizedTypeReference<T> type) {
        return withAvailability(() -> dataApiClient.callFunction(function, body, type));
    }

    private <T> T asApi(String function, Map<String, Object> body, ParameterizedTypeReference<T> type) {
        if (secretKey.isBlank()) {
            throw new BankUnavailableException(null);
        }
        return withAvailability(() -> restClient.post()
                .uri(uri -> uri.pathSegment("rpc", function).build())
                // Supabase sb_secret keys are opaque API keys, not JWTs.
                .header("apikey", secretKey)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(type));
    }

    private static <T> T withAvailability(Supplier<T> operation) {
        try {
            return operation.get();
        } catch (RestClientResponseException exception) {
            if (exception.getResponseBodyAsString().contains(FUNCTION_NOT_FOUND)) {
                throw new BankUnavailableException(exception);
            }
            throw exception;
        }
    }
}
