import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SpendWiseApiError, type Debt } from "@/lib/spendwise-api";
import { DebtShortcut } from "./DebtShortcut";
import { DebtsWorkspace } from "./DebtsWorkspace";

const mockApi = {
  getProfile: jest.fn(),
  listDebts: jest.fn(),
  createDebt: jest.fn(),
  updateDebt: jest.fn(),
  deleteDebt: jest.fn(),
  recordDebtPayment: jest.fn(),
  deleteDebtPayment: jest.fn(),
};

jest.mock("react-i18next", () => {
  const t = (key: string) => key;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
jest.mock("@/lib/spendwise-api", () => ({
  ...jest.requireActual("@/lib/spendwise-api"),
  spendwiseApi: new Proxy(
    {},
    { get: (_target, method) => Reflect.get(mockApi, method) },
  ),
}));
jest.mock("@/components/DateInput", () => ({
  DateInput: jest.requireActual("react-native").TextInput,
}));
jest.mock("@/auth/auth-context", () => {
  const value = {
    isLoading: false,
    session: { access_token: "token", user: { id: "me" } },
  };
  return { useAuth: () => value };
});
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), canGoBack: () => false },
  useFocusEffect: (effect: () => void) =>
    jest.requireActual("react").useEffect(effect, [effect]),
}));

const ana: Debt = {
  id: "ana",
  direction: "OWED_TO_ME",
  person_name: "Ana",
  currency_code: "EUR",
  amount: 20,
  remaining: 10,
  incurred_on: "2026-12-01",
  due_on: null,
  note: null,
  payments: [{ id: "first", amount: 10, paid_on: "2026-12-10" }],
};
const listed = (...debts: Debt[]) => ({ available: true, debts });

beforeEach(() => {
  jest.resetAllMocks();
  mockApi.getProfile.mockResolvedValue({ default_currency: "BRL" });
  mockApi.listDebts.mockResolvedValue(listed(ana));
});

it("records a partial payment and moves a paid debt to its own section", async () => {
  mockApi.recordDebtPayment.mockResolvedValue(listed({ ...ana, remaining: 0 }));
  const screen = await render(<DebtsWorkspace />);
  await fireEvent.press(await screen.findByText("debts.recordPayment"));

  await fireEvent.changeText(
    screen.getByLabelText("debts.paymentAmount"),
    "10,01",
  );
  await fireEvent.press(screen.getByText("debts.savePayment"));
  expect(screen.getByText("debts.paymentInvalid")).toBeTruthy();
  expect(mockApi.recordDebtPayment).not.toHaveBeenCalled();

  await fireEvent.changeText(
    screen.getByLabelText("debts.paymentAmount"),
    "10",
  );
  await fireEvent.press(screen.getByText("debts.savePayment"));
  expect(await screen.findByText("debts.paidTitle")).toBeTruthy();
  expect(mockApi.recordDebtPayment).toHaveBeenCalledWith("token", "ana", {
    amount: 10,
    paid_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  });
  expect(screen.getByText("debts.empty")).toBeTruthy();
  expect(screen.queryByText("Ana")).toBeNull();
  await fireEvent.press(screen.getByText("debts.show"));
  expect(screen.getByText("Ana")).toBeTruthy();
});

it("adds a debt in the person's usual currency", async () => {
  mockApi.listDebts.mockResolvedValue(listed());
  mockApi.createDebt.mockResolvedValue(listed(ana));
  const screen = await render(<DebtsWorkspace />);
  await fireEvent.press(await screen.findByText("debts.add"));
  await fireEvent.press(screen.getByText("common.save"));
  expect(screen.getByText("debts.personInvalid")).toBeTruthy();
  expect(mockApi.createDebt).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText("debts.borrowed"));
  await fireEvent.changeText(screen.getByLabelText("debts.person"), "Rui");
  await fireEvent.changeText(screen.getByLabelText("debts.amount"), "5");
  await fireEvent.press(screen.getByText("common.save"));
  expect(await screen.findByText("Ana")).toBeTruthy();
  expect(mockApi.createDebt).toHaveBeenCalledWith(
    "token",
    expect.objectContaining({
      direction: "I_OWE",
      person_name: "Rui",
      amount: 5,
      currency_code: "BRL",
      due_on: null,
    }),
  );
});

it("deletes a debt only after it is confirmed, and keeps it on failure", async () => {
  mockApi.deleteDebt
    .mockRejectedValueOnce(new SpendWiseApiError(503))
    .mockResolvedValueOnce(listed());
  const screen = await render(<DebtsWorkspace />);
  await fireEvent.press(await screen.findByText("debts.delete"));
  expect(mockApi.deleteDebt).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText("debts.delete"));
  expect(await screen.findByText("debts.unavailable")).toBeTruthy();
  expect(screen.getByText("Ana")).toBeTruthy();
  await fireEvent.press(screen.getByText("debts.delete"));
  await waitFor(() => expect(screen.queryByText("Ana")).toBeNull());
});

it("lets the person try again when the debts cannot be loaded", async () => {
  mockApi.listDebts.mockRejectedValueOnce(new SpendWiseApiError(502));
  const screen = await render(<DebtsWorkspace />);
  await fireEvent.press(await screen.findByText("common.retry"));
  expect(await screen.findByText("Ana")).toBeTruthy();
});

it("says so when the database does not support debts yet", async () => {
  mockApi.listDebts.mockResolvedValue({ available: false, debts: [] });
  const screen = await render(<DebtsWorkspace />);
  expect(await screen.findByText("debts.unavailable")).toBeTruthy();
  expect(screen.queryByText("debts.add")).toBeNull();
});

it("shows the Home card only while debts are available", async () => {
  const screen = await render(<DebtShortcut />);
  expect(await screen.findByText("debts.owedToMe: €10.00")).toBeTruthy();
  await screen.unmount();

  mockApi.listDebts.mockResolvedValue({ available: false, debts: [] });
  const missing = await render(<DebtShortcut />);
  await waitFor(() => expect(mockApi.listDebts).toHaveBeenCalledTimes(2));
  expect(missing.queryByText("debts.title")).toBeNull();

  mockApi.listDebts.mockRejectedValue(new SpendWiseApiError(404));
  const failing = await render(<DebtShortcut />);
  await waitFor(() => expect(mockApi.listDebts).toHaveBeenCalledTimes(3));
  expect(failing.queryByText("debts.title")).toBeNull();
});
