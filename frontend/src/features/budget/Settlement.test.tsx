import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from "@testing-library/react-native";
import { BudgetWorkspace } from "./BudgetWorkspace";
import {
  budget,
  createFakeApi,
  seedHousehold,
  shareHousehold,
} from "./test-support/fake-spendwise-api";

const mockCopy = jest.fn();
const mockOpenMbWay = jest.fn();
let mockFake: ReturnType<typeof createFakeApi>;
let screen: RenderResult;

jest.mock("react-i18next", () => {
  const t = (key: string) => key;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
jest.mock("expo-clipboard", () => ({
  setStringAsync: (text: string) => mockCopy(text),
}));
jest.mock("@/features/mbway/mbway-app", () => ({
  canOpenMbWay: () => true,
  openMbWay: () => mockOpenMbWay(),
}));
jest.mock("expo-router", () => ({
  useFocusEffect: jest.requireActual("react").useEffect,
}));
jest.mock("@/lib/spendwise-api", () => ({
  ...jest.requireActual("@/lib/spendwise-api"),
  spendwiseApi: new Proxy(
    {},
    { get: (_target, method) => Reflect.get(mockFake.api, method) },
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
jest.mock("./ReceiptScanner", () => ({ ReceiptScanner: () => null }));
jest.mock("./VoiceExpense", () => ({ VoiceExpense: () => null }));

const settle = () => act(() => jest.advanceTimersByTimeAsync(600));
async function press(name: string | RegExp, index = 0) {
  await fireEvent.press(screen.getAllByText(name).at(index)!);
  await settle();
}
const type = (label: string, value: string, index = 0) =>
  fireEvent.changeText(screen.getAllByLabelText(label)[index], value);
async function open() {
  screen = await render(
    <BudgetWorkspace
      accessToken="token"
      onOpenTrips={jest.fn()}
      onSignOut={jest.fn()}
    />,
  );
  await settle();
}
async function openMarket() {
  await press("mobileNav.movements");
  await press("Market");
}
async function fillInExpense(amount: string) {
  await press("mobileNav.add");
  await type("movement.amount", amount);
  await press("Food");
  await press("Groceries");
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z") });
  mockFake = createFakeApi();
  seedHousehold(mockFake);
});
afterEach(() => jest.useRealTimers());

it("splits a new expense equally between the people who take part", async () => {
  shareHousehold(mockFake);
  await open();
  await fillInExpense("25,01");
  await press("common.save");
  expect(mockFake.callsTo("createExpense")).toEqual([]);
  expect(mockFake.callsTo("createSharedExpense")).toMatchObject([
    [
      "home",
      { amount: 25.01, period_id: "dec" },
      {
        paid_by_member_id: "me",
        shares: [
          { member_id: "me", amount: 12.51 },
          { member_id: "rui", amount: 12.5 },
        ],
      },
    ],
  ]);
  await press("mobileNav.movements");
  await press("-€25.01");
  expect(screen.getByText(/settlement.paidByYou/)).toBeTruthy();
});

it("asks for different amounts to add up to the expense", async () => {
  shareHousehold(mockFake);
  await open();
  await fillInExpense("30");
  // Closed, the choices in use are still written.
  expect(screen.queryByText("settlement.custom")).toBeNull();
  expect(screen.getByText(/settlement.paidByYou/)).toBeTruthy();
  await press("movement.moreDetails");
  await press("Rui");
  await press("settlement.custom");
  await type("settlement.shareOf", "10");
  await type("settlement.shareOf", "15", 1);
  await press("movement.closeDetails");
  await press("common.save");
  expect(screen.getByText("settlement.customInvalid")).toBeTruthy();
  expect(mockFake.callsTo("createSharedExpense")).toEqual([]);

  await type("settlement.shareOf", "20", 1);
  await press("common.save");
  expect(mockFake.callsTo("createSharedExpense")[0][2]).toEqual({
    paid_by_member_id: "rui",
    shares: [
      { member_id: "me", amount: 10 },
      { member_id: "rui", amount: 20 },
    ],
  });
});

it("keeps using the shared pot until somebody pays from their pocket", async () => {
  shareHousehold(mockFake);
  mockFake.state.settlement!.in_use = false;
  await open();
  await fillInExpense("30");
  await press("common.save");
  expect(mockFake.callsTo("createExpense")).toHaveLength(1);
  expect(mockFake.callsTo("createSharedExpense")).toEqual([]);
});

it.each(["an older API", "a database without the migration"])(
  "hides everything and still records expenses with %s",
  async (server) => {
    shareHousehold(mockFake);
    mockFake.state.settlement =
      server === "an older API"
        ? null
        : {
            available: false,
            my_member_id: null,
            in_use: false,
            members: [],
            suggestions: [],
            settlements: [],
          };
    await open();
    await press("mobileNav.more");
    expect(screen.queryByText("settlement.title")).toBeNull();
    await fillInExpense("30");
    expect(screen.queryByText(/^settlement\./)).toBeNull();
    await press("common.save");
    expect(mockFake.callsTo("createExpense")).toHaveLength(1);
  },
);

it("never asks for balances in a personal budget", async () => {
  await open();
  await fillInExpense("30");
  expect(mockFake.callsTo("getSettlement")).toEqual([]);
  expect(screen.queryByText("settlement.paidBy")).toBeNull();
});

it("opens the form for another payment only when asked", async () => {
  shareHousehold(mockFake);
  await open();
  await press("mobileNav.more");
  await press("settlement.title");
  expect(screen.queryByLabelText("settlement.amount")).toBeNull();
  await press("settlement.recordOther");
  expect(screen.getByLabelText("settlement.amount")).toBeTruthy();
});

it("records a payment, never above the debt", async () => {
  shareHousehold(mockFake);
  await open();
  await press("mobileNav.more");
  await press("settlement.title");
  await press("settlement.useSuggestion");
  await type("settlement.amount", "40.01");
  await press("settlement.save");
  expect(screen.getByText("settlement.tooMuch")).toBeTruthy();
  expect(mockFake.callsTo("recordSettlement")).toEqual([]);

  await type("settlement.amount", "40");
  await press("settlement.save");
  expect(mockFake.callsTo("recordSettlement")).toEqual([
    ["home", { from_member_id: "rui", to_member_id: "me", amount: 40 }],
  ]);
  expect(screen.getByText("settlement.saved")).toBeTruthy();
  expect(screen.getByText("settlement.allSettled")).toBeTruthy();
  expect(screen.getByText("settlement.undo")).toBeTruthy();
});

/** Ana owes Rui, instead of the other way around. */
async function openWithDebt(currency = "EUR") {
  shareHousehold(mockFake);
  const { budgets, settlement } = mockFake.state;
  budgets[0] = { ...budgets[0], currency_code: currency };
  for (const member of settlement!.members) member.balance *= -1;
  settlement!.suggestions = [
    { from_member_id: "me", to_member_id: "rui", amount: 40 },
  ];
  await open();
  await press("mobileNav.more");
  await press("settlement.title");
}

it("copies what is owed, opens MB WAY and only records after a yes", async () => {
  mockCopy.mockResolvedValue(true);
  await openWithDebt();
  await press("mbway.open");
  expect(mockCopy).toHaveBeenLastCalledWith("40.00");
  expect(mockOpenMbWay).toHaveBeenCalledTimes(1);
  expect(screen.getByText("mbway.copied")).toBeTruthy();

  await press("mbway.notYet");
  expect(mockFake.callsTo("recordSettlement")).toEqual([]);

  await press("mbway.open");
  await press("mbway.yes");
  expect(mockFake.callsTo("recordSettlement")).toEqual([
    ["home", { from_member_id: "me", to_member_id: "rui", amount: 40 }],
  ]);
  expect(screen.getByText("settlement.saved")).toBeTruthy();
});

it("shows the amount when it could not be copied", async () => {
  mockCopy.mockRejectedValue(new Error("denied"));
  await openWithDebt();
  await press("mbway.open");
  expect(screen.getByText("mbway.copyError")).toBeTruthy();
  expect(screen.getByText("mbway.yes")).toBeTruthy();
});

it("keeps the payment in the form when it could not be recorded", async () => {
  mockCopy.mockResolvedValue(true);
  await openWithDebt();
  mockFake.failures.set("recordSettlement", 503);
  await press("mbway.open");
  await press("mbway.yes");
  expect(screen.getByText("settlement.saveError")).toBeTruthy();
  expect(screen.getByLabelText("settlement.amount").props.value).toBe("40");
});

it("asks for the money in MB WAY when somebody else has to pay", async () => {
  mockCopy.mockResolvedValue(true);
  shareHousehold(mockFake);
  await open();
  await press("mobileNav.more");
  await press("settlement.title");
  expect(screen.queryByText("mbway.open")).toBeNull();
  await press("mbway.request");
  expect(mockCopy).toHaveBeenLastCalledWith("40.00");
  expect(screen.getByText("mbway.received")).toBeTruthy();
  await press("mbway.yes");
  expect(mockFake.callsTo("recordSettlement")).toEqual([
    ["home", { from_member_id: "rui", to_member_id: "me", amount: 40 }],
  ]);
});

it("offers MB WAY only in euros, and not for payments between others", async () => {
  await openWithDebt("GBP");
  expect(screen.getByText("settlement.useSuggestion")).toBeTruthy();
  expect(screen.queryByText(/^mbway/)).toBeNull();
  await screen.unmount();

  mockFake = createFakeApi();
  seedHousehold(mockFake);
  shareHousehold(mockFake);
  mockFake.state.settlement!.suggestions = [
    { from_member_id: "rui", to_member_id: "eva", amount: 40 },
  ];
  await open();
  await press("mobileNav.more");
  await press("settlement.title");
  expect(screen.getByText("settlement.useSuggestion")).toBeTruthy();
  expect(screen.queryByText(/^mbway/)).toBeNull();
});

it("changes who paid a recorded expense", async () => {
  shareHousehold(mockFake);
  await open();
  await openMarket();
  expect(screen.getByText("settlement.paidFromPot")).toBeTruthy();
  await press("settlement.change");
  await fireEvent.press(
    screen
      .getAllByLabelText("settlement.paidBy")
      .at(-1)!
      .queryAll((node) => node.props.accessibilityRole === "button")[2],
  );
  await settle();
  await press("settlement.savePayer");
  expect(mockFake.callsTo("setExpensePayment")).toEqual([
    [
      "home",
      "market",
      {
        paid_by_member_id: "rui",
        shares: [
          { member_id: "rui", amount: 100 },
          { member_id: "me", amount: 100 },
        ],
      },
    ],
  ]);
});

it("refreshes the balances when the amount of an expense is edited", async () => {
  shareHousehold(mockFake);
  await open();
  await openMarket();
  const before = mockFake.callsTo("getSettlement").length;
  await press("movement.editExpense");
  await type("movement.editedAmount", "50");
  await press("movement.saveExpenseEdit");
  expect(mockFake.callsTo("getSettlement")).toHaveLength(before + 1);

  // An expense that was cancelled has nothing left to split.
  await press("movement.editExpense");
  await type("movement.editedAmount", "0");
  await press("movement.saveExpenseEdit");
  expect(screen.queryByText("settlement.change")).toBeNull();
});

it("splits an expense recorded with the add button", async () => {
  shareHousehold(mockFake);
  await open();
  await fireEvent.press(screen.getByLabelText("mobileNav.addMovement"));
  await settle();
  await type("movement.amount", "30");
  await press("Food");
  await press("Groceries");
  await press("common.save");
  expect(mockFake.callsTo("createSharedExpense")).toHaveLength(1);
});

it("starts repeated expenses in the shared pot", async () => {
  shareHousehold(mockFake);
  await open();
  await fillInExpense("650");
  await press("movement.moreDetails");
  await press("schedule.recurring");
  expect(screen.queryByLabelText("settlement.paidBy")).toBeNull();
  expect(screen.getByText("settlement.recurringFromPot")).toBeTruthy();
  await press("schedule.expense.create");
  expect(mockFake.callsTo("createExpenseSchedule")).toHaveLength(1);
  expect(mockFake.callsTo("createSharedExpense")).toEqual([]);
});

it("offers to retry when the members cannot be loaded", async () => {
  shareHousehold(mockFake);
  mockFake.failures.set("getSettlement", 502);
  await open();
  await press("mobileNav.add");
  expect(screen.getByText("settlement.payerLoadError")).toBeTruthy();
  mockFake.failures.clear();
  await press("common.retry");
  expect(screen.getByText("settlement.paidBy")).toBeTruthy();
});

it("leaves the balances when a personal budget is chosen", async () => {
  shareHousehold(mockFake);
  mockFake.state.budgets.push(budget("own", { name: "Own" }));
  await open();
  await press("mobileNav.more");
  await press("settlement.title");
  expect(screen.getByText("settlement.balances")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("budget.change"));
  await settle();
  await press("Own");
  expect(screen.queryByText("settlement.balances")).toBeNull();
  expect(screen.queryByText("settlement.title")).toBeNull();
});

it("adds up debts and the shared balance on Home", async () => {
  shareHousehold(mockFake);
  mockFake.state.debts = {
    available: true,
    people: [{ id: "ana", name: "Ana" }],
    debts: [
      {
        id: "dinner",
        person_id: "ana",
        direction: "OWED_TO_ME",
        person_name: "Ana",
        currency_code: "EUR",
        amount: 10,
        remaining: 10,
        incurred_on: "2026-12-01",
        due_on: null,
        note: null,
        payments: [],
      },
    ],
  };
  await open();
  expect(screen.getByText("€50.00")).toBeTruthy();
  expect(screen.queryByText("settlement.youOwe")).toBeNull();
  await press("settlement.youAreOwed");
  expect(screen.getByText("settlement.title")).toBeTruthy();
  expect(screen.getByText("more.debts")).toBeTruthy();
});
