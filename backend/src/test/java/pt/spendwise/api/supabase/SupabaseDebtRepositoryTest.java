package pt.spendwise.api.supabase;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pt.spendwise.api.debt.Debt;
import pt.spendwise.api.debt.DebtDirection;
import pt.spendwise.api.debt.DebtsUnavailableException;
import pt.spendwise.api.debt.SaveDebtRequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class SupabaseDebtRepositoryTest {

    private static final String RPC = "https://spendwise-test.supabase.co/rest/v1/rpc/";
    private static final UUID ID = UUID.fromString("ed7a90f2-f8f1-4f72-b5e5-1e4a09c20f66");

    private MockRestServiceServer server;
    private SupabaseDebtRepository repository;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://spendwise-test.supabase.co/rest/v1");
        server = MockRestServiceServer.bindTo(builder).build();
        repository = new SupabaseDebtRepository(
                new SupabaseDataApiClient(builder.build(), "sb_publishable_synthetic"));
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
    void readsDebtsAndPayments() {
        server.expect(requestTo(RPC + "list_debts")).andRespond(withSuccess("""
                [{"id":"%1$s","direction":"I_OWE","person_name":"Ana","currency_code":"EUR","amount":20,
                "remaining":12.5,"incurred_on":"2026-12-01","due_on":null,"note":null,
                "payments":[{"id":"%1$s","amount":7.5,"paid_on":"2026-12-10"}]}]""".formatted(ID),
                MediaType.APPLICATION_JSON));

        Debt debt = repository.findAll().getFirst();

        assertThat(debt.direction()).isEqualTo(DebtDirection.I_OWE);
        assertThat(debt.remaining()).isEqualByComparingTo("12.5");
        assertThat(debt.dueOn()).isNull();
        assertThat(debt.payments().getFirst().paidOn()).isEqualTo(LocalDate.of(2026, 12, 10));
    }

    @Test
    void sendsANewDebtWithoutAnId() {
        server.expect(requestTo(RPC + "save_debt"))
                .andExpect(content().json("""
                        {"p_debt_id":null,"p_direction":"OWED_TO_ME","p_person_name":"Ana","p_currency_code":"EUR",
                        "p_amount":20,"p_incurred_on":"2026-12-01","p_due_on":null,"p_note":null}"""))
                .andRespond(withSuccess("\"" + ID + "\"", MediaType.APPLICATION_JSON));

        repository.save(null, new SaveDebtRequest(DebtDirection.OWED_TO_ME, "Ana", "EUR", new BigDecimal("20"),
                LocalDate.of(2026, 12, 1), null, null));

        server.verify();
    }

    @Test
    void recognizesADatabaseWithoutTheMigration() {
        server.expect(requestTo(RPC + "list_debts")).andRespond(withStatus(HttpStatus.NOT_FOUND)
                .contentType(MediaType.APPLICATION_JSON).body("{\"code\":\"PGRST202\",\"message\":\"Could not find\"}"));

        assertThatThrownBy(() -> repository.findAll()).isInstanceOf(DebtsUnavailableException.class);
    }
}
