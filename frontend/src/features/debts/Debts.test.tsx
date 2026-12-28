import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { SpendWiseApiError, type Debt } from "@/lib/spendwise-api";
import { DebtShortcut } from "./DebtShortcut";
import { DebtsWorkspace } from "./DebtsWorkspace";
import { PersonWorkspace } from "./PersonWorkspace";

const mockApi = {
  getProfile: jest.fn(),
  listDebts: jest.fn(),
  createDebt: jest.fn(),
  updateDebt: jest.fn(),
  deleteDebt: jest.fn(),
  recordDebtPayment: jest.fn(),
  deleteDebtPayment: jest.fn(),
  createDebtPerson: jest.fn(),
  renameDebtPerson: jest.fn(),
  deleteDebtPerson: jest.fn(),
  recordDebtPersonPayment: jest.fn(),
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
  useLocalSearchParams: () => ({ personId: "ana" }),
  useFocusEffect: (effect: () => void) =>
    jest.requireActual("react").useEffect(effect, [effect]),
}));

const people = [{ id: "ana", name: "Ana" }];
const dinner: Debt = {
  id: "dinner",
  person_id: "ana",
  direction: "OWED_TO_ME",
  person_name: "Ana",
  currency_code: "EUR",
  amount: 20,
  remaining: 10,
  incurred_on: "2026-12-01",
  due_on: null,
  note: "Dinner",
  payments: [
    { id: "first", amount: 10, paid_on: "2026-12-10", joint_id: null },
  ],
};
const listed = (...debts: Debt[]) => ({ available: true, people, debts });

beforeEach(() => {
  jest.resetAllMocks();
  mockApi.getProfile.mockResolvedValue({ default_currency: "BRL" });
  mockApi.listDebts.mockResolvedValue(listed(dinner));
});

it("records a partial payment and moves a paid debt to its own section", async () => {
  mockApi.recordDebtPayment.mockResolvedValue(
    listed({ ...dinner, remaining: 0 }),
  );
  const screen = await render(<PersonWorkspace />);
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
  expect(mockApi.recordDebtPayment).toHaveBeenCalledWith("token", "dinner", {
    amount: 10,
    paid_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  });
  expect(screen.getByText("debts.settled")).toBeTruthy();
  expect(screen.queryByText("Dinner")).toBeNull();
  await fireEvent.press(screen.getByText("debts.show"));
  expect(screen.getByText("Dinner")).toBeTruthy();
});

it("pays everything between both at once, up to the balance", async () => {
  mockApi.listDebts.mockResolvedValue(
    listed(dinner, {
      ...dinner,
      id: "taxi",
      direction: "I_OWE",
      amount: 4,
      remaining: 4,
      payments: [],
    }),
  );
  mockApi.recordDebtPersonPayment.mockResolvedValue(listed());
  const screen = await render(<PersonWorkspace />);
  await fireEvent.press(await screen.findByText("debts.settleUp"));
  expect(screen.getByLabelText("debts.paymentAmount").props.value).toBe("6");
  await fireEvent.press(screen.getByText("debts.savePayment"));
  await waitFor(() =>
    expect(mockApi.recordDebtPersonPayment).toHaveBeenCalledWith(
      "token",
      "ana",
      expect.objectContaining({
        direction: "OWED_TO_ME",
        currency_code: "EUR",
        amount: 6,
      }),
    ),
  );
});

it("removes a payment for several debts as a whole, and protects its debts", async () => {
  const joint = { amount: 5, paid_on: "2026-12-20", joint_id: "joint" };
  const debts = listed(
    { ...dinner, remaining: 5, payments: [{ id: "p1", ...joint }] },
    { ...dinner, id: "taxi", remaining: 5, payments: [{ id: "p2", ...joint }] },
  );
  mockApi.listDebts.mockResolvedValue(debts);
  mockApi.deleteDebtPayment.mockResolvedValue(debts);
  const screen = await render(<PersonWorkspace />);
  expect(await screen.findAllByText("debts.jointPaymentOn")).toHaveLength(2);
  await fireEvent.press(screen.getByText("debts.remove"));
  expect(mockApi.deleteDebtPayment).toHaveBeenCalledWith(
    "token",
    "dinner",
    "p1",
  );

  await fireEvent.press((await screen.findAllByText("debts.delete"))[0]);
  expect(screen.getByText("debts.jointDelete")).toBeTruthy();
  await fireEvent.press((await screen.findAllByText("debts.edit"))[0]);
  expect(screen.getByText("debts.jointEdit")).toBeTruthy();
  expect(screen.queryByLabelText("debts.currency")).toBeNull();
});

