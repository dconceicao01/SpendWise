import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { AuthContext } from "@/auth/auth-context";
import { tripOperation } from "@/features/trips/trip-api";
import AcceptInvitationScreen from "@/app/invitations/accept";
import AcceptTripInvitationScreen from "@/app/trips/accept";
import { forgetInvitation, getPendingInvitation } from "./pending-invitation";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));
jest.mock("@/components/LanguageSwitcher", () => ({
  LanguageSwitcher: () => null,
}));
jest.mock("@/features/trips/trip-api", () => ({ tripOperation: jest.fn() }));
jest.mock("@/lib/runtime-config", () => ({
  getRuntimeConfig: () => ({ apiUrl: "https://api.example.test" }),
}));

const signedIn = { access_token: "access" } as never;

async function open(url: string, session: never | null) {
  await renderRouter(
    {
      index: () => null,
      "invitations/accept": AcceptInvitationScreen,
      "trips/accept": AcceptTripInvitationScreen,
    },
    {
      initialUrl: url,
      wrapper: ({ children }) => (
        <AuthContext.Provider value={{ isLoading: false, session }}>
          {children}
        </AuthContext.Provider>
      ),
    },
  );
}

describe("invitation links", () => {
  beforeEach(() => {
    forgetInvitation();
    jest.mocked(tripOperation).mockReset().mockResolvedValue({});
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ accepted: true }),
    });
  });

  it("accepts the budget invitation in the link that opened the app", async () => {
    await open("/invitations/accept#token=budget-token", signedIn);
    await fireEvent.press(screen.getByText("invitation.accept"));
    await waitFor(() => screen.getByText("invitation.accepted"));
    expect(jest.mocked(fetch).mock.calls[0][1]?.body).toBe(
      JSON.stringify({ token: "budget-token" }),
    );
    screen.getByText("invitation.open");
  });

  it("starts over when a second trip link arrives while the app is open", async () => {
    await open("/trips/accept#token=first", signedIn);
    await fireEvent.press(screen.getByText("Accept invitation"));
    await waitFor(() => screen.getByText("You joined the trip."));

    await act(async () => router.navigate("/trips/accept#token=second"));
    await fireEvent.press(screen.getByText("Accept invitation"));
    expect(tripOperation).toHaveBeenLastCalledWith("access", "accept", {
      token: "second",
    });
  });

  it("keeps the invitation while the person signs in", async () => {
    await open("/trips/accept#token=trip-token", null);
    await fireEvent.press(screen.getByText("Sign in first"));
    expect(screen).toHavePathname("/");
    expect(getPendingInvitation()).toBe("/trips/accept#token=trip-token");
  });

  it("explains a link without an invitation", async () => {
    await open("/invitations/accept", null);
    screen.getByText("invitation.missing");
  });
});
