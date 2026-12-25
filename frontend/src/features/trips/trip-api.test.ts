import { tripFailure, TripRequestError } from "./trip-api";

it("tells apart what the person can do about a failed request", () => {
  expect(tripFailure(new TripRequestError("list", 403))).toBe("account");
  expect(tripFailure(new TripRequestError("get", 403))).toBe("forbidden");
  expect(tripFailure(new TripRequestError("settle", 409))).toBe("invalid");
  expect(tripFailure(new TripRequestError("list", 502))).toBe("unavailable");
  expect(tripFailure(new TypeError("Failed to fetch"))).toBe("unavailable");
});
