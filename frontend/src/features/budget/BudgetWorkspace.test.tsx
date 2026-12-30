import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from "@testing-library/react-native";
import { BackHandler } from "react-native";
import { BudgetWorkspace } from "./BudgetWorkspace";
import type { ReceiptOutcome } from "./ReceiptScanner";
import type { ReceiptExpense } from "./receipt-qr";
import type { VoiceOutcome } from "./VoiceExpense";
import {
  budget,
  createFakeApi,
  seedHousehold,
} from "./test-support/fake-spendwise-api";

let mockFake: ReturnType<typeof createFakeApi>;
let mockOnReceipt: (receipt: ReceiptExpense) => Promise<ReceiptOutcome>;
let mockOnSpoken: (transcript: string) => VoiceOutcome;
let screen: RenderResult;
const mockOpenTrips = jest.fn();

jest.mock("react-i18next", () => {
  const t = (key: string) => key;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
jest.mock("expo-router", () => ({
  useFocusEffect: jest.requireActual("react").useEffect,
}));
jest.mock("@/lib/spendwise-api", () => ({
  ...jest.requireActual("@/lib/spendwise-api"),
  spendwiseApi: new Proxy(
    {},
    {
      get: (_target, method) => Reflect.get(mockFake.api, method),
    },
  ),
}));
jest.mock("@/components/LanguageSwitcher", () => ({
  LanguageSwitcher: () => null,
}));
jest.mock("@/components/DateInput", () => ({
  DateInput: jest.requireActual("react-native").TextInput,
}));
jest.mock("@/features/profile/AccountSettings", () => ({
  AccountSettings: () => null,
}));
jest.mock("./ReceiptScanner", () => ({
  ReceiptScanner: (props: { onReceipt: typeof mockOnReceipt }) => {
    mockOnReceipt = props.onReceipt;
    return null;
  },
}));
jest.mock("./VoiceExpense", () => ({
  VoiceExpense: (props: { onSpoken: typeof mockOnSpoken }) => {
    mockOnSpoken = props.onSpoken;
    return null;
  },
}));

const settle = () => act(() => jest.advanceTimersByTimeAsync(600));
async function press(name: string | RegExp, index = 0) {
  await fireEvent.press(screen.getAllByText(name).at(index)!);
  await settle();
}
const type = (label: string, value: string, index = 0) =>
  fireEvent.changeText(screen.getAllByLabelText(label)[index], value);
/** Opens one of the screens that are listed under "More". */
async function openMore(name: string) {
  await press("mobileNav.more");
  await press(name);
}
/** Opens the details of a movement in the list. */
async function openMovement(name: string) {
  await press("mobileNav.movements");
  await press(name);
}
/** Chooses another budget from the name at the top. */
async function chooseBudget(name: string) {
  await fireEvent.press(screen.getByLabelText("budget.change"));
  await settle();
  await press(name, -1);
}
async function open() {
  screen = await render(
    <BudgetWorkspace
      accessToken="token"
      onOpenTrips={mockOpenTrips}
      onSignOut={jest.fn()}
    />,
  );
  await settle();
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z") });
  mockFake = createFakeApi();
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("creates a budget with its first period, categories and split", async () => {
  await open();
  await press("budget.createFirst");
  await press("budget.setup");
  expect(screen.getByText("budget.nameRequired")).toBeTruthy();
  expect(mockFake.callsTo("createBudget")).toEqual([]);

  await type("budget.name", "Home");
  await type("budget.startsOn", "2026-12-01");
  await press("budget.addCategory");
  await type("budget.categoryName", "Food");
  await type("budget.categoryName", "Leisure", 1);
  await type("budget.percentage", "60");
  await type("budget.percentage", "30", 1);
  await press("budget.setup");
  expect(screen.getByText("budget.invalidTotal")).toBeTruthy();

  await type("budget.percentage", "40", 1);
  await press("budget.setup");
  expect(screen.getByText("budget.setupComplete")).toBeTruthy();
  const { budgets, periods, categories, allocationSets } = mockFake.state;
  expect(budgets).toMatchObject([
    { name: "Home", currency_code: "EUR", period_frequency: "MONTHLY" },
  ]);
  expect(periods).toMatchObject([
    { starts_on: "2026-12-01", ends_on: "2026-12-31" },
  ]);
  expect(allocationSets).toMatchObject([
    {
      status: "ACTIVE",
      items: [
        { categoryId: categories[0].id, percentage: 60 },
        { categoryId: categories[1].id, percentage: 40 },
      ],
    },
  ]);
});

it("accepts a currency code typed letter by letter in the first budget", async () => {
  await open();
  await press("budget.createFirst");
  for (const value of ["EU", "E", "", "U", "US"])
    await type("budget.currency", value);
  await press("budget.setup");
  expect(screen.getByText("budget.currencyInvalid")).toBeTruthy();
  await type("budget.currency", "USD");
  expect(screen.getByLabelText("budget.currency").props.value).toBe("USD");
  expect(screen.queryByText("budget.currencyInvalid")).toBeNull();
});

it("lets the person retry when the budgets cannot be loaded", async () => {
  seedHousehold(mockFake);
  mockFake.failures.set("listBudgets", 0);
  await open();
  expect(screen.getByText("budget.apiUnavailable")).toBeTruthy();
  mockFake.failures.clear();
  await press("common.retry");
  expect(screen.getByText("Household")).toBeTruthy();
});

it("checks an expense, saves it and refreshes the period", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.add");
  await press("common.save");
  expect(screen.getByText("movement.amountInvalid")).toBeTruthy();
  await press("Leisure");
  await press("common.save");
  expect(screen.getByText("movement.labelRequired")).toBeTruthy();
  expect(mockFake.callsTo("createExpense")).toEqual([]);

  await type("movement.amount", "12,50");
  await press("Food");
  await press("Groceries");
  await press("common.save");
  expect(screen.getByText("movement.expenseSaved")).toBeTruthy();
  expect(mockFake.callsTo("createExpense")).toEqual([
    [
      "home",
      {
        period_id: "dec",
        category_id: "food",
        label_id: "food-label",
        amount: 12.5,
        spent_on: "2026-12-15",
        description: null,
        invoice_status: "NOT_REQUESTED",
        supplier_nipc: null,
      },
    ],
  ]);
  await press("mobileNav.movements");
  expect(screen.getByText("-€12.50")).toBeTruthy();
});

it("sets up a recurring expense, then pauses it", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.add");
  expect(screen.queryByText("schedule.expense.title")).toBeNull();
  await press("movement.moreDetails");
  await press("schedule.recurring");
  expect(screen.queryByText("movement.invoiceStatus")).toBeNull();
  await type("movement.amount", "650");
  await type("schedule.startDate", "2027-01-31");
  await type("movement.description", "Rent");
  await press("Food");
  await press("Groceries");
  await press("schedule.selectEndDate");
  await press("schedule.expense.create");
  expect(screen.getByText("schedule.endDateInvalid")).toBeTruthy();
  await press("schedule.noEndDate");
  await press("schedule.shortMonthBehaviors.SKIP");
  await press("schedule.expense.create");
  expect(screen.getByText("schedule.expense.created")).toBeTruthy();
  expect(mockFake.callsTo("createExpense")).toEqual([]);
  expect(mockFake.callsTo("createExpenseSchedule")).toEqual([
    [
      "home",
      {
        categoryId: "food",
        labelId: "food-label",
        amount: 650,
        frequency: "MONTHLY",
        monthlyShortMonthBehavior: "SKIP",
        startDate: "2027-01-31",
        endDate: null,
        description: "Rent",
      },
    ],
  ]);
  // The next expense is a normal one again.
  expect(screen.getByText("common.save")).toBeTruthy();

  await openMore("more.recurring");
  expect(screen.getByText("schedule.expense.title")).toBeTruthy();
  expect(screen.getByText("schedule.empty")).toBeTruthy();
  expect(screen.getByText("Rent")).toBeTruthy();
  await press("schedule.pause");
  expect(mockFake.state.expenseSchedules[0].status).toBe("PAUSED");
  await press("schedule.resume");
  expect(mockFake.state.expenseSchedules[0].status).toBe("ACTIVE");
});

it("opens the budget when recurring expenses are not available", async () => {
  seedHousehold(mockFake);
  mockFake.failures.set("listExpenseSchedules", 503);
  await open();
  await press("mobileNav.add");
  expect(screen.queryByText("schedule.recurring")).toBeNull();
  await type("movement.amount", "5");
  await press("Food");
  await press("Groceries");
  await press("common.save");
  expect(screen.getByText("movement.expenseSaved")).toBeTruthy();
});

it("keeps what was typed when an expense cannot be saved", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.add");
  await type("movement.amount", "7");
  await press("Food");
  await press("Groceries");
  mockFake.failures.set("createExpense", 500);
  await press("common.save");
  expect(screen.getByText("movement.saveError")).toBeTruthy();
  expect(screen.getByLabelText("movement.amount").props.value).toBe("7");
});

