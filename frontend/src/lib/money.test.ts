import { amountUnits, currencyDecimals, moneyFormat } from "./money";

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

it("writes amounts the way each language does", () => {
  const written = (language: string, currency = "EUR") =>
    [1676.22, -21].map((amount) =>
      moneyFormat(language, currency).format(amount).replace(/\s/g, " "),
    );
  expect(written("pt")).toEqual(["1.676,22 €", "-21,00 €"]);
  expect(written("pt-PT")).toEqual(["1.676,22 €", "-21,00 €"]);
  expect(written("pt", "JPY")).toEqual(["1.676 ¥", "-21 ¥"]);
  expect(written("en")).toEqual(["€1,676.22", "-€21.00"]);
  expect(
    moneyFormat("pt", "EUR", { maximumFractionDigits: 0 }).format(1676.22),
  ).toMatch(/^1\.676\s€$/);
});
