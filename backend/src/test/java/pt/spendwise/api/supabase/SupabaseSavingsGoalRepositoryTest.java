package pt.spendwise.api.supabase;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pt.spendwise.api.budget.CreateSavingsGoalRequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class SupabaseSavingsGoalRepositoryTest {

    private static final String BASE_URL = "https://spendwise-test.supabase.co/rest/v1";
    private static final String ACCESS_TOKEN = "synthetic-current-user-jwt";
    private static final UUID BUDGET_ID = UUID.fromString("ed7a90f2-f8f1-4f72-b5e5-1e4a09c20f66");
    private static final UUID GOAL_ID = UUID.fromString("0d6e5a53-0f0c-4a35-9a1b-6d0f1f0c7b11");

    private MockRestServiceServer mockServer;
    private SupabaseSavingsGoalRepository repository;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl(BASE_URL);
        mockServer = MockRestServiceServer.bindTo(builder).build();
        repository = new SupabaseSavingsGoalRepository(
                new SupabaseDataApiClient(builder.build(), "sb_publishable_synthetic"));

        Jwt jwt = Jwt.withTokenValue(ACCESS_TOKEN)
                .header("alg", "RS256")
                .subject("462e86cb-e4f1-474f-9b4b-5290e7b84c8b")
                .build();
        JwtAuthenticationToken authentication = new JwtAuthenticationToken(jwt);
        authentication.setAuthenticated(true);
        SecurityContextHolder.getContext().setAuthentication(authentication);
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void listsGoalsWhenTheDatabaseHasNoEffectiveDateColumn() {
        expectGoalList(goalJson(""));

        var goals = repository.findGoals(BUDGET_ID);

        assertThat(goals).singleElement().satisfies(goal -> {
            assertThat(goal.id()).isEqualTo(GOAL_ID);
            assertThat(goal.automaticPercentage()).isEqualByComparingTo("10");
            assertThat(goal.configurationEffectiveOn()).isNull();
        });
        mockServer.verify();
    }

    @Test
    void keepsTheEffectiveDateWhenTheDatabaseReturnsIt() {
        expectGoalList(goalJson("\"configuration_effective_on\":\"2027-01-01\","));

        var goals = repository.findGoals(BUDGET_ID);

        assertThat(goals).singleElement().satisfies(goal ->
                assertThat(goal.configurationEffectiveOn()).isEqualTo(LocalDate.parse("2027-01-01")));
        mockServer.verify();
    }

    @Test
    void createsGoalsWithoutNamingTheEffectiveDateColumn() {
        mockServer.expect(requestTo(BASE_URL + "/savings_goals?select=*"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Prefer", "return=representation"))
                .andExpect(content().json("{\"budget_id\":\"" + BUDGET_ID + "\",\"name\":\"Holiday\"}"))
                .andRespond(withSuccess(goalJson(""), MediaType.APPLICATION_JSON));

        var goal = repository.createGoal(BUDGET_ID, new CreateSavingsGoalRequest(
                "Holiday", new BigDecimal("500"), null, new BigDecimal("10")));

        assertThat(goal).get().satisfies(created -> assertThat(created.id()).isEqualTo(GOAL_ID));
        mockServer.verify();
    }

    private void expectGoalList(String body) {
        mockServer.expect(requestTo(BASE_URL + "/savings_goals?select=*&budget_id=eq." + BUDGET_ID
                        + "&order=created_at.asc"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andRespond(withSuccess(body, MediaType.APPLICATION_JSON));
    }

    private static String goalJson(String effectiveDateField) {
        return "[{\"id\":\"" + GOAL_ID + "\",\"budget_id\":\"" + BUDGET_ID + "\","
                + "\"created_by_member_id\":\"5b0f7f0e-3c39-4c52-8c0e-2f6f0c1d9a77\","
                + "\"name\":\"Holiday\",\"target_amount\":500.0000,\"target_date\":null,"
                + "\"automatic_percentage\":10.00," + effectiveDateField
                + "\"archived_at\":null,\"created_at\":\"2026-12-04T15:00:00Z\","
                + "\"updated_at\":\"2026-12-04T15:00:00Z\"}]";
    }
}
