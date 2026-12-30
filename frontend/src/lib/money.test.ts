import { amountUnits, currencyDecimals } from "./money";

it("knows the decimals of each currency", () => {
  expect(["EUR", "JPY", "KWD", "EU"].map(currencyDecimals)).toEqual([
    2, 0, 3, 2,
  ]);
});

it("refuses amounts that do not exist in the currency", () => {
  expect(amountUnits(" 12,34 ", "EUR")).toBe(123_400);
  expect(amountUnits("12.340", "EUR")).toBe(123_400);
  expect(amountUnits("12.345", "EUR")).toBeNull();
  expect(amountUnits("12.345", "KWD")).toBe(123_450);
  expect(amountUnits("12.00", "JPY")).toBe(120_000);
  expect(amountUnits("12.5", "JPY")).toBeNull();
});
