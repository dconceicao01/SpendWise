import { units } from "./trip-money";

describe("trip amounts", () => {
  it("accepts Portuguese decimals without floating-point addition", () => {
    expect(units(" 12,34 ")).toBe(123400);
    expect((units("0.1") ?? 0) + (units("0.2") ?? 0)).toBe(units("0.3"));
    expect(units("1.2345")).toBe(12345);
  });
  it("rejects negative, empty, imprecise and malformed amounts", () => {
    for (const value of ["", "-1", "1.23456", "1,2,3", "NaN", "1e3"]) {
      expect(units(value)).toBeNull();
    }
  });
});