it("fills in the form from a receipt and points out duplicates", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.add");
  const scan = async (receipt: ReceiptExpense) => {
    let outcome: ReceiptOutcome | undefined;
    await act(async () => {
      outcome = await mockOnReceipt(receipt);
    });
    await settle();
    return outcome;
  };
  const receipt = { supplierNipc: "509123456", date: "2026-11-20" };

  expect(await scan({ ...receipt, amount: "9.99", date: "2020-01-01" })).toBe(
    "noPeriod",
  );
  expect(await scan({ ...receipt, amount: "9.99" })).toBe("filled");
  expect(screen.getByLabelText("movement.amount").props.value).toBe("9.99");
  expect(screen.getByLabelText("movement.date").props.value).toBe("2026-11-20");
  expect(mockFake.callsTo("createExpense")).toEqual([]);
  const description = () =>
    screen.getByLabelText("movement.description").props.value;
  expect(description()).toBe("Market");
  await type("movement.description", "Dinner");
  expect(await scan({ ...receipt, amount: "200.00", date: "2026-12-10" })).toBe(
    "duplicate",
  );
});

describe("an expense said out loud", () => {
  const value = (label: string) => screen.getByLabelText(label).props.value;
  async function say(transcript: string) {
    let outcome: VoiceOutcome | undefined;
    await act(async () => {
      outcome = mockOnSpoken(transcript);
    });
    await settle();
    return outcome;
  }
  async function openForm() {
    seedHousehold(mockFake);
    for (const label of mockFake.state.labels) label.is_system = false;
    await open();
    await press("mobileNav.add");
  }

  it("fills in the form, and saves only when the person does", async () => {
    await openForm();
    expect(await say("twelve fifty, cinema, 28 November")).toBe("filled");
    expect(value("movement.amount")).toBe("12.50");
    expect(value("movement.date")).toBe("2026-11-28");
    expect(value("movement.description")).toBe("Cinema");
    expect(mockFake.callsTo("createExpense")).toEqual([]);

    await press("common.save");
    expect(mockFake.state.expenses).toHaveLength(2);
    expect(mockFake.state.expenses).toContainEqual(
      expect.objectContaining({
        period_id: "nov",
        category_id: "fun",
        label_id: "fun-label",
        amount: 12.5,
        spent_on: "2026-11-28",
        description: "Cinema",
      }),
    );

    // The next one is from today unless another day is said.
    expect(await say("bread two euros")).toBe("filled");
    expect(value("movement.date")).toBe("2026-12-15");
  });

  it("marks what is missing and lets the person say it afterwards", async () => {
    await openForm();
    expect(await say("bread yesterday")).toBe("incomplete");
    expect(screen.getByText("voice.missingAmount")).toBeTruthy();
    expect(await say("three euros")).toBe("filled");
    expect(value("movement.amount")).toBe("3.00");
    expect(value("movement.date")).toBe("2026-12-14");
    expect(value("movement.description")).toBe("Bread");
    expect(await say("um")).toBe("notUnderstood");
    expect(value("movement.amount")).toBe("3.00");
  });

  it("does not guess a category that was not clear", async () => {
    await openForm();
    expect(await say("present for Ana ten euros")).toBe("incomplete");
    expect(screen.getByText("voice.missingCategory")).toBeTruthy();
    await press("common.save");
    expect(screen.getByText("movement.categoryRequired")).toBeTruthy();
    expect(mockFake.callsTo("createExpense")).toEqual([]);
  });

  it("points out a day outside the budget's periods", async () => {
    await openForm();
    expect(await say("bread two euros 3 January 2020")).toBe("incomplete");
    expect(screen.getByText("voice.noPeriod")).toBeTruthy();
  });
});

