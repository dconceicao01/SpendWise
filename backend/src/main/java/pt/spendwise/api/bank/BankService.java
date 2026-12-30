package pt.spendwise.api.bank;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import pt.spendwise.api.bank.BankRepository.AccountRow;
import pt.spendwise.api.bank.BankRepository.SyncAccount;
import pt.spendwise.api.bank.BankRepository.SyncTarget;
import pt.spendwise.api.bank.EnableBankingClient.Account;
import pt.spendwise.api.bank.EnableBankingClient.Bank;
import pt.spendwise.api.bank.EnableBankingClient.Session;

/**
 * The signed-in person's bank connections. SpendWise only reads transactions, and keeps them apart until the
 * person confirms each one.
 */
@Service
public class BankService {

    private static final Logger LOGGER = LoggerFactory.getLogger(BankService.class);
    private static final String COUNTRY = "PT";
    private static final Duration LONGEST_PERMISSION = Duration.ofDays(180);
    private static final Duration BANK_LIST_AGE = Duration.ofHours(6);
    private static final Map<String, Object> UNAVAILABLE = Map.of("available", false);

    private final BankRepository repository;
    private final EnableBankingClient client;
    private final EnableBankingCredentials credentials;
    private final BankTransactionReader reader;
    private final String redirectUrl;
    private final Map<String, BankList> bankLists = new ConcurrentHashMap<>();

    public BankService(
            BankRepository repository,
            EnableBankingClient client,
            EnableBankingCredentials credentials,
            BankTransactionReader reader,
            @Value("${spendwise.invitation.base-url}") String webAddress) {
        this.repository = repository;
        this.client = client;
        this.credentials = credentials;
        this.reader = reader;
        this.redirectUrl = URI.create(webAddress).resolve("/bank/callback").toString();
    }

    /** Unavailable while the server or the database is not ready, so that the rest of the app keeps working. */
    public Map<String, Object> overview() {
        if (!isConfigured()) {
            return UNAVAILABLE;
        }
        try {
            Map<String, Object> overview = new HashMap<>(translatingErrors(repository::overview));
            boolean hasConnections = overview.get("connections") instanceof List<?> list && !list.isEmpty();
            overview.put("available", hasConnections || Boolean.TRUE.equals(overview.get("has_access")));
            return overview;
        } catch (BankUnavailableException exception) {
            return UNAVAILABLE;
        }
    }

    public List<String> bankNames() {
        requireConfigured();
        return banks(COUNTRY).stream().map(Bank::name).toList();
    }

