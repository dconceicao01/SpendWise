import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SpendWiseApiError, type Debt } from "@/lib/spendwise-api";
import { DebtsWorkspace } from "./DebtsWorkspace";

const mockCopy = jest.fn();
const mockOpenMbWay = jest.fn();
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
jest.mock("expo-clipboard", () => ({
  setStringAsync: (text: string) => mockCopy(text),
}));
jest.mock("@/features/mbway/mbway-app", () => ({
  canOpenMbWay: () => true,
  openMbWay: () => mockOpenMbWay(),
}));
jest.mock("@/components/DateInput", () => ({
  DateInput: jest.requireActual("react-native").TextInput,
}));
const onOpenPerson = jest.fn();
const debtsView = (personId = "") => (
  <DebtsWorkspace
    accessToken="token"
    personId={personId}
    onOpenPerson={onOpenPerson}
    registerCloseForm={jest.fn()}
  />
);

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
  const screen = await render(debtsView("ana"));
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
  const screen = await render(debtsView("ana"));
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

const loan: Debt = {
  ...dinner,
  id: "loan",
  direction: "I_OWE",
  amount: 25,
  remaining: 25,
  payments: [],
};

it("copies the whole balance for MB WAY and only records after a yes", async () => {
  mockCopy.mockResolvedValue(true);
  mockApi.listDebts.mockResolvedValue(listed(dinner, loan));
  mockApi.recordDebtPersonPayment
    .mockRejectedValueOnce(new SpendWiseApiError(503))
    .mockResolvedValueOnce(listed());
  const screen = await render(debtsView("ana"));
  await fireEvent.press(await screen.findByText("mbway.open"));
  expect(mockCopy).toHaveBeenLastCalledWith("15.00");
  expect(mockOpenMbWay).toHaveBeenCalledTimes(1);
  await fireEvent.press(await screen.findByText("mbway.notYet"));
  expect(mockApi.recordDebtPersonPayment).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText("mbway.open"));
  await fireEvent.press(await screen.findByText("mbway.yes"));
  expect(await screen.findByText("debts.unavailable")).toBeTruthy();
  await fireEvent.press(screen.getByText("mbway.open"));
  await fireEvent.press(await screen.findByText("mbway.yes"));
  expect(await screen.findByText("debts.noDebts")).toBeTruthy();
  expect(mockApi.recordDebtPersonPayment).toHaveBeenLastCalledWith(
    "token",
    "ana",
    expect.objectContaining({ direction: "I_OWE", amount: 15 }),
  );
});

it("copies only the part of a debt that is being paid", async () => {
  mockCopy.mockResolvedValue(true);
  mockApi.listDebts.mockResolvedValue(listed(loan));
  mockApi.recordDebtPayment.mockResolvedValue(
    listed({ ...loan, remaining: 14.5 }),
  );
  const screen = await render(debtsView("ana"));
  await fireEvent.press(await screen.findByText("debts.recordPayment"));
  const type = (value: string) =>
    fireEvent.changeText(screen.getByLabelText("debts.paymentAmount"), value);
  // The balance has its own button, above the one in the form.
  const openInForm = () => screen.getAllByText("mbway.open")[1];
  await type("25,01");
  expect(screen.getAllByText("mbway.open")).toHaveLength(1);
  await type("10");
  await fireEvent.press(openInForm());
  expect(await screen.findByText("mbway.paid")).toBeTruthy();
  // What was copied is no longer what is being paid.
  await type("10,5");
  expect(screen.queryByText("mbway.paid")).toBeNull();
  await fireEvent.press(openInForm());
  expect(mockCopy).toHaveBeenLastCalledWith("10.50");
  await fireEvent.press(await screen.findByText("mbway.yes"));
  await waitFor(() =>
    expect(mockApi.recordDebtPayment).toHaveBeenCalledWith(
      "token",
      "loan",
      expect.objectContaining({ amount: 10.5 }),
    ),
  );
});

it("asks for what is owed and records it once it was received", async () => {
  mockCopy.mockResolvedValue(true);
  mockApi.recordDebtPersonPayment.mockResolvedValue(listed());
  const screen = await render(debtsView("ana"));
  await fireEvent.press(await screen.findByText("mbway.request"));
  expect(screen.queryByText("mbway.open")).toBeNull();
  expect(mockCopy).toHaveBeenLastCalledWith("10.00");
  expect(await screen.findByText("mbway.received")).toBeTruthy();
  await fireEvent.press(screen.getByText("mbway.notYet"));
  expect(screen.queryByText("mbway.received")).toBeNull();
  expect(mockApi.recordDebtPersonPayment).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText("mbway.request"));
  await fireEvent.press(await screen.findByText("mbway.yes"));
  await waitFor(() =>
    expect(mockApi.recordDebtPersonPayment).toHaveBeenCalledWith(
      "token",
      "ana",
      expect.objectContaining({ direction: "OWED_TO_ME", amount: 10 }),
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
  const screen = await render(debtsView("ana"));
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
  const screen = await render(debtsView());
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
  const screen = await render(debtsView());
  await fireEvent.press(await screen.findByText("debts.addPerson"));
  await fireEvent.changeText(screen.getByLabelText("debts.personName"), " ANA");
  await fireEvent.press(screen.getByText("common.save"));
  expect(screen.getByText("debts.personTaken")).toBeTruthy();
  expect(mockApi.createDebtPerson).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText("debts.personName"), "Rui ");
  await fireEvent.press(screen.getByText("common.save"));
  expect(mockApi.createDebtPerson).toHaveBeenCalledWith("token", "Rui");
  await fireEvent.press(await screen.findByText("Rui"));
  expect(onOpenPerson).toHaveBeenCalledWith("rui");
});

it("deletes a debt only after it is confirmed, and keeps it on failure", async () => {
  mockApi.deleteDebt
    .mockRejectedValueOnce(new SpendWiseApiError(503))
    .mockResolvedValueOnce(listed());
  const screen = await render(debtsView("ana"));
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
  const screen = await render(debtsView("ana"));
  await fireEvent.press(await screen.findByText("debts.deletePerson"));
  expect(screen.getByText("debts.deletePersonConfirm")).toBeTruthy();
  expect(mockApi.deleteDebtPerson).not.toHaveBeenCalled();
  // The first "Delete" belongs to the debt, the last to the confirmation.
  await fireEvent.press(screen.getAllByText("debts.delete").at(-1)!);
  await waitFor(() => expect(onOpenPerson).toHaveBeenCalledWith(""));
  expect(mockApi.deleteDebtPerson).toHaveBeenCalledWith("token", "ana");
});

it("lets the person try again when the debts cannot be loaded", async () => {
  mockApi.listDebts.mockRejectedValueOnce(new SpendWiseApiError(502));
  const screen = await render(debtsView());
  await fireEvent.press(await screen.findByText("common.retry"));
  expect(await screen.findByText("Ana")).toBeTruthy();
});

it("says so when the database does not support debts yet", async () => {
  mockApi.listDebts.mockResolvedValue({
    available: false,
    people: [],
    debts: [],
  });
  const screen = await render(debtsView());
  expect(await screen.findByText("debts.unavailable")).toBeTruthy();
  expect(screen.queryByText("debts.add")).toBeNull();
});
