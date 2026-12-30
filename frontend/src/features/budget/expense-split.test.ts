import { fromPayment, splitEqually, toPayment } from "./expense-split";

const split = {
  payerId: "ana",
  participantIds: ["rui", "ana", "eva"],
  customAmounts: null,
};
const amounts = (shares: { amount: number }[]) =>
  shares.map((share) => share.amount);

it("gives the payer the cent that is left over", () => {
  expect(splitEqually(100, split.participantIds, "ana", "EUR")).toEqual([
    { member_id: "ana", amount: 33.34 },
    { member_id: "rui", amount: 33.33 },
    { member_id: "eva", amount: 33.33 },
  ]);
});

it("splits to the smallest amount of the currency", () => {
  const people = split.participantIds;
  expect(amounts(splitEqually(100, people, "ana", "JPY"))).toEqual([
    34, 33, 33,
  ]);
  expect(amounts(splitEqually(0.0003, people, "ana", "EUR"))).toEqual([
    0.0001, 0.0001, 0.0001,
  ]);
  expect(amounts(splitEqually(0.02, people, "ana", "EUR"))).toEqual([
    0.01, 0.01,
  ]);
});

it("sends nothing for the shared pot", () => {
  expect(toPayment({ ...split, payerId: "" }, 10, "EUR")).toEqual({
    payment: null,
  });
});

it("checks custom amounts without rounding errors", () => {
  const custom = (rui: string, ana: string, eva = "") =>
    toPayment({ ...split, customAmounts: { rui, ana, eva } }, 0.3, "EUR");
  expect(custom("0,1", "0.2")).toEqual({
    payment: {
      paid_by_member_id: "ana",
      shares: [
        { member_id: "rui", amount: 0.1 },
        { member_id: "ana", amount: 0.2 },
      ],
    },
  });
  expect(custom("0.1", "0.1")).toEqual({ error: "sum" });
  expect(custom("0.105", "0.195")).toEqual({ error: "sum" });
  expect(custom("0.1", "0.2", "x")).toEqual({ error: "sum" });
  expect(toPayment({ ...split, participantIds: [] }, 1, "EUR")).toEqual({
    error: "participants",
  });
});

it("recognises whether a saved split is equal", () => {
  const saved = (ana: number, rui: number) =>
    fromPayment(
      {
        expense_id: "rent",
        paid_by_member_id: "ana",
        shares: [
          { member_id: "rui", amount: rui },
          { member_id: "ana", amount: ana },
        ],
      },
      "EUR",
    ).customAmounts;
  expect(saved(5.01, 5)).toBeNull();
  expect(saved(8, 2)).toEqual({ ana: "8", rui: "2" });
});
