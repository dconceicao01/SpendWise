import { act, render, type RenderResult } from "@testing-library/react-native";
import { BudgetWorkspace } from "@/features/budget/BudgetWorkspace";
import {
  createFakeApi,
  seedHousehold,
} from "@/features/budget/test-support/fake-spendwise-api";
import {
  finishAddRequest,
  isAddRequested,
  requestAddFrom,
} from "./add-request";
import type { WidgetContent } from "./widget-content";

let mockFake: ReturnType<typeof createFakeApi>;
let mockSaved: string | null = null;
let screen: RenderResult;

jest.mock("expo", () => ({
  ...jest.requireActual("expo"),
  requireOptionalNativeModule: (name: string) =>
    name === "SpendwiseWidget"
      ? {
          save: (content: string) => {
            mockSaved = content;
          },
          read: () => mockSaved,
        }
      : null,
}));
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
jest.mock("@/features/budget/ReceiptScanner", () => ({
  ReceiptScanner: () => null,
}));
jest.mock("@/features/budget/VoiceExpense", () => ({
  VoiceExpense: () => null,
}));

const saved = () => JSON.parse(mockSaved ?? "{}") as WidgetContent;
const settle = () => act(() => jest.advanceTimersByTimeAsync(600));
async function open() {
  screen = await render(
    <BudgetWorkspace
      accessToken="token"
      onOpenTrips={jest.fn()}
      onSignOut={jest.fn()}
    />,
  );
  // The budget loads first, and then its movements.
  await settle();
  await settle();
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z") });
  mockFake = createFakeApi();
  mockSaved = null;
  finishAddRequest();
});
afterEach(() => jest.useRealTimers());

it("puts the budget that is open on the widget", async () => {
  seedHousehold(mockFake);
  await open();
  const { budget } = saved();
  expect(budget?.name).toBe("Household");
  expect(Object.keys(budget?.days ?? {})[0]).toBe("2026-12-15");
});

it("removes a budget that the person no longer has", async () => {
  mockSaved = JSON.stringify({ budget: { id: "gone" } });
  await open();
  expect(saved().budget).toBeUndefined();
  expect(saved().message?.text).toBe("widget.empty");
});

it("keeps the widget as it was when the budgets cannot be loaded", async () => {
  mockSaved = JSON.stringify({ budget: { id: "gone" } });
  mockFake.failures.set("listBudgets", 0);
  await open();
  expect(saved().budget?.id).toBe("gone");
});

it("opens the form for a new expense, before and after the app is open", async () => {
  seedHousehold(mockFake);
  requestAddFrom("spendwise://widget/add");
  await open();
  expect(screen.getByText("common.save")).toBeTruthy();
  expect(isAddRequested()).toBe(false);

  await screen.unmount();
  await open();
  expect(screen.queryByText("common.save")).toBeNull();
  await act(() => {
    requestAddFrom("spendwise://widget/add");
  });
  await settle();
  expect(screen.getByText("common.save")).toBeTruthy();
});
