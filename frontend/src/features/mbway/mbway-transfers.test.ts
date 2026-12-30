import { mbWayAmount, transfersFrom, typedAmount } from "./mbway-transfers";

it("only offers whole cents in euros, never above what is owed", () => {
  expect(mbWayAmount(12.3367, "EUR")).toBe(12.33);
  expect(mbWayAmount(0.29, "EUR")).toBe(0.29);
  expect(mbWayAmount(0.0033, "EUR")).toBe(0);
  expect(mbWayAmount(20, "GBP")).toBe(0);
});

it("writes the amount as it is typed in each language", () => {
  expect(typedAmount(1234.5, "pt")).toBe("1234,50");
  expect(typedAmount(1234.5, "en")).toBe("1234.50");
});

it("says who each person pays until everybody is settled", () => {
  const balances = [
    { memberId: "ana", balance: 30.1 },
    { memberId: "rui", balance: -25 },
    { memberId: "eva", balance: 9.9 },
    { memberId: "gil", balance: -15 },
  ];
  expect(transfersFrom("rui", balances)).toEqual([{ to: "ana", amount: 25 }]);
  expect(transfersFrom("gil", balances)).toEqual([
    { to: "ana", amount: 5.1 },
    { to: "eva", amount: 9.9 },
  ]);
  expect(transfersFrom("ana", balances)).toEqual([]);
});