it("corrects an expense without losing its first amount", async () => {
  seedHousehold(mockFake);
  await open();
  await openMovement("Market");
  await press("movement.editExpense");
  expect(screen.getByLabelText("movement.editedAmount").props.value).toBe(
    "200",
  );
  await type("movement.editedAmount", "-1");
  await press("movement.saveExpenseEdit");
  expect(screen.getByText("movement.editAmountInvalid")).toBeTruthy();
  expect(mockFake.callsTo("createAdjustment")).toEqual([]);

  await type("movement.editedAmount", "20,50");
  await press("movement.saveExpenseEdit");
  expect(mockFake.callsTo("createAdjustment")).toEqual([
    [
      "home",
      {
        period_id: "dec",
        category_id: "food",
        amount_delta: 179.5,
        reason: "movement.expenseCorrectionReason",
        occurred_on: "2026-12-10",
        corrected_expense_entry_id: "market",
      },
    ],
  ]);
  expect(mockFake.callsTo("updateExpenseLabel")).toEqual([]);
  expect(screen.getByText("movement.expenseUpdated")).toBeTruthy();
  expect(screen.getByText("movement.expenseCorrectedFrom")).toBeTruthy();
  expect(screen.getByText("-€20.50")).toBeTruthy();

  await press("movement.editExpense");
  await type("movement.editedAmount", "0");
  await press("movement.saveExpenseEdit");
  expect(mockFake.callsTo("createAdjustment").at(-1)).toMatchObject([
    "home",
    { amount_delta: 20.5 },
  ]);
});

