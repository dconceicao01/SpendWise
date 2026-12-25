import { Share } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { InvitationShare } from "./InvitationShare";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const link = "https://spendwise.example.test/trips/accept#token=synthetic";

describe("InvitationShare on a phone", () => {
  afterEach(() => jest.restoreAllMocks());

  it("shares the link without printing it", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({
      action: Share.sharedAction,
      activityType: undefined,
    });
    await render(<InvitationShare link={link} />);
    await fireEvent.press(screen.getByText("invitation.shareLink"));
    expect(share).toHaveBeenCalledWith({ message: link });
    expect(screen.queryByText(link)).toBeNull();
  });

  it("prints the link when the share options don't open", async () => {
    jest.spyOn(Share, "share").mockRejectedValue(new Error("unavailable"));
    await render(<InvitationShare link={link} />);
    await fireEvent.press(screen.getByText("invitation.shareLink"));
    await screen.findByText(link);
    screen.getByText("invitation.shareError");
  });

  it("shows the QR code only when asked", async () => {
    await render(<InvitationShare link={link} />);
    expect(screen.queryByLabelText("invitation.qrLabel")).toBeNull();
    await fireEvent.press(screen.getByText("invitation.showQr"));
    screen.getByLabelText("invitation.qrLabel");
  });
});
