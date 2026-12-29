package pt.spendwise.api.supabase;

import java.time.LocalDate;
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
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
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
    void readsTheOverviewWithTheDayOfThePerson() {
        mockServer.expect(requestTo("https://spendwise-test.supabase.co/rest/v1/rpc/budget_statistics_overview"))
                .andExpect(content().json("{\"p_budget_id\":\"" + BUDGET_ID + "\",\"p_period_id\":\"" + PERIOD_ID
                        + "\",\"p_today\":\"2026-12-18\"}"))
                .andRespond(withSuccess(
                        """
                        {"elapsed_days":18,"periods":[{"period_id":"%s","starts_on":"2026-12-01",
                         "ends_on":"2026-12-31","income":1850,"expense":700,"adjustment":0,
                         "spending":[{"category_id":"%s","category_name":"Home","label_id":"%s",
                          "label_name":"Rent","is_fixed":true,"amount":700,"amount_to_day":650}],
                         "biggest":[]}]}
                        """.formatted(PERIOD_ID, CATEGORY_ID, LABEL_ID),
                        MediaType.APPLICATION_JSON));

        var overview = repository.findOverview(BUDGET_ID, PERIOD_ID, LocalDate.of(2026, 12, 18));

        assertThat(overview.elapsedDays()).isEqualTo(18);
        assertThat(overview.periods()).singleElement().satisfies(period ->
                assertThat(period.spending()).singleElement().satisfies(spending -> {
                    assertThat(spending.isFixed()).isTrue();
                    assertThat(spending.amountToDay()).isEqualByComparingTo("650");
                }));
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