it("changes only the type of an expense and keeps the form after a failure", async () => {
  seedHousehold(mockFake);
  mockFake.state.labels.push({
    ...mockFake.state.labels[0],
    id: "snacks",
    name: "Snacks",
  });
  await open();
  await openMovement("Market");
  await press("movement.editExpense");
  await press("Snacks", -1 + screen.getAllByText("Snacks").length);
  mockFake.failures.set("updateExpenseLabel", 500);
  await press("movement.saveExpenseEdit");
  expect(screen.getByText("movement.expenseUpdateError")).toBeTruthy();
  mockFake.failures.clear();
  await press("movement.saveExpenseEdit");
  expect(mockFake.callsTo("updateExpenseLabel").at(-1)).toEqual([
    "home",
    "market",
    "snacks",
  ]);
  expect(mockFake.callsTo("createAdjustment")).toEqual([]);
  expect(screen.getByText(/Food · Snacks/)).toBeTruthy();
});

it("does not offer to edit expenses to someone who can only look", async () => {
  seedHousehold(mockFake);
  mockFake.state.budgets[0].current_user_role = "VIEWER";
  await open();
  await openMovement("Market");
  expect(screen.getByText(/Food · Groceries/)).toBeTruthy();
  expect(screen.getByText(/movement.invoiceRequestedValue/)).toBeTruthy();
  expect(screen.queryByText("movement.editExpense")).toBeNull();
});

it("starts Home with what is left and marks overspent categories", async () => {
  seedHousehold(mockFake);
  mockFake.state.expenses.push({
    ...mockFake.state.expenses[0],
    id: "concert",
    category_id: "fun",
    label_id: "fun-label",
    amount: 600,
  });
  await open();
  await settle();
  expect(screen.getByText("dashboard.leftTitle")).toBeTruthy();
  expect(screen.getByText("€200.00")).toBeTruthy();
  expect(screen.getByText("dashboard.leftPerDay")).toBeTruthy();
  expect(screen.getAllByText("dashboard.overspentBy")).toHaveLength(1);

  await screen.unmount();
  mockFake.state.expenses[0].amount = 900;
  await open();
  await settle();
  expect(screen.getByText("dashboard.overspentTitle")).toBeTruthy();
  expect(screen.getByText("€500.00")).toBeTruthy();
  expect(screen.queryByText("dashboard.leftPerDay")).toBeNull();
});

it("lets the owner change and remove the members of a shared budget", async () => {
  seedHousehold(mockFake);
  mockFake.state.budgets[0].budget_type = "SHARED";
  const member = { joined_at: "2026-12-01T10:00:00Z", removed_at: null };
  mockFake.state.members.push(
    { ...member, member_id: "m1", role: "OWNER", display_name: "Ana" },
    { ...member, member_id: "m2", role: "CONTRIBUTOR", display_name: "Rui" },
  );
  await open();
  await openMore("more.members");
  expect(screen.getByText("Ana")).toBeTruthy();
  expect(screen.getAllByText("members.remove")).toHaveLength(1);

  await press("members.roles.VIEWER");
  expect(mockFake.callsTo("changeBudgetMemberRole")).toEqual([
    ["home", "m2", "VIEWER"],
  ]);
  await press("members.remove");
  expect(mockFake.callsTo("removeBudgetMember")).toEqual([]);
  mockFake.failures.set("removeBudgetMember", 500);
  await press("members.confirmRemove");
  expect(screen.getByText("members.removeError")).toBeTruthy();
  expect(screen.getByText("Rui")).toBeTruthy();
  mockFake.failures.clear();
  await press("members.confirmRemove");
  expect(screen.queryByText("Rui")).toBeNull();
  expect(screen.getByText("Ana")).toBeTruthy();
});

