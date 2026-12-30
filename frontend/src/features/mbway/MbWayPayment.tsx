import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { modeColors, type ModeColors } from "@/features/modes/mode-colors";
import { canOpenMbWay, openMbWay } from "./mbway-app";
import { mbWayAmount, typedAmount } from "./mbway-transfers";

type Notice = "mbway.copied" | "mbway.copyError" | "mbway.openError";

/**
 * Copies what is owed and opens MB WAY, where the person chooses who to pay or
 * who to ask for the money. SpendWise can't know if it was paid, so it asks
 * before recording anything. A request can take days: leaving or "Not yet"
 * drops the question, and the payment is then recorded like any other.
 *
 * Give it the amount as `key`: another amount has to be copied again.
 */
export function MbWayPayment({
  amount: owed,
  colors = modeColors.budget,
  currency,
  disabled,
  isRequest = false,
  name,
  onPaid,
}: {
  amount: number;
  colors?: ModeColors;
  currency: string;
  disabled: boolean;
  /** The money is owed to the person, who asks for it. */
  isRequest?: boolean;
  name: string;
  onPaid: (amount: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const [notice, setNotice] = useState<Notice | null>(null);
  const amount = mbWayAmount(owed, currency);
  if (!amount || !canOpenMbWay()) return null;

  const money = new Intl.NumberFormat(i18n.language, {
    style: "currency",
    currency,
  }).format(amount);

  async function start() {
    let next: Notice = "mbway.copied";
    try {
      const copied = await Clipboard.setStringAsync(
        typedAmount(amount, i18n.language),
      );
      if (!copied) next = "mbway.copyError";
    } catch {
      next = "mbway.copyError";
    }
    try {
      await openMbWay();
    } catch {
      next = "mbway.openError";
    }
    setNotice(next);
  }

  const button = (label: string, onPress: () => void, isMain = true) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        { backgroundColor: isMain ? colors.strong : colors.soft },
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.buttonText, !isMain && { color: colors.strong }]}>
        {label}
      </Text>
    </Pressable>
  );

  if (!notice)
    return (
      <View style={styles.row}>
        {button(
          t(isRequest ? "mbway.request" : "mbway.open"),
          () => void start(),
        )}
      </View>
    );
  return (
    <View style={styles.container}>
      <Text accessibilityLiveRegion="polite" style={styles.text}>
        {t(notice, { amount: money })}
      </Text>
      <Text style={styles.question}>
        {t(isRequest ? "mbway.received" : "mbway.paid", {
          amount: money,
          name,
        })}
      </Text>
      <View style={styles.row}>
        {button(t("mbway.yes"), () => {
          setNotice(null);
          onPaid(amount);
        })}
        {button(t("mbway.notYet"), () => setNotice(null), false)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingHorizontal: 16,
  },
  disabled: { opacity: 0.5 },
  buttonText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  text: { color: "#52675a", fontSize: 14, lineHeight: 20 },
  question: { color: "#182e23", fontSize: 15, fontWeight: "600" },
});
