package pt.spendwise.api.supabase;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pt.spendwise.api.bank.BankUnavailableException;
import pt.spendwise.api.bank.ResolveBankTransactionRequest;
import pt.spendwise.api.bank.ResolveBankTransactionRequest.Action;
import pt.spendwise.api.bank.ResolveBankTransactionRequest.Details;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class SupabaseBankRepositoryTest {

    private static final String RPC = "https://spendwise-test.supabase.co/rest/v1/rpc/";
    private static final UUID ID = UUID.fromString("ed7a90f2-f8f1-4f72-b5e5-1e4a09c20f66");

    private RestClient restClient;
    private MockRestServiceServer server;
    private SupabaseBankRepository repository;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://spendwise-test.supabase.co/rest/v1");
        server = MockRestServiceServer.bindTo(builder).build();
        restClient = builder.build();
        repository = repository("sb_secret_synthetic");
        JwtAuthenticationToken authentication = new JwtAuthenticationToken(
                Jwt.withTokenValue("synthetic-current-user-jwt").header("alg", "RS256").subject("user").build());
        authentication.setAuthenticated(true);
        SecurityContextHolder.getContext().setAuthentication(authentication);
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void answersAsThePersonAndSendsOnlyTheDetailsGiven() {
        server.expect(requestTo(RPC + "resolve_bank_transaction"))
                .andExpect(header("Authorization", "Bearer synthetic-current-user-jwt"))
                .andExpect(header("apikey", "sb_publishable_synthetic"))
                .andExpect(content().json("""
                        {"p_transaction_id":"%s","p_action":"REFUND","p":{"expense_id":"%s"}}""".formatted(ID, ID),
                        JsonCompareMode.STRICT))
                .andRespond(withStatus(HttpStatus.NO_CONTENT));

        repository.resolve(ID, new ResolveBankTransactionRequest(Action.REFUND, new Details(
                null, null, null, null, null, null, null, null, null, null, ID, null, null)));

        server.verify();
    }

    @Test
    void storesWhatTheBankSaysWithTheServerKeyOnly() {
        server.expect(requestTo(RPC + "begin_bank_sync"))
                .andExpect(header("apikey", "sb_secret_synthetic"))
                .andExpect(headerDoesNotExist("Authorization"))
                .andExpect(content().json("{\"p_user_id\":null}"))
                .andRespond(withSuccess("""
                        [{"connection_id":"%1$s","bank_name":"Caixa","bank_country":"PT",
                        "accounts":[{"id":"%1$s","uid":"u1","from":"2026-12-20"}]}]""".formatted(ID),
                        MediaType.APPLICATION_JSON));

        assertThat(repository.beginSync(null).getFirst().accounts().getFirst().from()).hasToString("2026-12-20");
    }

    @Test
    void isUnavailableWithoutTheServerKeyOrTheFunctions() {
        assertThat(repository("").canStoreConnections()).isFalse();
        assertThatThrownBy(() -> repository("").saveTransactions(ID, List.of()))
                .isInstanceOf(BankUnavailableException.class);

        server.expect(requestTo(RPC + "get_bank_overview"))
                .andRespond(withStatus(HttpStatus.NOT_FOUND).body("{\"code\":\"PGRST202\"}"));
        assertThatThrownBy(repository::overview).isInstanceOf(BankUnavailableException.class);
    }

    private SupabaseBankRepository repository(String secretKey) {
        return new SupabaseBankRepository(
                new SupabaseDataApiClient(restClient, "sb_publishable_synthetic"), restClient, secretKey);
    }
}