it("shows the members to someone who is not the owner, without controls", async () => {
  seedHousehold(mockFake);
  Object.assign(mockFake.state.budgets[0], {
    budget_type: "SHARED",
    current_user_role: "CONTRIBUTOR",
  });
  mockFake.state.members.push({
    member_id: "m2",
    role: "CONTRIBUTOR",
    display_name: null,
    joined_at: "2026-12-01T10:00:00Z",
    removed_at: null,
  });
  await open();
  await openMore("more.members");
  expect(screen.getByText("members.unnamed")).toBeTruthy();
  expect(screen.queryByText("members.remove")).toBeNull();
});

it("records an income correction without touching the original", async () => {
  seedHousehold(mockFake);
  await open();
  await openMovement("Salary");
  await press("movement.correctIncome");
  await press("movement.removeFromIncome");
  await type("movement.correctionAmount", "50");
  await type("movement.correctionDescription", "Tax");
  await press("movement.saveIncomeCorrection");
  expect(mockFake.callsTo("createIncomeCorrection")).toEqual([
    [
      "home",
      "salary",
      {
        period_id: "dec",
        amount_delta: -50,
        occurred_on: "2026-12-15",
        reason: "Tax",
      },
    ],
  ]);
  expect(mockFake.state.incomes[0].amount).toBe(1000);
});

it("never reserves more for a goal than the period has left", async () => {
  seedHousehold(mockFake);
  await open();
  await openMore("savings.title");
  await press("savings.reserveAction");
  await type("savings.reservationAmount", "801");
  await press("savings.reserveAction");
  expect(screen.getByText("savings.amountExceedsAvailable")).toBeTruthy();
  expect(mockFake.callsTo("reserveForSavingsGoal")).toEqual([]);

  await type("savings.reservationAmount", "800");
  await press("savings.reserveAction");
  expect(screen.getAllByText("savings.reservationCreated")).toBeTruthy();
  expect(mockFake.state.reservations).toMatchObject([
    { goal_id: "holiday", period_id: "dec", amount: 800 },
  ]);
});

it("finds requested invoices by month", async () => {
  seedHousehold(mockFake);
  await open();
  await openMore("movement.invoiceListTitle");
  expect(screen.getByText(/509123456/)).toBeTruthy();
  await type("movement.invoiceMonth", "13");
  await press("movement.loadInvoices");
  expect(screen.getByText("movement.invoiceMonthInvalid")).toBeTruthy();
  await type("movement.invoiceMonth", "11");
  await press("movement.loadInvoices");
  expect(screen.getByText("movement.invoiceListEmpty")).toBeTruthy();
  expect(mockFake.callsTo("listRequestedInvoices").at(-1)).toEqual([
    "home",
    2026,
    11,
    0,
  ]);
});

it("ignores a slow answer from the budget that was left", async () => {
  seedHousehold(mockFake);
  mockFake.state.budgets.push(budget("other", { name: "Other" }));
  await open();
  const { api } = mockFake;
  let releaseHousehold = () => {};
  const listPeriods = api.listPeriods;
  mockFake.api = new Proxy(api, {
    get: (target, method) =>
      method === "listPeriods"
        ? async (token: string, budgetId: string) => {
            if (budgetId === "home")
              await new Promise<void>((resolve) => {
                releaseHousehold = resolve;
              });
            return listPeriods(token, budgetId);
          }
        : Reflect.get(target, method),
  });
  await chooseBudget("Other");
  expect(screen.getByText("budget.noPeriods")).toBeTruthy();
  await chooseBudget("Household");
  await chooseBudget("Other");
  await act(async () => releaseHousehold());
  await settle();
  expect(screen.getByText("budget.noPeriods")).toBeTruthy();
});

