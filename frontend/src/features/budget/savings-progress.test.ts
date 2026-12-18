import {
  estimateSavingsContribution,
  nextCalendarDate,
  savingsProgressPercent,
} from "./savings-progress";

describe("savings progress", () => {
  it("estimates only the positive remainder after reservations", () => {
    expect(estimateSavingsContribution(600, 0, 5, null, 250)).toBe(30);
    expect(estimateSavingsContribution(600, 100, 5, null, 250)).toBe(25);
    expect(estimateSavingsContribution(-20, 0, 5, null, 0)).toBe(0);
    expect(estimateSavingsContribution(600, 0, null, null, 0)).toBeNull();
  });
  it("caps estimates at the remaining target", () => {
    expect(estimateSavingsContribution(600, 0, 5, 270, 250)).toBe(20);
    expect(estimateSavingsContribution(600, 0, 5, 250, 250)).toBe(0);
    expect(savingsProgressPercent(250, 1000)).toBe(25);
    expect(savingsProgressPercent(1200, 1000)).toBe(100);
    expect(savingsProgressPercent(250, null)).toBeNull();
  });
  it("handles month and year boundaries", () => {
    expect(nextCalendarDate("2026-12-31")).toBe("2027-01-01");
    expect(nextCalendarDate("2028-02-28")).toBe("2028-02-29");
  });
});
