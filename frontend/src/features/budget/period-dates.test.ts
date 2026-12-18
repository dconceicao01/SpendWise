import { suggestBudgetPeriod, suggestPeriodDate } from "./period-dates";

const december = { id: "dec", starts_on: "2026-12-01", ends_on: "2026-12-31" };
const january = { id: "jan", starts_on: "2027-01-01", ends_on: "2027-01-31" };

describe("period date suggestions", () => {
  it("prefers the current period regardless of ordering", () => {
    expect(suggestBudgetPeriod([january, december], "2026-12-18")).toBe(
      december,
    );
  });
  it("selects the nearest upcoming period when today is before the first", () => {
    expect(suggestBudgetPeriod([january, december], "2026-11-20")).toBe(
      december,
    );
    expect(suggestPeriodDate(january, "2026-12-02")).toBe("2027-01-01");
  });
  it("keeps historical periods usable and clamps dates to the selected period", () => {
    expect(suggestBudgetPeriod([december], "2027-02-01")).toBe(december);
    expect(suggestPeriodDate(december, "2027-02-01")).toBe("2026-12-31");
    expect(suggestPeriodDate(december, "2026-12-18")).toBe("2026-12-18");
    expect(suggestBudgetPeriod([], "2026-12-18")).toBeUndefined();
  });
});
