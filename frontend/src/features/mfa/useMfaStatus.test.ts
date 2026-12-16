import { resolveMfaStatus } from "./useMfaStatus";

describe("MFA assurance", () => {
  const factor = { id: "factor", status: "verified" };
  it("allows accounts without a verified authenticator", () => {
    expect(
      resolveMfaStatus([{ id: "pending", status: "unverified" }], "aal1"),
    ).toEqual({
      state: "ready",
      factorIds: [],
      needsChallenge: false,
    });
  });
  it("requires a challenge until AAL2", () => {
    expect(resolveMfaStatus([factor], "aal1")).toEqual({
      state: "ready",
      factorIds: ["factor"],
      needsChallenge: true,
    });
    expect(resolveMfaStatus([factor], "aal2")).toEqual({
      state: "ready",
      factorIds: ["factor"],
      needsChallenge: false,
    });
  });
  it("fails closed for missing or unknown assurance", () => {
    expect(resolveMfaStatus([factor], null)).toEqual({ state: "error" });
    expect(resolveMfaStatus([], "unknown")).toEqual({ state: "error" });
  });
});