    /** The bank's page. "client" says where the person comes back to: the app or the website. */
    public String connect(ConnectBankRequest request) {
        requireConfigured();
        Bank bank = findBank(request.bankName(), COUNTRY);
        if (bank == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This bank is not available");
        }
        String state = write(() -> repository.beginAuthorization(bank.name(), bank.country()));
        long seconds = bank.maximumConsentSeconds() == null ? LONGEST_PERMISSION.toSeconds()
                : Math.min(bank.maximumConsentSeconds(), LONGEST_PERMISSION.toSeconds());
        // A minute less, so that the time the request takes does not exceed the bank's limit.
        Instant validUntil = Instant.now().plusSeconds(seconds - 60).truncatedTo(ChronoUnit.SECONDS);
        String url = fromBank(() -> client.startAuthorization(bank, validUntil,
                request.client().name().toLowerCase(Locale.ROOT) + "." + state, redirectUrl, request.language()));
        if (url == null || !url.startsWith("https://")) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The bank could not be reached");
        }
        return url;
    }

    public Map<String, Object> complete(CompleteBankRequest request) {
        requireConfigured();
        UUID authorization = write(() -> repository.claimAuthorization(
                request.state().substring(request.state().indexOf('.') + 1)));
        Session session = fromBank(() -> client.createSession(request.code()));
        List<AccountRow> accounts = session.accounts() == null ? List.of()
                : session.accounts().stream().map(this::accountRow).filter(Objects::nonNull).toList();
        if (session.sessionId() == null || accounts.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT, "The bank shared no accounts");
        }
        Instant validUntil = session.access() == null || session.access().validUntil() == null
                ? Instant.now().plus(LONGEST_PERMISSION) : session.access().validUntil();
        var saved = write(() -> repository.saveConnection(authorization, session.sessionId(), validUntil, accounts));
        closeSessions(saved.oldSessions());
        Map<String, Object> overview = new HashMap<>(overview());
        overview.put("connection_id", saved.connectionId());
        return overview;
    }

    public Map<String, Object> saveAccounts(UUID connectionId, SaveBankAccountsRequest request) {
        return change(() -> repository.saveAccounts(connectionId, request));
    }

    public Map<String, Object> disconnect(UUID connectionId) {
        return change(() -> closeSessions(repository.deleteConnection(connectionId)));
    }

    public Map<String, Object> saveNotices(SaveBankNoticesRequest request) {
        return change(() -> repository.saveNotices(request));
    }

    public Map<String, Object> resolve(UUID transactionId, ResolveBankTransactionRequest request) {
        return change(() -> repository.resolve(transactionId, request));
    }

    public Map<String, Object> confirm(List<UUID> transactionIds) {
        return change(() -> repository.confirm(transactionIds));
    }

    /** The person opened the app: read what is new and take the list as seen. */
    public Map<String, Object> refresh(UUID userId, PersonRequest person) {
        if (!isConfigured()) {
            return UNAVAILABLE;
        }
        return change(() -> {
            repository.beginSync(userId).forEach(target -> sync(target, person));
            repository.markSeen();
        });
    }

    /** What the phone should announce. Empty when there is nothing. */
    public Map<String, Object> takeNotice() {
        if (!isConfigured()) {
            return Map.of();
        }
        try {
            return translatingErrors(repository::takeNotice);
        } catch (BankUnavailableException exception) {
            return Map.of();
        }
    }

    /** The scheduled update of every connection. Its password works once. */
    public void runScheduledUpdate(String token) {
        requireConfigured();
        if (!write(() -> repository.claimSyncRun(token))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Unknown update");
        }
        write(() -> repository.beginSync(null)).forEach(target -> sync(target, null));
    }

    /** The permissions to close after an account is deleted. A failure here never stops the deletion. */
    public List<String> sessionsOfLeavingPerson() {
        try {
            return repository.sessions();
        } catch (RuntimeException exception) {
            if (!(exception instanceof BankUnavailableException)) {
                LOGGER.warn("Bank permissions could not be read before an account deletion: {}",
                        exception.getClass().getSimpleName());
            }
            return List.of();
        }
    }

    public Object export() {
        try {
            return translatingErrors(repository::export);
        } catch (BankUnavailableException exception) {
            return null;
        }
    }

    /** One connection that fails does not stop the others. */
    private void sync(SyncTarget target, PersonRequest person) {
        String outcome = "OK";
        try {
            Map<String, String> headers = personHeaders(target, person);
            for (SyncAccount account : target.accounts()) {
                repository.saveTransactions(account.id(), reader.read(
                        client.bookedTransactions(account.uid(), account.from(), headers)));
            }
        } catch (EnableBankingException exception) {
            outcome = exception.reason().name();
        } catch (RestClientException exception) {
            outcome = "FAILED";
        }
        if (!outcome.equals("OK")) {
            LOGGER.warn("Bank update of connection {} ended as {}", target.connectionId(), outcome);
        }
        repository.finishSync(target.connectionId(), outcome);
    }

    /**
     * Tells the bank that the person is present, which lifts its daily limit. Banks want all the details they
     * ask for or none at all.
     */
    private Map<String, String> personHeaders(SyncTarget target, PersonRequest person) {
        if (person == null || person.address() == null) {
            return Map.of();
        }
        Map<String, String> known = new HashMap<>();
        known.put("Psu-Ip-Address", person.address());
        if (person.userAgent() != null) {
            known.put("Psu-User-Agent", person.userAgent());
        }
        Bank bank = findBank(target.bankName(), target.bankCountry());
        Set<String> names = Set.of("psu-ip-address", "psu-user-agent");
        boolean isEnough = bank != null && (bank.requiredPersonHeaders() == null
                || bank.requiredPersonHeaders().stream().allMatch(name -> names.contains(name.toLowerCase(Locale.ROOT))));
        return isEnough && known.size() == names.size() ? known : Map.of();
    }

    private AccountRow accountRow(Account account) {
        String iban = account.number() == null ? null : account.number().iban();
        String identity = iban == null || iban.isBlank() ? account.identificationHash() : iban.replaceAll("\\s", "");
        if (account.uid() == null || identity == null || account.currency() == null) {
            return null;
        }
        String name = account.details() != null && !account.details().isBlank() ? account.details()
                : account.product() != null && !account.product().isBlank() ? account.product() : "Conta";
        return new AccountRow(credentials.fingerprint(identity), account.uid(), BankTransactionReader.readable(name),
                iban == null || identity.length() < 4 ? null
                        : identity.substring(identity.length() - 4).toUpperCase(Locale.ROOT),
                account.currency());
    }

    private Bank findBank(String name, String country) {
        return banks(country).stream().filter(bank -> bank.name().equals(name)).findFirst().orElse(null);
    }

    private List<Bank> banks(String country) {
        BankList known = bankLists.get(country);
        if (known == null || known.readAt().isBefore(Instant.now().minus(BANK_LIST_AGE))) {
            known = new BankList(fromBank(() -> client.banks(country)), Instant.now());
            bankLists.put(country, known);
        }
        return known.banks();
    }

    /** SpendWise already forgot them, so a failure only leaves a permission nobody can use. */
    public void closeSessions(List<String> sessionIds) {
        if (!credentials.areConfigured()) {
            return;
        }
        for (String sessionId : sessionIds) {
            try {
                client.deleteSession(sessionId);
            } catch (EnableBankingException exception) {
                LOGGER.warn("A replaced or ended bank permission was not closed: {}", exception.reason());
            }
        }
    }

    private boolean isConfigured() {
        return credentials.areConfigured() && repository.canStoreConnections();
    }

    private void requireConfigured() {
        if (!isConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Bank connections are not available");
        }
    }

    private Map<String, Object> change(Runnable operation) {
        write(() -> {
            operation.run();
            return true;
        });
        return overview();
    }

    private static <T> T write(Supplier<T> operation) {
        try {
            return translatingErrors(operation);
        } catch (BankUnavailableException exception) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Bank connections are not available");
        }
    }

    private static <T> T fromBank(Supplier<T> operation) {
        try {
            return operation.get();
        } catch (EnableBankingException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The bank could not be reached");
        }
    }

    private static <T> T translatingErrors(Supplier<T> operation) {
        try {
            return operation.get();
        } catch (RestClientResponseException exception) {
            String response = exception.getResponseBodyAsString();
            int status = exception.getStatusCode().value();
            if (status == 401 || status == 403 || response.contains("42501")) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bank access denied");
            }
            if (response.contains("P0002")) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Record not found");
            }
            if (response.contains("23514")) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "The transaction does not fit there");
            }
            if (response.contains("22023") || response.contains("23503") || response.contains("23502")) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bank details are invalid");
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Bank data could not be reached");
        }
    }

    private record BankList(List<Bank> banks, Instant readAt) {
    }

    /** Where the person's request comes from. */
    public record PersonRequest(String address, String userAgent) {
    }
}
