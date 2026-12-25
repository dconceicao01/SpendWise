package pt.spendwise.api.supabase;

import java.math.BigDecimal;
import java.time.LocalDate;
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
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pt.spendwise.api.authorization.BudgetRole;
import pt.spendwise.api.budget.CreateExpenseRequest;
import pt.spendwise.api.budget.ExpenseInvoiceStatus;
import pt.spendwise.api.settlement.ExpensePaymentRequest;
import pt.spendwise.api.settlement.ExpenseShare;
import pt.spendwise.api.settlement.SettlementUnavailableException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class SupabaseBudgetSettlementRepositoryTest {

    private static final String RPC = "https://spendwise-test.supabase.co/rest/v1/rpc/";
    private static final UUID BUDGET_ID = UUID.fromString("ed7a90f2-f8f1-4f72-b5e5-1e4a09c20f66");
    private static final UUID MEMBER_ID = UUID.fromString("b68b3f39-09d0-4458-9c78-06afcf65ed2f");
    private static final UUID EXPENSE_ID = UUID.fromString("d46f9224-0113-4059-a5a1-bfab56a08340");

    private MockRestServiceServer server;
    private SupabaseBudgetSettlementRepository repository;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://spendwise-test.supabase.co/rest/v1");
        server = MockRestServiceServer.bindTo(builder).build();
        repository = new SupabaseBudgetSettlementRepository(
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
    void readsBalances() {
        server.expect(requestTo(RPC + "get_budget_settlement")).andRespond(withSuccess("""
                {"my_member_id":"%1$s","in_use":true,"members":[{"member_id":"%1$s","display_name":null,
                "role":"OWNER","active":true,"balance":-12.5}],"settlements":[]}""".formatted(MEMBER_ID),
                MediaType.APPLICATION_JSON));

        var settlement = repository.find(BUDGET_ID);

        assertThat(settlement.myMemberId()).isEqualTo(MEMBER_ID);
        assertThat(settlement.members().getFirst().role()).isEqualTo(BudgetRole.OWNER);
        assertThat(settlement.members().getFirst().balance()).isEqualByComparingTo("-12.5");
    }

    @Test
    void recordsTheExpenseAndItsPaymentInOneCall() {
        server.expect(requestTo(RPC + "record_shared_expense"))
                .andExpect(content().json("""
                        {"p_budget_id":"%s","p_amount":30,"p_spent_on":"2026-12-24","p_invoice_status":"NOT_REQUESTED",
                        "p_paid_by_member_id":"%2$s","p_shares":[{"member_id":"%2$s","amount":30}]}"""
                        .formatted(BUDGET_ID, MEMBER_ID)))
                .andRespond(withSuccess("\"" + EXPENSE_ID + "\"", MediaType.APPLICATION_JSON));

        UUID id = repository.recordExpense(BUDGET_ID,
                new CreateExpenseRequest(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), new BigDecimal("30"),
                        LocalDate.of(2026, 12, 24), null, ExpenseInvoiceStatus.NOT_REQUESTED, null),
                new ExpensePaymentRequest(MEMBER_ID, List.of(new ExpenseShare(MEMBER_ID, new BigDecimal("30")))));

        assertThat(id).isEqualTo(EXPENSE_ID);
        server.verify();
    }

    @Test
    void recognizesADatabaseWithoutTheMigration() {
        server.expect(requestTo(RPC + "get_budget_settlement")).andRespond(withStatus(HttpStatus.NOT_FOUND)
                .contentType(MediaType.APPLICATION_JSON).body("{\"code\":\"PGRST202\",\"message\":\"Could not find\"}"));

        assertThatThrownBy(() -> repository.find(BUDGET_ID)).isInstanceOf(SettlementUnavailableException.class);
    }
}
