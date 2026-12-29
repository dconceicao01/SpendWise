import {
  fireEvent,
  render,
  type RenderResult,
} from "@testing-library/react-native";
import { TripExpenseForm } from "./TripExpenseForm";
import type { TripExpense } from "./trip-api";

jest.mock("react-i18next", () => {
  const t = (key: string) => key;
  const i18n = { language: "en" };
  return { useTranslation: () => ({ t, i18n }) };
});
jest.mock("@/components/DateInput", () => ({
  DateInput: jest.requireActual("react-native").TextInput,
}));

const members = [
  { id: "ana", name: "Ana", role: "OWNER" as const, active: true },
  { id: "bia", name: "Bia", role: "MEMBER" as const, active: true },
  { id: "rui", name: "Rui", role: "MEMBER" as const, active: true },
  { id: "old", name: "Left", role: "MEMBER" as const, active: false },
];
const dinner: TripExpense = {
  id: "e1",
  authorId: "ana",
  paidBy: "ana",
  date: "2026-07-01",
  category: "Food",
  description: "Dinner",
  amount: 30,
  shares: ["ana", "bia", "rui"].map((memberId) => ({ memberId, amount: 10 })),
};
const onSave = jest.fn();
let screen: RenderResult;

async function open(initial?: TripExpense) {
  onSave.mockClear();
  screen = await render(
    <TripExpenseForm
      tripName="Lisbon"
      currency="EUR"
      members={members}
      initial={initial}
      busy={false}
      onCancel={jest.fn()}
      onSave={onSave}
    />,
  );
}
const type = (label: string, value: string) =>
  fireEvent.changeText(screen.getByLabelText(label), value);
const press = (name: string) => fireEvent.press(screen.getByText(name));
const shares = () =>
  ["Ana", "Bia", "Rui"].map((name) => screen.getByLabelText(name).props.value);

it("splits between everyone still on the trip, with the spare cent on the payer", async () => {
  await open();
  await type("Description", "Dinner");
  await type("Category", "Food");
  await type("Amount", "100,00");
  await fireEvent.press(screen.getByRole("button", { name: "Bia" }));
  await press("Split equally");
  expect(shares()).toEqual(["33.33", "33.34", "33.33"]);
  await press("Save");
  expect(onSave.mock.calls[0][0]).toMatchObject({
    amount: "100",
    paidBy: "bia",
    shares: [
      { memberId: "ana", amount: "33.33" },
      { memberId: "bia", amount: "33.34" },
      { memberId: "rui", amount: "33.33" },
    ],
  });
});

it("can be tapped before the amount, and stops when a share is changed", async () => {
  await open();
  await press("Split equally");
  expect(shares()).toEqual(["", "", ""]);
  await type("Amount", "30");
  expect(shares()).toEqual(["10", "10", "10"]);
  await type("Ana", "20");
  await type("Amount", "40");
  expect(shares()).toEqual(["20", "10", "10"]);
  await press("Split equally");
  expect(shares()).toEqual(["13.34", "13.33", "13.33"]);
});

it("keeps an equal expense equal when its amount is corrected", async () => {
  await open(dinner);
  await type("Amount", "60");
  expect(shares()).toEqual(["20", "20", "20"]);
});

it("leaves custom shares alone when the amount is corrected", async () => {
  await open({
    ...dinner,
    shares: [
      { memberId: "ana", amount: 25 },
      { memberId: "bia", amount: 5 },
    ],
  });
  await type("Amount", "60");
  expect(shares()).toEqual(["25", "5", ""]);
});
