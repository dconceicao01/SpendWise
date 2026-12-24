package pt.spendwise.api.supabase;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pt.spendwise.api.budget.CreateExpenseRequest;
import pt.spendwise.api.budget.CreateIncomeRequest;
import pt.spendwise.api.budget.CreateIncomeCorrectionRequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class SupabaseBudgetMovementRepositoryTest {

    private static final String ACCESS_TOKEN = "synthetic-current-user-jwt";
    private static final UUID BUDGET_ID = UUID.fromString("ed7a90f2-f8f1-4f72-b5e5-1e4a09c20f66");
    private static final UUID PERIOD_ID = UUID.fromString("b68b3f39-09d0-4458-9c78-06afcf65ed2f");
    private static final UUID CATEGORY_ID = UUID.fromString("a7e37ca8-369f-4cf4-85a8-7cd83f5402a2");
    private static final UUID ENTRY_ID = UUID.fromString("d46f9224-0113-4059-a5a1-bfab56a08340");
    private static final UUID ALLOCATION_ID = UUID.fromString("da5e407d-e5bb-432a-b035-80f7234ca6a2");

    private MockRestServiceServer mockServer;
    private SupabaseBudgetMovementRepository movementRepository;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://spendwise-test.supabase.co/rest/v1");
        mockServer = MockRestServiceServer.bindTo(builder).build();
        movementRepository = new SupabaseBudgetMovementRepository(
                new SupabaseDataApiClient(builder.build(), "sb_publishable_synthetic"));

        Jwt jwt = Jwt.withTokenValue(ACCESS_TOKEN)
                .header("alg", "RS256")
                .subject("462e86cb-e4f1-474f-9b4b-5290e7b84c8b")
                .build();
        JwtAuthenticationToken authentication = new JwtAuthenticationToken(jwt);
        authentication.setAuthenticated(true);
        org.springframework.security.core.context.SecurityContextHolder.getContext()
                .setAuthentication(authentication);
    }

    @AfterEach
    void clearSecurityContext() {
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
    }

    @Test
    void recordsExpenseThroughTheAuthenticatedRpcAndReadsItBack() {
        mockServer.expect(requestTo("https://spendwise-test.supabase.co/rest/v1/rpc/record_expense"))
                .andExpect(method(org.springframework.http.HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(content().json("{\"p_budget_id\":\"" + BUDGET_ID
                        + "\",\"p_period_id\":\"" + PERIOD_ID
                        + "\",\"p_category_id\":\"" + CATEGORY_ID
                        + "\",\"p_label_id\":\"eea3f961-1f03-4608-a248-a0fd9fd321f0"
                        + "\",\"p_amount\":12.50,\"p_spent_on\":\"2026-11-22\",\"p_description\":\"Lunch\","
                        + "\"p_invoice_status\":\"REQUESTED\",\"p_supplier_nipc\":\"509123456\"}"))
                .andRespond(withSuccess("\"" + ENTRY_ID + "\"", MediaType.APPLICATION_JSON));
        mockServer.expect(requestTo("https://spendwise-test.supabase.co/rest/v1/expense_entries?select=id,budget_id,period_id,category_id,label_id,recorded_by_member_id,amount,spent_on,description,invoice_status,supplier_nipc,created_at,label:expense_labels(name,is_system),corrections:budget_adjustments(amount_delta)&budget_id=eq."
                        + BUDGET_ID + "&id=eq." + ENTRY_ID + "&limit=1"))
                .andExpect(header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andRespond(withSuccess("[{\"id\":\"" + ENTRY_ID + "\",\"budget_id\":\"" + BUDGET_ID
                        + "\",\"period_id\":\"" + PERIOD_ID + "\",\"category_id\":\"" + CATEGORY_ID
                        + "\",\"label_id\":\"eea3f961-1f03-4608-a248-a0fd9fd321f0\",\"label\":{\"name\":\"Lunch\",\"is_system\":false},"
                        + "\"recorded_by_member_id\":\"5988f040-a1f5-492f-a2ab-4e7b6d93c8c3\","
                        + "\"amount\":12.50,\"spent_on\":\"2026-11-22\",\"description\":\"Lunch\","
                        + "\"invoice_status\":\"REQUESTED\",\"supplier_nipc\":\"509123456\","
                        + "\"created_at\":\"2026-11-22T17:00:00Z\"}]", MediaType.APPLICATION_JSON));

        var expense = movementRepository.recordExpense(
                BUDGET_ID,
                new CreateExpenseRequest(PERIOD_ID, CATEGORY_ID, UUID.fromString("eea3f961-1f03-4608-a248-a0fd9fd321f0"),
                        new BigDecimal("12.50"), LocalDate.of(2026, 11, 22), "Lunch",
                        pt.spendwise.api.budget.ExpenseInvoiceStatus.REQUESTED, "509123456"));

        assertThat(expense).isPresent();
        assertThat(expense.orElseThrow().id()).isEqualTo(ENTRY_ID);
        assertThat(expense.orElseThrow().amount()).isEqualByComparingTo("12.50");
        mockServer.verify();
    }

    @Test
    void listsOnlyRequestedInvoicesWithinTheSelectedCalendarMonth() {
        mockServer.expect(requestTo(org.hamcrest.Matchers.containsString(
                        "https://spendwise-test.supabase.co/rest/v1/expense_entries?")))
                .andExpect(method(org.springframework.http.HttpMethod.GET))
                .andExpect(queryParam("invoice_status", "eq.REQUESTED"))
                .andExpect(queryParam("and", "(spent_on.gte.2026-11-01,spent_on.lt.2026-12-01)"))
                .andRespond(withSuccess("[{\"id\":\"" + ENTRY_ID + "\",\"budget_id\":\"" + BUDGET_ID
                        + "\",\"period_id\":\"" + PERIOD_ID + "\",\"category_id\":\"" + CATEGORY_ID
                        + "\",\"label_id\":\"eea3f961-1f03-4608-a248-a0fd9fd321f0\","
                        + "\"label\":{\"name\":\"Alimentação\",\"is_system\":false},"
                        + "\"recorded_by_member_id\":\"5988f040-a1f5-492f-a2ab-4e7b6d93c8c3\","
                        + "\"amount\":12.50,\"spent_on\":\"2026-11-18\",\"description\":\"Almoço\","
                        + "\"invoice_status\":\"REQUESTED\",\"supplier_nipc\":\"509123456\","
                        + "\"created_at\":\"2026-11-18T17:00:00Z\","
                        + "\"corrections\":[{\"amount_delta\":4.50},{\"amount_delta\":-1.00}]}]", MediaType.APPLICATION_JSON));

        var invoices = movementRepository.findRequestedInvoices(
                BUDGET_ID, LocalDate.of(2026, 11, 1), LocalDate.of(2026, 12, 1), 100, 0);

        assertThat(invoices).hasSize(1);
        assertThat(invoices.getFirst().invoiceStatus())
                .isEqualTo(pt.spendwise.api.budget.ExpenseInvoiceStatus.REQUESTED);
        assertThat(invoices.getFirst().supplierNipc()).isEqualTo("509123456");
        assertThat(invoices.getFirst().amount()).isEqualByComparingTo("12.50");
        assertThat(invoices.getFirst().correctedAmount()).isEqualByComparingTo("9.00");
        mockServer.verify();
    }

    @Test
    void listsRequestedInvoicesForTheSelectedYear() {
        mockServer.expect(requestTo(org.hamcrest.Matchers.containsString(
                        "https://spendwise-test.supabase.co/rest/v1/expense_entries?")))
                .andExpect(method(org.springframework.http.HttpMethod.GET))
                .andExpect(queryParam("invoice_status", "eq.REQUESTED"))
                .andExpect(queryParam("and", "(spent_on.gte.2026-01-01,spent_on.lt.2027-01-01)"))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));

        var invoices = movementRepository.findRequestedInvoices(
                BUDGET_ID, LocalDate.of(2026, 1, 1), LocalDate.of(2027, 1, 1), 100, 0);

        assertThat(invoices).isEmpty();
        mockServer.verify();
    }

    @Test
    void recordsIncomeAtomicallyAndReturnsItsAllocationSnapshot() {
        mockServer.expect(requestTo("https://spendwise-test.supabase.co/rest/v1/rpc/record_income_with_description"))
                .andExpect(method(org.springframework.http.HttpMethod.POST))
                .andExpect(content().json("{\"p_budget_id\":\"" + BUDGET_ID
                        + "\",\"p_period_id\":\"" + PERIOD_ID
                        + "\",\"p_amount\":900.00,\"p_occurred_on\":\"2026-11-22\","
                        + "\"p_description\":\"Salário\",\"p_schedule_id\":null,\"p_scheduled_for\":null,\"p_recorder_member_id\":null}"))
                .andRespond(withSuccess("\"" + ENTRY_ID + "\"", MediaType.APPLICATION_JSON));
        mockServer.expect(requestTo("https://spendwise-test.supabase.co/rest/v1/income_entries?select=id,budget_id,period_id,income_member_id,recorded_by_member_id,allocation_set_id,schedule_id,scheduled_for,amount,occurred_on,description,created_at&budget_id=eq."
                        + BUDGET_ID + "&id=eq." + ENTRY_ID + "&limit=1"))
                .andRespond(withSuccess("[{\"id\":\"" + ENTRY_ID + "\",\"budget_id\":\"" + BUDGET_ID
                        + "\",\"period_id\":\"" + PERIOD_ID + "\","
                        + "\"income_member_id\":\"5988f040-a1f5-492f-a2ab-4e7b6d93c8c3\","
                        + "\"recorded_by_member_id\":\"5988f040-a1f5-492f-a2ab-4e7b6d93c8c3\","
                        + "\"allocation_set_id\":\"" + ALLOCATION_ID
                        + "\",\"schedule_id\":null,\"scheduled_for\":null,\"amount\":900.00,"
                        + "\"occurred_on\":\"2026-11-22\",\"description\":\"Salário\",\"created_at\":\"2026-11-22T17:00:00Z\"}]",
                        MediaType.APPLICATION_JSON));
        mockServer.expect(requestTo("https://spendwise-test.supabase.co/rest/v1/income_allocation_snapshots?select=income_entry_id,category_id,percentage_basis_points,allocated_amount&budget_id=eq."
                        + BUDGET_ID + "&income_entry_id=in.(" + ENTRY_ID + ")&order=category_id.asc"))
                .andRespond(withSuccess("[{\"income_entry_id\":\"" + ENTRY_ID + "\",\"category_id\":\"" + CATEGORY_ID
                        + "\",\"percentage_basis_points\":10000,\"allocated_amount\":900.00}]",
                        MediaType.APPLICATION_JSON));

        var income = movementRepository.recordIncome(
                BUDGET_ID, new CreateIncomeRequest(PERIOD_ID, new BigDecimal("900.00"), LocalDate.of(2026, 11, 22), "Salário"));

        assertThat(income).isPresent();
        assertThat(income.orElseThrow().description()).isEqualTo("Salário");
        assertThat(income.orElseThrow().allocationSnapshot()).hasSize(1);
        assertThat(income.orElseThrow().allocationSnapshot().getFirst().allocatedAmount())
                .isEqualByComparingTo("900.00");
        mockServer.verify();
    }

    @Test
    void recordsIncomeCorrectionUsingTheSelectedPeriodAndActiveAllocationSnapshot() {
        UUID correctionId = UUID.fromString("c1d8ea22-1919-47d5-b161-b101b0dba548");
        UUID recorderId = UUID.fromString("5988f040-a1f5-492f-a2ab-4e7b6d93c8c3");
        mockServer.expect(requestTo("https://spendwise-test.supabase.co/rest/v1/rpc/record_income_correction"))
                .andExpect(method(org.springframework.http.HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(content().json("{\"p_budget_id\":\"" + BUDGET_ID
                        + "\",\"p_income_entry_id\":\"" + ENTRY_ID
                        + "\",\"p_period_id\":\"" + PERIOD_ID
                        + "\",\"p_amount_delta\":-25.00,\"p_occurred_on\":\"2026-11-22\","
                        + "\"p_reason\":\"Rendimento registado em excesso\"}"))
                .andRespond(withSuccess("\"" + correctionId + "\"", MediaType.APPLICATION_JSON));
        mockServer.expect(requestTo("https://spendwise-test.supabase.co/rest/v1/income_corrections?select=id,budget_id,income_entry_id,period_id,allocation_set_id,recorded_by_member_id,amount_delta,reason,occurred_on,created_at&budget_id=eq."
                        + BUDGET_ID + "&id=eq." + correctionId + "&limit=1"))
                .andRespond(withSuccess("[{\"id\":\"" + correctionId + "\",\"budget_id\":\"" + BUDGET_ID
                        + "\",\"income_entry_id\":\"" + ENTRY_ID + "\",\"period_id\":\"" + PERIOD_ID
                        + "\",\"allocation_set_id\":\"" + ALLOCATION_ID + "\",\"recorded_by_member_id\":\""
                        + recorderId + "\",\"amount_delta\":-25.00,\"reason\":\"Rendimento registado em excesso\","
                        + "\"occurred_on\":\"2026-11-22\",\"created_at\":\"2026-11-22T17:00:00Z\"}]",
                        MediaType.APPLICATION_JSON));
        mockServer.expect(requestTo("https://spendwise-test.supabase.co/rest/v1/income_correction_allocation_snapshots?select=income_correction_id,category_id,percentage_basis_points,allocated_amount&budget_id=eq."
                        + BUDGET_ID + "&income_correction_id=in.(" + correctionId + ")&order=category_id.asc"))
                .andRespond(withSuccess("[{\"income_correction_id\":\"" + correctionId
                        + "\",\"category_id\":\"" + CATEGORY_ID
                        + "\",\"percentage_basis_points\":10000,\"allocated_amount\":-25.00}]",
                        MediaType.APPLICATION_JSON));

        var correction = movementRepository.recordIncomeCorrection(
                BUDGET_ID,
                ENTRY_ID,
                new CreateIncomeCorrectionRequest(
                        PERIOD_ID,
                        new BigDecimal("-25.00"),
                        LocalDate.of(2026, 11, 22),
                        "Rendimento registado em excesso"));

        assertThat(correction).isPresent();
        assertThat(correction.orElseThrow().periodId()).isEqualTo(PERIOD_ID);
        assertThat(correction.orElseThrow().allocationSnapshot()).hasSize(1);
        assertThat(correction.orElseThrow().allocationSnapshot().getFirst().allocatedAmount())
                .isEqualByComparingTo("-25.00");
        mockServer.verify();
    }
}
