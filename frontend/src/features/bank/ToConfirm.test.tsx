import { act, fireEvent, render } from "@testing-library/react-native";
import { SpendWiseApiError } from "@/lib/spendwise-api";
import { bankApi } from "./bank-api";
import { loadBank, resetBank } from "./bank-store";
import type { BankOverview, BankTransaction } from "./bank-types";
import { ToConfirm } from "./ToConfirm";

jest.mock("react-i18next", () => {
  const t = (key: string, values?: { count?: number }) =>
    values?.count === undefined ? key : `${key}:${values.count}`;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
jest.mock("./bank-api", () => ({
  bankApi: { overview: jest.fn(), confirm: jest.fn(), answer: jest.fn() },
}));
const api = jest.mocked(bankApi);

const transaction = (id: string, ready: boolean): BankTransaction => ({
  id,
  direction: "OUT",
  amount: 10,
  currency_code: "EUR",
  occurred_on: "2026-12-30",
  counterparty: `Shop ${id}`,
  account_name: "Account",
  suggestion: ready
    ? { kind: "EXPENSE", ready, budget_name: "Mine", category_name: "Food" }
    : { kind: "OWN_TRANSFER", ready },
});
const overview = (...transactions: BankTransaction[]): BankOverview => ({
  available: true,
  has_access: true,
  connections: [],
  notices: { frequency: "EACH", hide_amounts: false },
  transactions,
});
const show = async (...transactions: BankTransaction[]) => {
  api.overview.mockResolvedValue(overview(...transactions));
  await loadBank("token");
  return render(
    <ToConfirm
      accessToken="token"
      onOpenDetails={jest.fn()}
      registerCloseForm={jest.fn()}
    />,
  );
};

beforeEach(() => jest.resetAllMocks());
afterEach(() => act(async () => resetBank()));

it("confirms together only the sure ones", async () => {
  const [a, b, unsure] = [
    transaction("a", true),
    transaction("b", true),
    transaction("c", false),
  ];
  const screen = await show(a, b, unsure);
  api.confirm.mockResolvedValue(overview(unsure));
  await fireEvent.press(screen.getByText("bank.confirmAll:2"));
  expect(api.confirm).toHaveBeenCalledWith("token", ["a", "b"]);
  expect(await screen.findByText("bank.confirmed:2")).toBeTruthy();
  expect(screen.queryByText("Shop a")).toBeNull();
  expect(screen.getByText("Shop c")).toBeTruthy();
});

it("says when some could not be confirmed", async () => {
  const [a, b] = [transaction("a", true), transaction("b", true)];
  const screen = await show(a, b);
  api.confirm.mockResolvedValue(overview(b));
  await fireEvent.press(screen.getByText("bank.confirmAll:2"));
  expect(await screen.findByText("bank.notConfirmed")).toBeTruthy();
  expect(screen.getByText("bank.confirmed:1")).toBeTruthy();
});

it("answers with one tap, and updates the list when it is gone", async () => {
  const screen = await show(transaction("c", false));
  api.answer.mockRejectedValue(new SpendWiseApiError(404));
  api.overview.mockResolvedValue(overview());
  await fireEvent.press(screen.getByText("bank.answer.ignore"));
  expect(api.answer).toHaveBeenCalledWith("token", "c", { action: "IGNORE" });
  expect(await screen.findByText("bank.gone")).toBeTruthy();
  expect(await screen.findByText("bank.nothing")).toBeTruthy();
});
