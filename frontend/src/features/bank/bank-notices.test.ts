import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { bankApi } from "./bank-api";
import { askForNotices, startBankNotices } from "./bank-notices";
import { requestBankPlace, requestedBankPlace } from "./open-request";

jest.mock("expo-background-task", () => ({
  registerTaskAsync: jest.fn(),
  BackgroundTaskResult: { Success: 1, Failed: 2 },
}));
jest.mock("expo-task-manager", () => ({ defineTask: jest.fn() }));
jest.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  AndroidNotificationVisibility: { PRIVATE: 0 },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  getLastNotificationResponse: jest.fn(),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({
    remove: jest.fn(),
  })),
}));
jest.mock("@/lib/runtime-config", () => ({
  initializeRuntimeConfig: jest.fn(),
}));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { access_token: "t" } } }),
    },
  },
}));
jest.mock("./bank-api", () => ({ bankApi: { takeNotice: jest.fn() } }));

// Defined when the file loads, because Android runs it without the screens.
const runTask = jest.mocked(TaskManager.defineTask).mock.calls[0][1] as (
  body: never,
) => Promise<unknown>;
const permissions = jest.mocked(Notifications.getPermissionsAsync);

beforeEach(() => {
  jest.clearAllMocks();
  permissions.mockResolvedValue({ granted: true } as never);
});

it("announces what is new in one notification", async () => {
  jest.mocked(bankApi.takeNotice).mockResolvedValue({
    count: 2,
    currency_code: "EUR",
    money_out: 10,
  });
  expect(await runTask({} as never)).toBe(1);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
    expect.objectContaining({
      identifier: "bank-list",
      content: expect.objectContaining({ data: { opens: "list" } }),
    }),
  );
});

it("does not use up the news when the phone cannot show them", async () => {
  permissions.mockResolvedValue({ granted: false } as never);
  await runTask({} as never);
  expect(bankApi.takeNotice).not.toHaveBeenCalled();
});

it("tries again later when the server does not answer", async () => {
  jest.mocked(bankApi.takeNotice).mockRejectedValue(new Error("offline"));
  expect(await runTask({} as never)).toBe(2);
});

it("says when the phone blocks notifications", async () => {
  jest
    .mocked(Notifications.requestPermissionsAsync)
    .mockResolvedValue({ granted: false } as never);
  expect(await askForNotices()).toBe(false);
});

it("opens the list from the notification that started the app", () => {
  requestBankPlace(null);
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValue({
    notification: { request: { content: { data: { opens: "list" } } } },
  } as never);
  startBankNotices()();
  expect(requestedBankPlace()).toBe("list");
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
});
