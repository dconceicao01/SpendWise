import {
  isLikelyDuplicate,
  latestDescription,
  parseReceiptQr,
  suggestClassification,
} from "./receipt-qr";

const invoice =
  "A:509123456*B:999999990*C:PT*D:FS*E:N*F:20261224*G:FS A/1*H:ABCD1234-1*I1:PT*I7:10.16*I8:2.34*N:2.34*O:12.50*Q:kLp0*R:9999";

it("reads the total, date and company of an invoice", () => {
  expect(parseReceiptQr(invoice)).toEqual({
    status: "expense",
    receipt: { amount: "12.50", date: "2026-12-24", supplierNipc: "509123456" },
  });
});

it("never returns the buyer's tax number", () => {
  const result = parseReceiptQr(invoice.replace("999999990", "234567899"));
  expect(JSON.stringify(result)).not.toContain("234567899");
});

it("keeps payment references with colons from breaking the code", () => {
  expect(parseReceiptQr(`${invoice}*S:MB;REF:123;12.50`).status).toBe(
    "expense",
  );
});

it.each([
  ["credit note", invoice.replace("D:FS", "D:NC")],
  ["table bill", invoice.replace("D:FS", "D:CM")],
  ["cancelled invoice", invoice.replace("E:N", "E:A")],
  ["zero total", invoice.replace("O:12.50", "O:0.00")],
])("rejects a %s as an expense", (_name, data) => {
  expect(parseReceiptQr(data)).toEqual({ status: "not-expense" });
});

it.each([
  ["a web address", "https://example.com/?a=1*2"],
  ["an empty code", ""],
  ["an impossible date", invoice.replace("20261224", "20260231")],
  ["a missing total", invoice.replace("*O:12.50", "")],
  ["an invalid company number", invoice.replace("A:509123456", "A:5091")],
])("does not recognise %s", (_name, data) => {
  expect(parseReceiptQr(data)).toEqual({ status: "unrecognised" });
});

const past = (overrides: object = {}) => ({
  category_id: "food",
  label_id: "groceries",
  label: { name: "Groceries", is_system: false },
  amount: 12.5,
  description: "Pingo Doce",
  spent_on: "2026-12-24",
  supplier_nipc: "509123456",
  ...overrides,
});

it("suggests the latest classification used for the same company", () => {
  const expenses = [
    past({ spent_on: "2026-10-01", label_id: "old" }),
    past({ spent_on: "2026-12-01" }),
    past({ spent_on: "2026-12-20", supplier_nipc: "500000000" }),
  ];
  expect(suggestClassification(expenses, "509123456", ["food"])).toEqual({
    categoryId: "food",
    labelId: "groceries",
  });
  expect(suggestClassification(expenses, "509123456", ["home"])).toBeNull();
  expect(suggestClassification(expenses, "511111111", ["food"])).toBeNull();
});

it("does not suggest the unclassified type", () => {
  expect(
    suggestClassification(
      [past({ label: { name: "Unclassified", is_system: true } })],
      "509123456",
      ["food"],
    ),
  ).toEqual({ categoryId: "food", labelId: "" });
});

it("remembers the last description written for the same company", () => {
  const expenses = [
    past({ spent_on: "2026-10-01", description: "Old name" }),
    past({ spent_on: "2026-12-01", description: " Pingo Doce " }),
    past({ spent_on: "2026-12-10", description: null }),
    past({ supplier_nipc: "500000000", description: "Another shop" }),
  ];
  expect(latestDescription(expenses, "509123456")).toBe("Pingo Doce");
  expect(latestDescription(expenses, "511111111")).toBe("");
});

it("spots a receipt that was probably recorded already", () => {
  const receipt = {
    amount: "12.50",
    date: "2026-12-24",
    supplierNipc: "509123456",
  };
  expect(isLikelyDuplicate([past()], receipt)).toBe(true);
  expect(isLikelyDuplicate([past({ amount: 12.51 })], receipt)).toBe(false);
  expect(
    isLikelyDuplicate([past({ amount: 20, corrected_amount: 12.5 })], receipt),
  ).toBe(true);
  expect(isLikelyDuplicate([past({ spent_on: "2026-12-23" })], receipt)).toBe(
    false,
  );
});
