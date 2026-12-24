import { categoryUsage, daysLeftInPeriod } from "./spending-left";

describe("what is left to spend", () => {
  const period = { starts_on: "2026-12-01", ends_on: "2026-12-31" };

  it("counts today and the last day, and only inside the period", () => {
    expect(daysLeftInPeriod(period, "2026-12-24")).toBe(8);
    expect(daysLeftInPeriod(period, "2026-12-31")).toBe(1);
    expect(daysLeftInPeriod(period, "2027-01-01")).toBeNull();
    expect(daysLeftInPeriod(period, "2026-11-30")).toBeNull();
  });

  it("fills the bar by what was spent and flags overspending", () => {
    expect(
      categoryUsage({ allocated: 80, spent: 25, adjusted: 20, balance: 75 }),
    ).toEqual({ available: 100, overspent: false, percentage: 25 });
    expect(
      categoryUsage({ allocated: 80, spent: 90, adjusted: 0, balance: -10 }),
    ).toEqual({ available: 80, overspent: true, percentage: 100 });
    expect(
      categoryUsage({ allocated: 0, spent: 5, adjusted: 0, balance: -5 }),
    ).toMatchObject({ overspent: true, percentage: 100 });
    expect(
      categoryUsage({ allocated: 0, spent: 0, adjusted: 0, balance: 0 }),
    ).toMatchObject({ overspent: false, percentage: 0 });
  });
});
