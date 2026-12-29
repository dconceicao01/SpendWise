import { act, fireEvent, render } from "@testing-library/react-native";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { VoiceExpense } from "./VoiceExpense";

const mockListeners: Record<string, (event?: unknown) => void> = {};

jest.mock("react-i18next", () => {
  const t = (key: string, values?: { text: string }) =>
    values ? `${key}:${values.text}` : key;
  const i18n = { language: "pt" };
  return { useTranslation: () => ({ t, i18n }) };
});
jest.mock("expo-speech-recognition", () => ({
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: jest.fn(),
    requestPermissionsAsync: jest.fn(),
    start: jest.fn(),
    stop: jest.fn(),
    abort: jest.fn(),
  },
  useSpeechRecognitionEvent: (
    name: string,
    listener: (event?: unknown) => void,
  ) => {
    mockListeners[name] = listener;
  },
}));

const recognition = jest.mocked(ExpoSpeechRecognitionModule);
const emit = (name: string, event?: unknown) =>
  act(async () => mockListeners[name](event));
const hear = (transcript: string, isFinal = true) =>
  emit("result", { isFinal, results: [{ transcript }] });

async function listen(onSpoken = jest.fn().mockReturnValue("filled")) {
  const screen = await render(<VoiceExpense onSpoken={onSpoken} />);
  await fireEvent.press(screen.getByText("voice.start"));
  await emit("start");
  return { screen, onSpoken };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  recognition.isRecognitionAvailable.mockReturnValue(true);
  recognition.requestPermissionsAsync.mockResolvedValue({
    granted: true,
  } as never);
});
afterEach(() => jest.useRealTimers());

it("shows what to say, then hands over the text once", async () => {
  const { screen, onSpoken } = await listen();
  expect(recognition.start).toHaveBeenCalledWith(
    expect.objectContaining({ lang: "pt-PT" }),
  );
  for (const point of ["sayAmount", "sayWhat", "sayDay"])
    expect(screen.getByText(`voice.${point}`)).toBeTruthy();

  await hear("doze", false);
  expect(screen.getByText("voice.heard:doze")).toBeTruthy();
  // The same sentence again, longer, as some browsers send it.
  await hear("doze euros");
  await hear("doze euros almoço");
  await hear("ontem");
  await emit("end");
  await emit("end");
  expect(onSpoken).toHaveBeenCalledTimes(1);
  expect(onSpoken).toHaveBeenCalledWith("doze euros almoço ontem");
  expect(screen.getByText("voice.filled")).toBeTruthy();
});

it("stops after a silence, and at the time limit", async () => {
  await listen();
  await hear("doze euros");
  await act(() => jest.advanceTimersByTimeAsync(2_500));
  expect(recognition.stop).toHaveBeenCalledTimes(1);
  await emit("end");

  const { screen, onSpoken } = await listen();
  await act(() => jest.advanceTimersByTimeAsync(20_000));
  expect(recognition.stop).toHaveBeenCalledTimes(2);
  // Even if the recognition service never answers.
  await act(() => jest.advanceTimersByTimeAsync(3_000));
  expect(screen.getByText("voice.notHeard")).toBeTruthy();
  expect(onSpoken).not.toHaveBeenCalled();
});

it("drops what was said when the person cancels", async () => {
  const { screen, onSpoken } = await listen();
  await hear("doze euros");
  await fireEvent.press(screen.getByText("common.cancel"));
  await emit("error", { error: "aborted" });
  await emit("end");
  expect(recognition.abort).toHaveBeenCalled();
  expect(onSpoken).not.toHaveBeenCalled();
  expect(screen.queryByText(/voice.heard/)).toBeNull();
});

it.each([
  ["not-allowed", "voice.microphoneDenied"],
  ["network", "voice.offline"],
  ["no-speech", "voice.notHeard"],
  ["audio-capture", "voice.failed"],
])("explains the error %s", async (error, message) => {
  const { screen } = await listen();
  await emit("error", { error });
  await emit("end");
  expect(screen.getByText(message)).toBeTruthy();
});

it("does not start without recognition or permission", async () => {
  recognition.requestPermissionsAsync.mockResolvedValue({
    granted: false,
  } as never);
  const screen = await render(<VoiceExpense onSpoken={jest.fn()} />);
  await fireEvent.press(screen.getByText("voice.start"));
  expect(screen.getByText("voice.microphoneDenied")).toBeTruthy();
  recognition.isRecognitionAvailable.mockReturnValue(false);
  await fireEvent.press(screen.getByText("voice.start"));
  expect(screen.getByText("voice.unsupported")).toBeTruthy();
  expect(recognition.start).not.toHaveBeenCalled();
});
