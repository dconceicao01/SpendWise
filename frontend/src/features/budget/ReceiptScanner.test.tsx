import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { Camera } from "expo-camera";
import { launchImageLibraryAsync } from "expo-image-picker";
import { ReceiptScanner } from "./ReceiptScanner";
import { discardPhoto } from "./receipt-reader";

let mockOnScan: (code: { data: string }) => void;

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("./receipt-reader", () => ({
  prepareReceiptReader: jest.fn().mockResolvedValue(undefined),
  discardPhoto: jest.fn(),
}));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("expo-camera", () => ({
  Camera: {
    requestCameraPermissionsAsync: jest.fn(),
    scanFromURLAsync: jest.fn(),
  },
  CameraView: (props: { onBarcodeScanned: typeof mockOnScan }) => {
    mockOnScan = props.onBarcodeScanned;
    return null;
  },
}));

const invoice = "A:509123456*B:999999990*D:FS*E:N*F:20261224*O:12.50";
const receipt = {
  amount: "12.50",
  date: "2026-12-24",
  supplierNipc: "509123456",
};

beforeEach(() => jest.clearAllMocks());

it("ignores other codes and reports an invoice only once", async () => {
  jest
    .mocked(Camera.requestCameraPermissionsAsync)
    .mockResolvedValue({ granted: true } as never);
  const onReceipt = jest.fn().mockResolvedValue("filled");
  const screen = await render(<ReceiptScanner onReceipt={onReceipt} />);

  await fireEvent.press(screen.getByText("receipt.scan"));
  await screen.findByText("receipt.closeCamera");
  await act(async () => mockOnScan({ data: "https://example.com" }));
  expect(onReceipt).not.toHaveBeenCalled();
  expect(screen.getByText("receipt.closeCamera")).toBeTruthy();

  await act(async () => {
    mockOnScan({ data: invoice });
    mockOnScan({ data: invoice });
  });
  expect(onReceipt).toHaveBeenCalledTimes(1);
  expect(onReceipt).toHaveBeenCalledWith(receipt);
  expect(screen.queryByText("receipt.closeCamera")).toBeNull();
  expect(screen.getByText("receipt.filled")).toBeTruthy();
});

it("explains what to do when camera access is refused", async () => {
  jest
    .mocked(Camera.requestCameraPermissionsAsync)
    .mockResolvedValue({ granted: false } as never);
  const screen = await render(<ReceiptScanner onReceipt={jest.fn()} />);
  await fireEvent.press(screen.getByText("receipt.scan"));
  await screen.findByText("receipt.cameraDenied");
});

it("discards the photo even when it has no invoice code", async () => {
  jest
    .mocked(launchImageLibraryAsync)
    .mockResolvedValue({ assets: [{ uri: "file:///photo.jpg" }] } as never);
  jest.mocked(Camera.scanFromURLAsync).mockResolvedValue([]);
  const screen = await render(<ReceiptScanner onReceipt={jest.fn()} />);
  await fireEvent.press(screen.getByText("receipt.choosePhoto"));
  await screen.findByText("receipt.notFound");
  await waitFor(() =>
    expect(discardPhoto).toHaveBeenCalledWith("file:///photo.jpg"),
  );
});
