import { redirectSystemPath } from "@/app/+native-intent";
import { finishAddRequest, isAddRequested } from "./add-request";

afterEach(finishAddRequest);

it("opens the app itself and asks for the form from the widget", () => {
  expect(redirectSystemPath({ path: "spendwise://widget/add" })).toBe("/");
  expect(isAddRequested()).toBe(true);
});

it.each([
  "spendwise://auth/callback?code=1",
  "https://spendwise-web-staging.vercel.app/invitations/accept?token=a",
  "https://example.com/?next=spendwise://widget/add",
  "/debts",
])("leaves %s as it is", (path) => {
  expect(redirectSystemPath({ path })).toBe(path);
  expect(isAddRequested()).toBe(false);
});
