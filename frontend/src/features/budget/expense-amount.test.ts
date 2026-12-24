import { currentExpenseAmount, expenseCorrection } from "./expense-amount";

describe("expense corrections", () => {
  it("uses the corrected amount when there is one", () => {
    expect(currentExpenseAmount({ amount: 20 })).toBe(20);
    expect(currentExpenseAmount({ amount: 20, corrected_amount: 0 })).toBe(0);
  });

  it("gives money back for a cheaper expense and takes more for a dearer one", () => {
    expect(expenseCorrection({ amount: 20 }, 2)).toBe(18);
    expect(expenseCorrection({ amount: 20 }, 25.5)).toBe(-5.5);
  });

  it("starts from the last correction and avoids rounding leftovers", () => {
    expect(expenseCorrection({ amount: 20, corrected_amount: 0.3 }, 0.1)).toBe(
      0.2,
    );
  });
});
