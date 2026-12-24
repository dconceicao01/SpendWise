package pt.spendwise.api.supabase;

import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class SupabaseBudgetStatisticsRepositoryTest {

    private static final UUID BUDGET_ID = UUID.fromString("ed7a90f2-f8f1-4f72-b5e5-1e4a09c20f66");
    private static final UUID PERIOD_ID = UUID.fromString("b68b3f39-09d0-4458-9c78-06afcf65ed2f");
    private static final UUID CATEGORY_ID = UUID.fromString("a7e37ca8-369f-4cf4-85a8-7cd83f5402a2");
    private static final UUID LABEL_ID = UUID.fromString("eea3f961-1f03-4608-a248-a0fd9fd321f0");
    private static final String REQUEST = "https://spendwise-test.supabase.co/rest/v1/budget_adjustments"
            + "?select=occurred_on,category_id,amount_delta,expense:expense_entries(label_id)"
            + "&budget_id=eq." + BUDGET_ID + "&corrected_expense_entry_id=not.is.null";
    private static final String ROWS = "[{\"occurred_on\":\"2026-12-10\",\"category_id\":\"" + CATEGORY_ID
            + "\",\"amount_delta\":150.00,\"expense\":{\"label_id\":\"" + LABEL_ID + "\"}}]";

    private MockRestServiceServer mockServer;
    private SupabaseBudgetStatisticsRepository repository;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://spendwise-test.supabase.co/rest/v1");
        mockServer = MockRestServiceServer.bindTo(builder).build();
        repository = new SupabaseBudgetStatisticsRepository(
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
    void readsOnlyAdjustmentsThatCorrectAnExpenseInThePeriod() {
        mockServer.expect(requestTo(REQUEST + "&period_id=eq." + PERIOD_ID + "&order=id.asc&limit=500&offset=0"))
                .andRespond(withSuccess(ROWS, MediaType.APPLICATION_JSON));

        assertThat(repository.findPeriodExpenseCorrections(BUDGET_ID, PERIOD_ID)).singleElement()
                .satisfies(correction -> {
                    assertThat(correction.labelId()).isEqualTo(LABEL_ID);
                    assertThat(correction.amountDelta()).isEqualByComparingTo("150");
                });
        mockServer.verify();
    }

    @Test
    void readsTheCorrectionsOfOneYear() {
        mockServer.expect(requestTo(REQUEST
                        + "&and=(occurred_on.gte.2026-01-01,occurred_on.lt.2027-01-01)&order=id.asc&limit=500&offset=0"))
                .andRespond(withSuccess(ROWS, MediaType.APPLICATION_JSON));

        assertThat(repository.findAnnualExpenseCorrections(BUDGET_ID, 2026)).hasSize(1);
        mockServer.verify();
    }
}
