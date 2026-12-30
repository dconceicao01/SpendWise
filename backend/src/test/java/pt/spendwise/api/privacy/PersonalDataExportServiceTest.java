package pt.spendwise.api.privacy;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pt.spendwise.api.bank.BankService;
import pt.spendwise.api.budget.AllocationSetService;
import pt.spendwise.api.budget.BudgetCategoryService;
import pt.spendwise.api.budget.BudgetMovementService;
import pt.spendwise.api.budget.BudgetPeriodService;
import pt.spendwise.api.budget.BudgetResponse;
import pt.spendwise.api.budget.BudgetService;
import pt.spendwise.api.budget.BudgetType;
import pt.spendwise.api.budget.ExpenseScheduleResponse;
import pt.spendwise.api.budget.ExpenseScheduleService;
import pt.spendwise.api.budget.ExpenseSchedulesUnavailableException;
import pt.spendwise.api.budget.IncomeScheduleFrequency;
import pt.spendwise.api.budget.IncomeScheduleService;
import pt.spendwise.api.budget.IncomeScheduleStatus;
import pt.spendwise.api.budget.MonthlyShortMonthBehavior;
import pt.spendwise.api.budget.IncomeCorrectionAllocationResponse;
import pt.spendwise.api.budget.IncomeCorrectionResponse;
import pt.spendwise.api.budget.ExpenseLabelService;
import pt.spendwise.api.budget.SavingsGoalService;
import pt.spendwise.api.authorization.BudgetRole;
import pt.spendwise.api.debt.Debt;
import pt.spendwise.api.debt.DebtDirection;
import pt.spendwise.api.debt.DebtListResponse;
import pt.spendwise.api.debt.DebtPerson;
import pt.spendwise.api.debt.DebtService;
import pt.spendwise.api.settlement.BudgetSettlement;
import pt.spendwise.api.settlement.BudgetSettlementService;
import pt.spendwise.api.settlement.ExpensePayments;
import pt.spendwise.api.settlement.ExpenseShare;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PersonalDataExportServiceTest {

    private static final UUID BUDGET_ID = UUID.fromString("c78becb5-8000-49ab-a29c-9a8e4cab65f9");

    private PrivacyExportRepository exportRepository;
    private BudgetService budgetService;
    private BudgetPeriodService periodService;
    private BudgetCategoryService categoryService;
    private AllocationSetService allocationService;
    private BudgetMovementService movementService;
    private IncomeScheduleService scheduleService;
    private ExpenseScheduleService expenseScheduleService;
    private ExpenseLabelService expenseLabelService;
    private SavingsGoalService savingsGoalService;
    private BudgetSettlementService settlementService;
    private DebtService debtService;
    private PersonalDataExportService service;

    @BeforeEach
    void setUp() {
        exportRepository = mock(PrivacyExportRepository.class);
        budgetService = mock(BudgetService.class);
        periodService = mock(BudgetPeriodService.class);
        categoryService = mock(BudgetCategoryService.class);
        allocationService = mock(AllocationSetService.class);
        movementService = mock(BudgetMovementService.class);
        scheduleService = mock(IncomeScheduleService.class);
        expenseScheduleService = mock(ExpenseScheduleService.class);
        expenseLabelService = mock(ExpenseLabelService.class);
        savingsGoalService = mock(SavingsGoalService.class);
        settlementService = mock(BudgetSettlementService.class);
        debtService = mock(DebtService.class);
        when(debtService.list()).thenReturn(new DebtListResponse(false, List.of(), List.of()));
        service = new PersonalDataExportService(exportRepository, budgetService, periodService, categoryService,
                allocationService, movementService, scheduleService, expenseScheduleService, expenseLabelService,
                savingsGoalService, settlementService, debtService, mock(BankService.class));
    }

    @Test
    void exportsOwnProfileAndAllReadableBudgetSections() {
        BudgetResponse budget = new BudgetResponse(BUDGET_ID, "Home", BudgetType.PERSONAL, "EUR", null, null, null);
        ExportProfile profile = new ExportProfile(UUID.randomUUID(), "duarte@example.test", "Duarte", null, "EUR", null, null);
        when(exportRepository.findCurrentUserProfile()).thenReturn(Optional.of(profile));
        when(budgetService.listForCurrentUser()).thenReturn(List.of(budget));
        when(periodService.list(BUDGET_ID)).thenReturn(List.of());
        when(categoryService.list(BUDGET_ID)).thenReturn(List.of());
        when(allocationService.list(BUDGET_ID)).thenReturn(List.of());
        when(movementService.listIncomes(BUDGET_ID, null, 100, 0)).thenReturn(List.of());
        when(movementService.listExpenses(BUDGET_ID, null, 100, 0)).thenReturn(List.of());
        when(movementService.listAdjustments(BUDGET_ID, null, 100, 0)).thenReturn(List.of());
        IncomeCorrectionResponse correction = new IncomeCorrectionResponse(
                UUID.fromString("0bf26f41-5403-4b36-a9f4-0e7faf321234"),
                BUDGET_ID,
                UUID.fromString("0bf26f41-5403-4b36-a9f4-0e7faf321235"),
                UUID.fromString("0bf26f41-5403-4b36-a9f4-0e7faf321236"),
                UUID.fromString("0bf26f41-5403-4b36-a9f4-0e7faf321237"),
                UUID.fromString("0bf26f41-5403-4b36-a9f4-0e7faf321239"),
                new BigDecimal("-25.00"),
                "Rendimento corrigido",
                LocalDate.of(2026, 11, 1),
                Instant.parse("2026-11-22T10:02:00Z"),
                List.of(new IncomeCorrectionAllocationResponse(
                        UUID.fromString("0bf26f41-5403-4b36-a9f4-0e7faf321238"),
                        10000,
                        new BigDecimal("-25.0000"))));
        when(movementService.listIncomeCorrections(BUDGET_ID, null, 100, 0)).thenReturn(List.of(correction));
        when(scheduleService.list(BUDGET_ID, 100, 0)).thenReturn(List.of());

        PersonalDataExport export = service.exportForCurrentUser();

        assertThat(export.profile()).isEqualTo(profile);
        assertThat(export.generatedAt()).isNotNull();
        assertThat(export.budgets()).hasSize(1);
        assertThat(export.budgets().getFirst().budget()).isEqualTo(budget);
        assertThat(export.budgets().getFirst().incomes()).isEmpty();
        assertThat(export.budgets().getFirst().incomeCorrections())
                .containsExactly(new ExportIncomeCorrection(
                        correction.id(), correction.incomeEntryId(), correction.periodId(),
                        correction.allocationSetId(), correction.amountDelta(), correction.reason(), correction.occurredOn(),
                        correction.createdAt(), correction.allocationSnapshot()));
        verify(periodService).list(BUDGET_ID);
        verify(categoryService).list(BUDGET_ID);
        verify(allocationService).list(BUDGET_ID);
    }

    @Test
    void exportsOnlyTheOwnPartOfSharedBalances() {
        UUID me = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        UUID expense = UUID.randomUUID();
        UUID payment = UUID.randomUUID();
        Instant paidAt = Instant.parse("2026-12-24T10:00:00Z");
        when(budgetService.listForCurrentUser()).thenReturn(List.of(
                new BudgetResponse(BUDGET_ID, "Flat", BudgetType.SHARED, "EUR", null, null, null)));
        when(settlementService.find(BUDGET_ID)).thenReturn(Optional.of(new BudgetSettlement(me, true,
                List.of(new BudgetSettlement.Member(me, "Me", BudgetRole.OWNER, true, new BigDecimal("-10")),
                        new BudgetSettlement.Member(other, "Other", BudgetRole.CONTRIBUTOR, true, BigDecimal.TEN)),
                List.of(new BudgetSettlement.Payment(payment, me, other, me, new BigDecimal("20"), paidAt, null)))));
        when(settlementService.listExpensePayments(BUDGET_ID, null)).thenReturn(new ExpensePayments(List.of(
                new ExpensePayments.ExpensePayment(expense, other, List.of(
                        new ExpenseShare(me, new BigDecimal("30")), new ExpenseShare(other, new BigDecimal("30")))),
                new ExpensePayments.ExpensePayment(UUID.randomUUID(), other, List.of(
                        new ExpenseShare(other, new BigDecimal("5"))))), List.of()));

        assertThat(service.exportForCurrentUser().budgets().getFirst().settlement()).isEqualTo(new ExportSettlement(
                new BigDecimal("-10"),
                List.of(new ExportSettlement.Expense(expense, false, new BigDecimal("30"))),
                List.of(new ExportSettlement.Payment(payment, "PAID", new BigDecimal("20"), paidAt, null))));
    }

    @Test
    void exportsSharedBudgetsWhileBalancesAreUnavailable() {
        when(budgetService.listForCurrentUser()).thenReturn(List.of(
                new BudgetResponse(BUDGET_ID, "Flat", BudgetType.SHARED, "EUR", null, null, null)));
        when(settlementService.find(BUDGET_ID)).thenReturn(Optional.empty());

        assertThat(service.exportForCurrentUser().budgets().getFirst().settlement()).isNull();
    }

    @Test
    void exportsRecurringExpenses() {
        ExpenseScheduleResponse schedule = new ExpenseScheduleResponse(
                UUID.randomUUID(), BUDGET_ID, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                new BigDecimal("650.00"), "Renda", IncomeScheduleFrequency.MONTHLY,
                MonthlyShortMonthBehavior.LAST_DAY, LocalDate.of(2027, 1, 1), null, LocalDate.of(2027, 1, 1),
                IncomeScheduleStatus.ACTIVE, Instant.parse("2026-12-24T22:00:00Z"),
                Instant.parse("2026-12-24T22:00:00Z"));
        when(budgetService.listForCurrentUser()).thenReturn(List.of(
                new BudgetResponse(BUDGET_ID, "Home", BudgetType.PERSONAL, "EUR", null, null, null)));
        when(expenseScheduleService.list(BUDGET_ID, 100, 0)).thenReturn(List.of(schedule));

        assertThat(service.exportForCurrentUser().budgets().getFirst().expenseSchedules())
                .containsExactly(new ExportExpenseSchedule(
                        schedule.id(), schedule.categoryId(), schedule.labelId(), schedule.amount(),
                        schedule.description(), schedule.frequency(), schedule.monthlyShortMonthBehavior(),
                        schedule.startDate(), schedule.endDate(), schedule.nextOccurrenceOn(), schedule.status(),
                        schedule.createdAt(), schedule.updatedAt()));
    }

    @Test
    void stillExportsWhenTheDatabaseHasNoRecurringExpensesYet() {
        when(budgetService.listForCurrentUser()).thenReturn(List.of(
                new BudgetResponse(BUDGET_ID, "Home", BudgetType.PERSONAL, "EUR", null, null, null)));
        when(expenseScheduleService.list(BUDGET_ID, 100, 0)).thenThrow(new ExpenseSchedulesUnavailableException());

        assertThat(service.exportForCurrentUser().budgets().getFirst().expenseSchedules()).isEmpty();
    }

    @Test
    void exportsOwnDebts() {
        DebtPerson ana = new DebtPerson(UUID.randomUUID(), "Ana");
        Debt debt = new Debt(UUID.randomUUID(), DebtDirection.I_OWE, ana.id(), "Ana", "EUR", BigDecimal.TEN, BigDecimal.TEN,
                LocalDate.of(2026, 12, 1), null, null, List.of());
        when(debtService.list()).thenReturn(new DebtListResponse(true, List.of(ana), List.of(debt)));

        PersonalDataExport export = service.exportForCurrentUser();
        assertThat(export.debtPeople()).containsExactly(ana);
        assertThat(export.debts()).containsExactly(debt);
    }

    @Test
    void exportsWhileDebtsAreUnavailable() {
        assertThat(service.exportForCurrentUser().debts()).isEmpty();
    }
}
