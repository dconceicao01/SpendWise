import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from "@testing-library/react-native";
import { Platform } from "react-native";
import { BudgetWorkspace } from "./BudgetWorkspace";
import type { ReceiptOutcome } from "./ReceiptScanner";
import type { ReceiptExpense } from "./receipt-qr";
import {
  budget,
  createFakeApi,
  seedHousehold,
} from "./test-support/fake-spendwise-api";

let mockFake: ReturnType<typeof createFakeApi>;
let mockOnReceipt: (receipt: ReceiptExpense) => Promise<ReceiptOutcome>;
let screen: RenderResult;

jest.mock("react-i18next", () => {
  const t = (key: string) => key;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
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
jest.mock("@/features/trips/TripShortcut", () => ({
  TripShortcut: () => null,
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

const settle = () => act(() => jest.advanceTimersByTimeAsync(600));
async function press(name: string | RegExp, index = 0) {
  await fireEvent.press(screen.getAllByText(name)[index]);
  await settle();
}
const type = (label: string, value: string, index = 0) =>
  fireEvent.changeText(screen.getAllByLabelText(label)[index], value);
async function open() {
  screen = await render(
    <BudgetWorkspace accessToken="token" onSignOut={jest.fn()} />,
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
  await press("dashboard.expenseCardTitle");
  await press("common.save");
  for (const error of ["amountInvalid", "categoryRequired", "labelRequired"])
    expect(screen.getByText(`movement.${error}`)).toBeTruthy();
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
  expect(screen.getByText("-€12.50")).toBeTruthy();
});

it("sets up a recurring expense, then pauses it", async () => {
  seedHousehold(mockFake);
  await open();
  await press("dashboard.expenseCardTitle");
  expect(screen.queryByText("schedule.expense.title")).toBeNull();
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

  await press("schedule.expense.title");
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
  await press("dashboard.expenseCardTitle");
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
  await press("dashboard.expenseCardTitle");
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
  await press("dashboard.expenseCardTitle");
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
  expect(await scan({ ...receipt, amount: "200.00", date: "2026-12-10" })).toBe(
    "duplicate",
  );
});

it("records an income correction without touching the original", async () => {
  seedHousehold(mockFake);
  await open();
  await press("dashboard.incomeCardTitle");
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
  await press("savings.openGoals");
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
  await press("dashboard.invoiceCardTitle");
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
  await press("Other");
  expect(screen.getByText("budget.noPeriods")).toBeTruthy();
  await press("Household");
  await press("Other");
  await act(async () => releaseHousehold());
  await settle();
  expect(screen.getByText("budget.noPeriods")).toBeTruthy();
});

it("links the web dashboard to the list of budgets", async () => {
  jest.replaceProperty(Platform, "OS", "web");
  seedHousehold(mockFake);
  await open();
  await press("budget.openList");
  expect(screen.getByText("budget.edit")).toBeTruthy();
});
