import { act, render } from "@testing-library/react-native";
import type { WidgetContent } from "@/features/widget/widget-content";
import { AuthProvider } from "./auth-provider";

type Listener = (event: string, session: object | null) => void;
let mockListener: Listener;
const mockSave = jest.fn();

jest.mock("@/features/widget/widget-storage", () => ({
  saveWidget: (content: WidgetContent) => mockSave(content),
}));
jest.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      onAuthStateChange: (listener: Listener) => {
        mockListener = listener;
        return { data: { subscription: { unsubscribe: jest.fn() } } };
      },
      getSession: () => new Promise(() => undefined),
    },
  },
}));

it("takes the numbers off the widget when the person signs out", async () => {
  await render(<AuthProvider />);
  await act(() => mockListener("SIGNED_IN", { user: {} }));
  expect(mockSave).not.toHaveBeenCalled();

  await act(() => mockListener("SIGNED_OUT", null));
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockSave.mock.calls[0][0]).toMatchObject({
    message: { title: "SpendWise" },
  });
  expect(mockSave.mock.calls[0][0].budget).toBeUndefined();
});
