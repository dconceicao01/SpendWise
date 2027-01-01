import { finishAddRequest, isAddRequested } from "./add-request";
import { watchWidgetAdd } from "./widget-storage";

let mockRequested = false;
const mockListeners = new Set<() => void>();

jest.mock("expo", () => ({
  requireOptionalNativeModule: () => ({
    takeAddRequest: () => {
      const taken = mockRequested;
      mockRequested = false;
      return taken;
    },
    addListener: (_event: string, listener: () => void) => {
      mockListeners.add(listener);
      return { remove: () => mockListeners.delete(listener) };
    },
  }),
}));

beforeEach(() => {
  mockRequested = false;
  finishAddRequest();
});

it("finds the touch that opened the app on an iPhone, and only once", () => {
  mockRequested = true;
  watchWidgetAdd()();
  expect(isAddRequested()).toBe(true);

  finishAddRequest();
  watchWidgetAdd()();
  expect(isAddRequested()).toBe(false);
});

it("hears a touch while the app is already open, until it stops", () => {
  const stop = watchWidgetAdd();
  expect(isAddRequested()).toBe(false);
  mockRequested = true;
  mockListeners.forEach((listener) => listener());
  expect(isAddRequested()).toBe(true);

  stop();
  expect(mockListeners.size).toBe(0);
});
