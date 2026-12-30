import {
  estimateSavingsContribution,
  nextCalendarDate,
  savingsProgressPercent,
} from "./savings-progress";

describe("savings progress", () => {
  it("estimates only the positive remainder after reservations", () => {
    expect(estimateSavingsContribution(600, 0, 5, null, 250, "EUR")).toBe(30);
    expect(estimateSavingsContribution(600, 100, 5, null, 250, "EUR")).toBe(25);
    expect(estimateSavingsContribution(-20, 0, 5, null, 0, "EUR")).toBe(0);
    expect(
      estimateSavingsContribution(600, 0, null, null, 0, "EUR"),
    ).toBeNull();
  });
  it("estimates in whole cents, rounded down", () => {
    expect(estimateSavingsContribution(100.55, 0, 33.33, null, 0, "EUR")).toBe(
      33.51,
    );
    expect(estimateSavingsContribution(0.29, 0, 100, null, 0, "EUR")).toBe(
      0.29,
    );
    expect(estimateSavingsContribution(1000, 0, 0.15, null, 0, "JPY")).toBe(1);
  });
  it("caps estimates at the remaining target", () => {
    expect(estimateSavingsContribution(600, 0, 5, 270, 250, "EUR")).toBe(20);
    expect(estimateSavingsContribution(600, 0, 5, 250, 250, "EUR")).toBe(0);
    expect(savingsProgressPercent(250, 1000)).toBe(25);
    expect(savingsProgressPercent(1200, 1000)).toBe(100);
    expect(savingsProgressPercent(250, null)).toBeNull();
  });
  it("handles month and year boundaries", () => {
    expect(nextCalendarDate("2026-12-31")).toBe("2027-01-01");
    expect(nextCalendarDate("2028-02-28")).toBe("2028-02-29");
  });
});
