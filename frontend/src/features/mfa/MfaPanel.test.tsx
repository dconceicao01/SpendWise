import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { MfaChallenge, MfaSettings } from "./MfaPanel";
import { supabase } from "@/lib/supabase";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("react-native-svg", () => ({ SvgXml: () => null }));
jest.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      mfa: {
        listFactors: jest.fn(),
        enroll: jest.fn(),
        challengeAndVerify: jest.fn(),
        unenroll: jest.fn(),
      },
    },
  },
}));

const mfa = supabase!.auth.mfa;
beforeEach(() => {
  jest.clearAllMocks();
});

it("verifies the selected factor with a six-digit code", async () => {
  jest
    .mocked(mfa.challengeAndVerify)
    .mockResolvedValue({ data: {}, error: null } as never);
  const screen = await render(
    <MfaChallenge factorIds={["primary", "backup"]} onSignOut={jest.fn()} />,
  );
  await fireEvent.press(screen.getByText("mfa.factor"));
  await fireEvent.changeText(screen.getByLabelText("mfa.code"), "123456");
  await fireEvent.press(screen.getByText("mfa.verify"));
  await waitFor(() =>
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({
      factorId: "backup",
      code: "123456",
    }),
  );
});

it("enrolls and verifies a new authenticator", async () => {
  jest
    .mocked(mfa.listFactors)
    .mockResolvedValue({ data: { totp: [] }, error: null } as never);
  jest.mocked(mfa.enroll).mockResolvedValue({
    data: {
      id: "new-factor",
      totp: { secret: "TEST", qr_code: "data:image/svg+xml;utf-8,<svg />" },
    },
    error: null,
  } as never);
  jest
    .mocked(mfa.challengeAndVerify)
    .mockResolvedValue({ data: {}, error: null } as never);
  const screen = await render(<MfaSettings />);
  await fireEvent.press(screen.getByText("mfa.load"));
  await waitFor(() => expect(screen.getByText("mfa.enable")).toBeTruthy());
  await fireEvent.press(screen.getByText("mfa.enable"));
  await waitFor(() => expect(screen.getByText("TEST")).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText("mfa.code"), "123456");
  await fireEvent.press(screen.getByText("mfa.verify"));
  await waitFor(() =>
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({
      factorId: "new-factor",
      code: "123456",
    }),
  );
});