it("adds an expense from the bottom menu, for today", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.movements");
  await fireEvent.press(screen.getByLabelText("common.previous"));
  await settle();
  await press("mobileNav.add");
  expect(screen.getByText("movement.today")).toBeTruthy();
  await press("movement.moreDetails");
  expect(screen.getByLabelText("movement.date").props.value).toBe("2026-12-15");
  await type("movement.amount", "12,50");
  await press("Food");
  await press("Groceries");
  await press("common.save");
  expect(screen.getByText("movement.expenseSaved")).toBeTruthy();
  expect(mockFake.callsTo("createExpense")).toMatchObject([
    ["home", { period_id: "dec", amount: 12.5, spent_on: "2026-12-15" }],
  ]);
  await press("mobileNav.movements");
  expect(screen.queryByText("movement.expenseSaved")).toBeNull();
});

it("starts an expense from the latest category and type", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.add");
  await type("movement.amount", "3");
  await press("common.save");
  expect(mockFake.callsTo("createExpense")).toMatchObject([
    ["home", { category_id: "food", label_id: "food-label", amount: 3 }],
  ]);
});

it("keeps the description and invoice under more details", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.add");
  expect(screen.queryByLabelText("movement.description")).toBeNull();
  await press("movement.moreDetails");
  await type("movement.description", "Lunch");
  await press("movement.invoiceRequested");
  await press("movement.closeDetails");
  await type("movement.amount", "3");
  await press("common.save");
  // A problem with a hidden field has to be visible.
  expect(screen.getByText("movement.supplierNipcRequired")).toBeTruthy();
  expect(mockFake.callsTo("createExpense")).toEqual([]);
});

it("creates a budget from a ready-made set of categories", async () => {
  await open();
  await press("budget.createFirst");
  await press("budget.templates.couple");
  await type("budget.name", "Home");
  await type("budget.categoryName", "Rent", 0);
  mockFake.failures.set("createExpenseLabel", 500);
  await press("budget.setup");
  expect(screen.getByText("budget.setupComplete")).toBeTruthy();
  expect(mockFake.state.categories.map((item) => item.name)).toEqual([
    "Rent",
    ...["food", "transport", "health", "leisure", "other"].map(
      (key) => `budget.templates.categories.${key}.name`,
    ),
  ]);
  expect(
    mockFake.state.allocationSets[0].items.map((i) => i.percentage),
  ).toEqual([35, 25, 12, 5, 13, 10]);
  // The renamed category loses its suggested types.
  expect(mockFake.callsTo("createExpenseLabel")).toHaveLength(10);
});

it("saves a quick expense in the period of its date", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.add");
  await press("movement.moreDetails");
  await type("movement.date", "2026-11-20");
  await settle();
  // A day that is not today stays visible when the details are closed.
  await press("movement.closeDetails");
  expect(screen.queryByLabelText("movement.date")).toBeNull();
  expect(screen.queryByText("movement.today")).toBeNull();
  await type("movement.amount", "5");
  await press("Food");
  await press("Groceries");
  await press("common.save");
  expect(mockFake.callsTo("createExpense")).toMatchObject([
    ["home", { period_id: "nov", spent_on: "2026-11-20" }],
  ]);
});

it("does not offer to add expenses to people who can only view", async () => {
  seedHousehold(mockFake);
  mockFake.state.budgets[0].current_user_role = "VIEWER";
  await open();
  expect(screen.queryByText("mobileNav.add")).toBeNull();
});

it("goes back through the visited screens and then leaves the app", async () => {
  type BackListener = Parameters<typeof BackHandler.addEventListener>[1];
  const handlers = new Set<BackListener>();
  jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation((_event, handler) => {
      handlers.add(handler);
      return { remove: () => handlers.delete(handler) };
    });
  const goBack = async () => {
    let handled: ReturnType<BackListener>;
    await act(async () => {
      handled = [...handlers].at(-1)?.({} as Parameters<BackListener>[0]);
    });
    await settle();
    return handled;
  };
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.statistics");
  await press("mobileNav.add");
  await fireEvent.press(screen.getByLabelText("mobileNav.profile"));
  await settle();
  expect(await goBack()).toBe(true);
  expect(screen.getByLabelText("movement.amount")).toBeTruthy();
  expect(await goBack()).toBe(true);
  expect(screen.getByText("statistics.byCategory")).toBeTruthy();
  expect(await goBack()).toBe(true);
  expect(screen.getByText("dashboard.leftTitle")).toBeTruthy();
  expect(await goBack()).toBe(false);
});

