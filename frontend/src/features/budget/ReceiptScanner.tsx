import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { Camera, CameraView } from "expo-camera";
import { launchImageLibraryAsync } from "expo-image-picker";
import { parseReceiptQr, type ReceiptExpense } from "./receipt-qr";
import { discardPhoto, prepareReceiptReader } from "./receipt-reader";

type Props = {
  disabled?: boolean;
  onReceipt: (receipt: ReceiptExpense) => Promise<ReceiptOutcome>;
};
type Problem = "notFound" | "notExpense" | "cameraDenied" | "cameraError";
export type ReceiptOutcome = "filled" | "duplicate" | "noPeriod";

/** Reads the QR code of a Portuguese invoice. The image stays on the device. */
export function ReceiptScanner({ disabled = false, onReceipt }: Props) {
  const { t } = useTranslation();
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [message, setMessage] = useState<Problem | ReceiptOutcome | null>(null);
  // The camera can report the same code again before it is taken off screen.
  const isHandled = useRef(false);
  const isUnavailable = disabled || isReading;

  /** Returns false when the code is not from an invoice, to keep looking. */
  async function handleCode(data: string): Promise<boolean> {
    const result = parseReceiptQr(data);
    if (result.status === "unrecognised") return false;
    if (isHandled.current) return true;
    isHandled.current = true;
    setIsCameraOpen(false);
    if (result.status === "not-expense") {
      setMessage("notExpense");
      return true;
    }
    setMessage(null);
    setIsReading(true);
    try {
      setMessage(await onReceipt(result.receipt));
    } finally {
      setIsReading(false);
    }
    return true;
  }

  async function openCamera() {
    setMessage(null);
    isHandled.current = false;
    try {
      const permission = await Camera.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setMessage("cameraDenied");
        return;
      }
      await prepareReceiptReader();
      setIsCameraOpen(true);
    } catch {
      setMessage("cameraError");
    }
  }

  async function choosePhoto() {
    setMessage(null);
    setIsCameraOpen(false);
    isHandled.current = false;
    let uri: string | undefined;
    try {
      const selection = await launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 1,
      });
      uri = selection.assets?.[0]?.uri;
      if (!uri) return;
      setIsReading(true);
      await prepareReceiptReader();
      const codes = await Camera.scanFromURLAsync(uri, ["qr"]);
      for (const code of codes) {
        if (await handleCode(code.data)) return;
      }
      setMessage("notFound");
    } catch {
      setMessage("notFound");
    } finally {
      if (uri) discardPhoto(uri);
      setIsReading(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isUnavailable }}
          disabled={isUnavailable}
          onPress={() => void openCamera()}
          style={[styles.button, isUnavailable && styles.disabled]}
        >
          <Text style={styles.buttonText}>{t("receipt.scan")}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isUnavailable }}
          disabled={isUnavailable}
          onPress={() => void choosePhoto()}
          style={[styles.button, isUnavailable && styles.disabled]}
        >
          <Text style={styles.buttonText}>{t("receipt.choosePhoto")}</Text>
        </Pressable>
      </View>
      <Text style={styles.help}>{t("receipt.help")}</Text>
      {/* Full screen: browsers pause a camera that opens out of view. */}
      <Modal
        accessibilityLabel={t("receipt.cameraLabel")}
        onRequestClose={() => setIsCameraOpen(false)}
        visible={isCameraOpen}
      >
        {/* The only dark screen, so the phone's status icons turn white. */}
        <StatusBar style="light" />
        <View style={styles.cameraScreen}>
          <Text style={styles.aim}>{t("receipt.aim")}</Text>
          <CameraView
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            facing="back"
            onBarcodeScanned={({ data }) => void handleCode(data)}
            onMountError={() => {
              setIsCameraOpen(false);
              setMessage("cameraError");
            }}
            style={styles.camera}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => setIsCameraOpen(false)}
            style={styles.closeButton}
          >
            <Text style={styles.buttonText}>{t("receipt.closeCamera")}</Text>
          </Pressable>
        </View>
      </Modal>
      {isReading ? <ActivityIndicator color="#285c3c" /> : null}
      {message ? (
        <Text
          accessibilityLiveRegion="polite"
          style={message === "filled" ? styles.success : styles.problem}
        >
          {t(`receipt.${message}`)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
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
  disabled: { opacity: 0.5 },
  help: { color: "#627168", fontSize: 14, lineHeight: 20 },
  cameraScreen: {
    flex: 1,
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 48,
    backgroundColor: "#18291f",
  },
  aim: { color: "#fff", fontSize: 16, textAlign: "center" },
  camera: { flex: 1, borderRadius: 12, overflow: "hidden" },
  closeButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#fff",
  },
  success: { color: "#234b34", fontSize: 14, lineHeight: 20 },
  problem: { color: "#a33024", fontSize: 14, lineHeight: 20 },
});
