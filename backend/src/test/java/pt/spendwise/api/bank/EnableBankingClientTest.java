package pt.spendwise.api.bank;

import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jwt.SignedJWT;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class EnableBankingClientTest {

    private static final String API = "https://bank.example";

    private MockRestServiceServer server;
    private EnableBankingClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl(API);
        server = MockRestServiceServer.bindTo(builder).build();
        client = new EnableBankingClient(builder.build(), TestKeys.credentials());
    }

    @Test
    void signsEveryRequestAsTheApplication() {
        server.expect(requestTo(API + "/aspsps?country=PT&psu_type=personal"))
                .andExpect(request -> {
                    String value = request.getHeaders().getFirst("Authorization").substring("Bearer ".length());
                    try {
                        SignedJWT jwt = SignedJWT.parse(value);
                        assertThat(jwt.verify(new RSASSAVerifier((RSAPublicKey) TestKeys.PAIR.getPublic()))).isTrue();
                        assertThat(jwt.getHeader().getKeyID()).isEqualTo("app-id");
                        assertThat(jwt.getJWTClaimsSet().getIssuer()).isEqualTo("enablebanking.com");
                        assertThat(jwt.getJWTClaimsSet().getAudience()).containsExactly("api.enablebanking.com");
                    } catch (Exception exception) {
                        throw new AssertionError(exception);
                    }
                })
                .andRespond(withSuccess("""
                        {"aspsps":[{"name":"Caixa","country":"PT","maximum_consent_validity":15552000,"beta":false}]}""",
                        MediaType.APPLICATION_JSON));

        assertThat(client.banks("PT").getFirst().name()).isEqualTo("Caixa");
    }

    @Test
    void asksOnlyToReadTransactions() {
        server.expect(requestTo(API + "/auth"))
                .andExpect(content().json("""
                        {"access":{"valid_until":"2027-06-01T00:00:00Z","balances":false,"transactions":true},
                        "aspsp":{"name":"Caixa","country":"PT"},"state":"app.x","redirect_url":"https://web/bank/callback",
                        "psu_type":"personal","language":"pt"}"""))
                .andRespond(withSuccess("{\"url\":\"https://bank.example/go\"}", MediaType.APPLICATION_JSON));

        assertThat(client.startAuthorization(new EnableBankingClient.Bank("Caixa", "PT", null, null),
                Instant.parse("2027-06-01T00:00:00Z"), "app.x", "https://web/bank/callback", "pt"))
                .isEqualTo("https://bank.example/go");
    }

    @Test
    void readsEveryPage() {
        String page = API + "/accounts/u1/transactions?date_from=2026-12-20&transaction_status=BOOK";
        server.expect(requestTo(page)).andExpect(header("Psu-Ip-Address", "192.0.2.1"))
                .andRespond(withSuccess("{\"transactions\":[{\"entry_reference\":\"1\"}],\"continuation_key\":\"a+/b\"}",
                        MediaType.APPLICATION_JSON));
        server.expect(requestTo(page + "&continuation_key=a%2B%2Fb"))
                .andRespond(withSuccess("{\"transactions\":[{\"entry_reference\":\"2\"}],\"continuation_key\":null}",
                        MediaType.APPLICATION_JSON));

        assertThat(client.bookedTransactions("u1", LocalDate.of(2026, 12, 20), Map.of("Psu-Ip-Address", "192.0.2.1")))
                .extracting(EnableBankingClient.Transaction::entryReference).containsExactly("1", "2");
    }

    @Test
    void explainsFailuresWithoutTheBanksAnswer() {
        expectFailure(HttpStatus.UNAUTHORIZED, "{\"error\":\"EXPIRED_SESSION\",\"message\":\"private\"}",
                EnableBankingException.Reason.EXPIRED);
        expectFailure(HttpStatus.TOO_MANY_REQUESTS, "{\"error\":\"ASPSP_RATE_LIMIT_EXCEEDED\",\"message\":\"private\"}",
                EnableBankingException.Reason.RATE_LIMITED);
        expectFailure(HttpStatus.BAD_GATEWAY, "private", EnableBankingException.Reason.FAILED);
    }

    private void expectFailure(HttpStatus status, String body, EnableBankingException.Reason reason) {
        server.reset();
        server.expect(requestTo(API + "/sessions")).andRespond(withStatus(status).body(body));
        assertThatThrownBy(() -> client.createSession("code"))
                .isInstanceOfSatisfying(EnableBankingException.class, exception -> {
                    assertThat(exception.reason()).isEqualTo(reason);
                    assertThat(exception).hasNoCause();
                    assertThat(exception.getMessage()).doesNotContain("private");
                });
    }
}
