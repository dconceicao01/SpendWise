package pt.spendwise.api.bank;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriBuilder;

/** Reads accounts and transactions through Enable Banking. It has no operation that moves money. */
@Component
public class EnableBankingClient {

    private static final int MAXIMUM_PAGES = 20;

    private final RestClient restClient;
    private final EnableBankingCredentials credentials;

    @Autowired
    public EnableBankingClient(
            RestClient.Builder builder,
            EnableBankingCredentials credentials,
            @Value("${spendwise.bank.api-url}") String apiUrl) {
        this(builder.baseUrl(apiUrl).requestFactory(requestFactory()).build(), credentials);
    }

    EnableBankingClient(RestClient restClient, EnableBankingCredentials credentials) {
        this.restClient = restClient;
        this.credentials = credentials;
    }

    public List<Bank> banks(String country) {
        BankList answer = call(HttpMethod.GET, uri -> uri.path("/aspsps")
                .queryParam("country", country).queryParam("psu_type", "personal").build(),
                null, Map.of(), BankList.class);
        return answer.aspsps() == null ? List.of() : answer.aspsps();
    }

    /** Where the person signs in at the bank. */
    public String startAuthorization(Bank bank, Instant validUntil, String state, String redirectUrl, String language) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("access", Map.of("valid_until", validUntil.toString(), "balances", false, "transactions", true));
        body.put("aspsp", Map.of("name", bank.name(), "country", bank.country()));
        body.put("state", state);
        body.put("redirect_url", redirectUrl);
        body.put("psu_type", "personal");
        body.put("language", language);
        return call(HttpMethod.POST, uri -> uri.path("/auth").build(), body, Map.of(), Authorization.class).url();
    }

    public Session createSession(String code) {
        return call(HttpMethod.POST, uri -> uri.path("/sessions").build(), Map.of("code", code), Map.of(), Session.class);
    }

    public void deleteSession(String sessionId) {
        call(HttpMethod.DELETE, uri -> uri.path("/sessions/{id}").build(sessionId), null, Map.of(), Object.class);
    }

    public List<Transaction> bookedTransactions(String accountUid, LocalDate from, Map<String, String> personHeaders) {
        List<Transaction> transactions = new ArrayList<>();
        String nextPage = null;
        for (int page = 0; page < MAXIMUM_PAGES; page++) {
            String continuation = nextPage;
            TransactionPage answer = call(HttpMethod.GET, uri -> {
                UriBuilder request = uri.path("/accounts/{uid}/transactions")
                        .queryParam("date_from", from).queryParam("transaction_status", "BOOK");
                // As a variable, because it can hold characters that need encoding.
                return continuation == null
                        ? request.build(accountUid)
                        : request.queryParam("continuation_key", "{key}").build(accountUid, continuation);
            }, null, personHeaders, TransactionPage.class);
            if (answer.transactions() != null) {
                transactions.addAll(answer.transactions());
            }
            nextPage = answer.continuationKey();
            if (nextPage == null || nextPage.isBlank()) {
                break;
            }
        }
        return transactions;
    }

    private <T> T call(HttpMethod method, Function<UriBuilder, java.net.URI> uri, Object body,
            Map<String, String> headers, Class<T> type) {
        RestClient.RequestBodySpec request = restClient.method(method).uri(uri)
                .headers(all -> {
                    all.setBearerAuth(credentials.token());
                    headers.forEach(all::set);
                });
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).body(body);
        }
        try {
            T answer = request.retrieve().body(type);
            if (answer == null && type != Object.class) {
                throw new EnableBankingException(EnableBankingException.Reason.FAILED);
            }
            return answer;
        } catch (RestClientResponseException exception) {
            throw new EnableBankingException(reason(exception));
        } catch (RestClientException exception) {
            throw new EnableBankingException(EnableBankingException.Reason.FAILED);
        }
    }

    private static EnableBankingException.Reason reason(RestClientResponseException exception) {
        String body = exception.getResponseBodyAsString();
        if (exception.getStatusCode().value() == 429 || body.contains("RATE_LIMIT_EXCEEDED")) {
            return EnableBankingException.Reason.RATE_LIMITED;
        }
        if (body.contains("EXPIRED_SESSION") || body.contains("CLOSED_SESSION") || body.contains("REVOKED_SESSION")) {
            return EnableBankingException.Reason.EXPIRED;
        }
        return EnableBankingException.Reason.FAILED;
    }

    private static SimpleClientHttpRequestFactory requestFactory() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        // Some banks take long to answer.
        factory.setReadTimeout(Duration.ofSeconds(25));
        return factory;
    }

    record BankList(List<Bank> aspsps) {
    }

    public record Bank(
            String name,
            String country,
            @JsonProperty("maximum_consent_validity") Long maximumConsentSeconds,
            @JsonProperty("required_psu_headers") List<String> requiredPersonHeaders) {
    }

    record Authorization(String url) {
    }

    public record Session(@JsonProperty("session_id") String sessionId, List<Account> accounts, Access access) {
    }

    public record Access(@JsonProperty("valid_until") Instant validUntil) {
    }

    /** The bank's "name" is left out: it is the holder's name. */
    public record Account(
            String uid,
            @JsonProperty("account_id") AccountNumber number,
            String details,
            String product,
            String currency,
            @JsonProperty("identification_hash") String identificationHash) {
    }

    public record AccountNumber(String iban) {
    }

    record TransactionPage(List<Transaction> transactions, @JsonProperty("continuation_key") String continuationKey) {
    }

    public record Transaction(
            @JsonProperty("entry_reference") String entryReference,
            @JsonProperty("merchant_category_code") String merchantCategoryCode,
            @JsonProperty("transaction_amount") Amount amount,
            Party creditor,
            @JsonProperty("creditor_account") AccountNumber creditorAccount,
            Party debtor,
            @JsonProperty("debtor_account") AccountNumber debtorAccount,
            @JsonProperty("bank_transaction_code") Code code,
            @JsonProperty("credit_debit_indicator") String direction,
            String status,
            @JsonProperty("booking_date") LocalDate bookingDate,
            @JsonProperty("value_date") LocalDate valueDate,
            @JsonProperty("transaction_date") LocalDate transactionDate,
            @JsonProperty("remittance_information") List<String> remittance) {
    }

    public record Amount(String currency, String amount) {
    }

    public record Party(String name) {
    }

    public record Code(String description, String code, @JsonProperty("sub_code") String subCode) {
    }
}