it("adds a debt for someone in the list or for a new person", async () => {
  mockApi.createDebt.mockResolvedValue(listed(dinner));
  const screen = await render(<DebtsWorkspace />);
  await fireEvent.press(await screen.findByText("debts.add"));
  await fireEvent.press(screen.getByText("common.save"));
  expect(screen.getByText("debts.personInvalid")).toBeTruthy();
  expect(mockApi.createDebt).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText("debts.borrowed"));
  await fireEvent.press(screen.getAllByText("Ana")[0]);
  await fireEvent.changeText(screen.getByLabelText("debts.amount"), "5");
  await fireEvent.press(screen.getByText("common.save"));
  await waitFor(() =>
    expect(mockApi.createDebt).toHaveBeenCalledWith(
      "token",
      expect.objectContaining({
        direction: "I_OWE",
        person_name: "Ana",
        amount: 5,
        currency_code: "BRL",
        due_on: null,
      }),
    ),
  );

  await fireEvent.press(await screen.findByText("debts.add"));
  await fireEvent.press(screen.getByText("debts.newPerson"));
  await fireEvent.changeText(screen.getByLabelText("debts.personName"), "Rui");
  await fireEvent.changeText(screen.getByLabelText("debts.amount"), "5");
  await fireEvent.press(screen.getByText("common.save"));
  await waitFor(() =>
    expect(mockApi.createDebt).toHaveBeenLastCalledWith(
      "token",
      expect.objectContaining({ person_name: "Rui" }),
    ),
  );
});

it("adds a person once and opens their page", async () => {
  mockApi.createDebtPerson.mockResolvedValue({
    ...listed(dinner),
    people: [...people, { id: "rui", name: "Rui" }],
  });
  const screen = await render(<DebtsWorkspace />);
  await fireEvent.press(await screen.findByText("debts.addPerson"));
  await fireEvent.changeText(screen.getByLabelText("debts.personName"), " ANA");
  await fireEvent.press(screen.getByText("common.save"));
  expect(screen.getByText("debts.personTaken")).toBeTruthy();
  expect(mockApi.createDebtPerson).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText("debts.personName"), "Rui ");
  await fireEvent.press(screen.getByText("common.save"));
  expect(mockApi.createDebtPerson).toHaveBeenCalledWith("token", "Rui");
  await fireEvent.press(await screen.findByText("Rui"));
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/debts/[personId]",
    params: { personId: "rui" },
  });
});

it("deletes a debt only after it is confirmed, and keeps it on failure", async () => {
  mockApi.deleteDebt
    .mockRejectedValueOnce(new SpendWiseApiError(503))
    .mockResolvedValueOnce(listed());
  const screen = await render(<PersonWorkspace />);
  await fireEvent.press(await screen.findByText("debts.delete"));
  expect(mockApi.deleteDebt).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText("debts.delete"));
  expect(await screen.findByText("debts.unavailable")).toBeTruthy();
  expect(screen.getByText("Dinner")).toBeTruthy();
  await fireEvent.press(screen.getByText("debts.delete"));
  await waitFor(() => expect(screen.queryByText("Dinner")).toBeNull());
});

it("deletes a person after confirmation and goes back to the list", async () => {
  mockApi.deleteDebtPerson.mockResolvedValue({ ...listed(), people: [] });
  const screen = await render(<PersonWorkspace />);
  await fireEvent.press(await screen.findByText("debts.deletePerson"));
  expect(screen.getByText("debts.deletePersonConfirm")).toBeTruthy();
  expect(mockApi.deleteDebtPerson).not.toHaveBeenCalled();
  // The first "Delete" belongs to the debt, the last to the confirmation.
  await fireEvent.press(screen.getAllByText("debts.delete").at(-1)!);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/debts"));
  expect(mockApi.deleteDebtPerson).toHaveBeenCalledWith("token", "ana");
});

it("lets the person try again when the debts cannot be loaded", async () => {
  mockApi.listDebts.mockRejectedValueOnce(new SpendWiseApiError(502));
  const screen = await render(<DebtsWorkspace />);
  await fireEvent.press(await screen.findByText("common.retry"));
  expect(await screen.findByText("Ana")).toBeTruthy();
});

it("says so when the database does not support debts yet", async () => {
  mockApi.listDebts.mockResolvedValue({
    available: false,
    people: [],
    debts: [],
  });
  const screen = await render(<DebtsWorkspace />);
  expect(await screen.findByText("debts.unavailable")).toBeTruthy();
  expect(screen.queryByText("debts.add")).toBeNull();
});

it("shows the Home card only while debts are available", async () => {
  const screen = await render(<DebtShortcut />);
  expect(await screen.findByText("debts.owedToMe: €10.00")).toBeTruthy();
  await screen.unmount();

  mockApi.listDebts.mockResolvedValue({
    available: false,
    people: [],
    debts: [],
  });
  const missing = await render(<DebtShortcut />);
  await waitFor(() => expect(mockApi.listDebts).toHaveBeenCalledTimes(2));
  expect(missing.queryByText("debts.title")).toBeNull();

  mockApi.listDebts.mockRejectedValue(new SpendWiseApiError(404));
  const failing = await render(<DebtShortcut />);
  await waitFor(() => expect(mockApi.listDebts).toHaveBeenCalledTimes(3));
  expect(failing.queryByText("debts.title")).toBeNull();
});
