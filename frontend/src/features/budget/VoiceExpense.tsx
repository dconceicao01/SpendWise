import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";

type Props = {
  disabled?: boolean;
  onSpoken: (transcript: string) => VoiceOutcome;
};
type Problem =
  | "unsupported"
  | "microphoneDenied"
  | "notHeard"
  | "offline"
  | "languageUnavailable"
  | "failed";
export type VoiceOutcome = "filled" | "incomplete" | "notUnderstood";

const maxListeningMs = 20_000;
const silenceMs = 2_500;
const stopGraceMs = 3_000;

const problems: Record<string, Problem> = {
  "not-allowed": "microphoneDenied",
  "no-speech": "notHeard",
  "speech-timeout": "notHeard",
  network: "offline",
  "language-not-supported": "languageUnavailable",
  "service-not-allowed": "unsupported",
};

/** Some browsers repeat the whole sentence in each result. */
function addSegment(segments: string[], next: string) {
  const last = segments.at(-1);
  return last !== undefined && next.startsWith(last)
    ? [...segments.slice(0, -1), next]
    : [...segments, next];
}

/**
 * Turns speech into text with the phone's or browser's own recognition. The
 * audio is never recorded or sent to SpendWise.
 */
export function VoiceExpense({ disabled = false, onSpoken }: Props) {
  const { t, i18n } = useTranslation();
  const [isListening, setIsListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [message, setMessage] = useState<Problem | VoiceOutcome | null>(null);
  const isActive = useRef(false);
  // Until this one starts, "end" can still belong to the one before it.
  const hasStarted = useRef(false);
  const segments = useRef<string[]>([]);
  const interim = useRef("");
  const limitTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const silenceTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function clearTimers() {
    clearTimeout(limitTimer.current);
    clearTimeout(silenceTimer.current);
  }

  useEffect(
    () => () => {
      clearTimeout(limitTimer.current);
      clearTimeout(silenceTimer.current);
      if (isActive.current) ExpoSpeechRecognitionModule.abort();
      isActive.current = false;
    },
    [],
  );

  const currentTranscript = () =>
    addSegment(segments.current, interim.current).join(" ").trim();

  /** Ends once, whether by an error, the end of speech or the time limit. */
  function finish(problem?: Problem) {
    if (!isActive.current) return;
    isActive.current = false;
    clearTimers();
    setIsListening(false);
    const transcript = currentTranscript();
    if (transcript && (!problem || problem === "notHeard")) {
      setHeard(transcript);
      setMessage(onSpoken(transcript));
    } else {
      setHeard("");
      setMessage(problem ?? "notHeard");
    }
  }

  function stop() {
    if (!isActive.current) return;
    clearTimers();
    ExpoSpeechRecognitionModule.stop();
    // In case the recognition service never says that it ended.
    limitTimer.current = setTimeout(() => {
      ExpoSpeechRecognitionModule.abort();
      finish();
    }, stopGraceMs);
  }

  function cancel() {
    isActive.current = false;
    clearTimers();
    ExpoSpeechRecognitionModule.abort();
    setIsListening(false);
    setHeard("");
  }

  useSpeechRecognitionEvent("result", (event) => {
    if (!isActive.current) return;
    const text = event.results[0]?.transcript.trim() ?? "";
    if (event.isFinal) {
      if (text) segments.current = addSegment(segments.current, text);
      interim.current = "";
    } else {
      interim.current = text;
    }
    setHeard(currentTranscript());
    clearTimeout(silenceTimer.current);
    silenceTimer.current = setTimeout(stop, silenceMs);
  });
  useSpeechRecognitionEvent("start", () => {
    hasStarted.current = true;
  });
  useSpeechRecognitionEvent("end", () => {
    if (hasStarted.current) finish();
  });
  useSpeechRecognitionEvent("error", ({ error }) => {
    if (error === "aborted" && !hasStarted.current) return;
    finish(problems[error] ?? "failed");
  });

  async function start() {
    setMessage(null);
    setHeard("");
    try {
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        setMessage("unsupported");
        return;
      }
      // Browsers ask by themselves when the recognition starts.
      if (Platform.OS !== "web") {
        const permission =
          await ExpoSpeechRecognitionModule.requestPermissionsAsync();
        if (!permission.granted) {
          setMessage("microphoneDenied");
          return;
        }
      }
      segments.current = [];
      interim.current = "";
      isActive.current = true;
      hasStarted.current = false;
      setIsListening(true);
      limitTimer.current = setTimeout(stop, maxListeningMs);
      ExpoSpeechRecognitionModule.start({
        lang: i18n.language.startsWith("pt") ? "pt-PT" : "en-GB",
        interimResults: true,
        continuous: true,
        maxAlternatives: 1,
      });
    } catch {
      isActive.current = false;
      clearTimers();
      setIsListening(false);
      setMessage("failed");
    }
  }

  if (isListening) {
    return (
      <View style={[styles.container, styles.listening]}>
        <Text accessibilityLiveRegion="polite" style={styles.title}>
          {t("voice.listening")}
        </Text>
        {(["sayAmount", "sayWhat", "sayDay"] as const).map((key) => (
          <Text key={key} style={styles.point}>
            {t(`voice.${key}`)}
          </Text>
        ))}
        <Text style={styles.help}>{t("voice.example")}</Text>
        {heard ? (
          <Text style={styles.heard}>{t("voice.heard", { text: heard })}</Text>
        ) : null}
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={stop}
            style={[styles.button, styles.primary]}
          >
            <Text style={styles.primaryText}>{t("voice.stop")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={cancel}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{t("common.cancel")}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={() => void start()}
          style={[styles.button, disabled && styles.disabled]}
        >
          <Text style={styles.buttonText}>{t("voice.start")}</Text>
        </Pressable>
      </View>
      <Text style={styles.help}>{t("voice.help")}</Text>
      {heard ? (
        <Text style={styles.heard}>{t("voice.heard", { text: heard })}</Text>
      ) : null}
      {message ? (
        <Text
          accessibilityLiveRegion="polite"
          style={message === "filled" ? styles.success : styles.problem}
        >
          {t(`voice.${message}`)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  listening: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#285c3c",
    backgroundColor: "#f1f7f2",
  },
  title: { color: "#18291f", fontSize: 16, fontWeight: "700" },
  point: { color: "#18291f", fontSize: 15, lineHeight: 22 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#285c3c",
  },
  buttonText: { color: "#285c3c", fontSize: 14, fontWeight: "700" },
  primary: { backgroundColor: "#285c3c" },
  primaryText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.5 },
  help: { color: "#59675f", fontSize: 14, lineHeight: 20 },
  heard: { color: "#18291f", fontSize: 14, lineHeight: 20 },
  success: { color: "#234b34", fontSize: 14, lineHeight: 20 },
  problem: { color: "#a33024", fontSize: 14, lineHeight: 20 },
});