it("shows the statistics of a period and changes it from the chart", async () => {
  seedHousehold(mockFake);
  mockFake.state.expenses.push({
    ...mockFake.state.expenses[0],
    id: "cinema",
    period_id: "nov",
    category_id: "fun",
    label_id: "fun-label",
    label: { name: "Cinema", is_system: true },
    amount: 50,
    spent_on: "2026-11-05",
    description: "Film night",
  });
  await open();
  await press("mobileNav.statistics");
  expect(screen.getAllByText("€200.00")).toHaveLength(2);
  expect(screen.getByText("statistics.more")).toBeTruthy();
  expect(screen.queryByText("Groceries")).toBeNull();
  await fireEvent.press(screen.getByLabelText("Food: €200.00 · 100%"));
  expect(screen.getByText("Groceries")).toBeTruthy();

  await fireEvent.press(screen.getByLabelText("November: €50.00"));
  await settle();
  expect(screen.getByText("November 2026")).toBeTruthy();
  expect(screen.getByText("Film night")).toBeTruthy();
  expect(screen.queryByText("Market")).toBeNull();
  expect(mockFake.callsTo("getStatisticsOverview")).toEqual([
    ["home", "dec", "2026-12-15"],
  ]);
});

it("offers to try again when the statistics do not load", async () => {
  seedHousehold(mockFake);
  mockFake.failures.set("getStatisticsOverview", 500);
  await open();
  await press("mobileNav.statistics");
  expect(screen.getByText("statistics.loadError")).toBeTruthy();
  mockFake.failures.clear();
  await press("common.retry");
  expect(screen.getByText("statistics.byCategory")).toBeTruthy();
});

it("manages the budgets from the name at the top", async () => {
  seedHousehold(mockFake);
  await open();
  await fireEvent.press(screen.getByLabelText("budget.change"));
  await press("budget.openList");
  expect(screen.getByText("budget.edit")).toBeTruthy();
  expect(screen.queryByText("budget.openList")).toBeNull();
});

it("lists every movement and filters by kind", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.movements");
  expect(screen.queryByLabelText("movement.amount")).toBeNull();
  expect(screen.getByText("+€1,000.00")).toBeTruthy();
  expect(screen.getByText("-€200.00")).toBeTruthy();
  await press("movement.income");
  expect(screen.queryByText("-€200.00")).toBeNull();
  await press("movement.expense");
  expect(screen.queryByText("+€1,000.00")).toBeNull();
});

it("records an income from the add button", async () => {
  seedHousehold(mockFake);
  await open();
  await press("mobileNav.add");
  await press("movement.singleIncome");
  await type("movement.amount", "50");
  await press("common.save");
  expect(mockFake.callsTo("createIncome")).toMatchObject([
    ["home", { period_id: "dec", amount: 50 }],
  ]);
  // The next time starts from an expense again.
  await press("mobileNav.home");
  await press("mobileNav.add");
  expect(screen.getByText("movement.category")).toBeTruthy();
});

it("corrects the balance of a category, with its history", async () => {
  seedHousehold(mockFake);
  await open();
  await openMore("more.adjustments");
  await press("Food");
  await type("movement.amount", "15");
  await type("movement.reason", "Refund");
  await press("common.save");
  expect(mockFake.callsTo("createAdjustment")).toMatchObject([
    ["home", { category_id: "food", amount_delta: 15, reason: "Refund" }],
  ]);
  expect(screen.getByText("Food · Refund")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("more.backTo"));
  await settle();
  expect(screen.getByText("more.planning")).toBeTruthy();
});

it("keeps debts within reach without a budget or with a failed load", async () => {
  mockFake.state.debts = {
    available: true,
    people: [{ id: "ana", name: "Ana" }],
    debts: [],
  };
  await open();
  await openMore("more.debts");
  await press("Ana");
  expect(screen.getByText("debts.noDebts")).toBeTruthy();
  await screen.unmount();

  mockFake.failures.set("listBudgets", 500);
  await open();
  await openMore("more.debts");
  expect(screen.getByText("Ana")).toBeTruthy();
  expect(screen.getByText("mobileNav.more")).toBeTruthy();
});

it("offers the trips mode on the main screens but not while an expense is written", async () => {
  seedHousehold(mockFake);
  await open();
  await press("modes.trips");
  expect(mockOpenTrips).toHaveBeenCalledWith(mockFake.state.budgets[0].id);
  await press("mobileNav.add");
  expect(screen.getByText("modes.goesToBudget")).toBeTruthy();
  expect(screen.queryByText("modes.trips")).toBeNull();
});
