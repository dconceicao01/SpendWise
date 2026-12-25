import { useState } from "react";
import {
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { modeColors, type ModeColors } from "@/features/modes/mode-colors";
import { InvitationQrCode } from "./InvitationQrCode";

type Status = "idle" | "copied" | "copyFailed" | "shareFailed";

/**
 * Hands over an invitation without printing its link. The link only shows up
 * when it can't be copied or shared, so that the invitation isn't lost.
 *
 * Give it the link as `key`: a new invitation must start with its code hidden.
 */
export function InvitationShare({
  link,
  colors = modeColors.budget,
}: {
  link: string;
  colors?: ModeColors;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Status>("idle");
  const [isQrVisible, setIsQrVisible] = useState(false);
  const failed = status === "copyFailed" || status === "shareFailed";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus("copied");
    } catch {
      setStatus("copyFailed");
    }
  }

  async function share() {
    try {
      await Share.share({ message: link });
      setStatus("idle");
    } catch {
      setStatus("shareFailed");
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void (Platform.OS === "web" ? copy() : share())}
          style={[styles.action, { backgroundColor: colors.strong }]}
        >
          <Text style={styles.actionText}>
            {t(
              Platform.OS === "web"
                ? "invitation.copyLink"
                : "invitation.shareLink",
            )}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setIsQrVisible((visible) => !visible)}
          style={[styles.action, { backgroundColor: colors.soft }]}
        >
          <Text style={[styles.actionText, { color: colors.strong }]}>
            {t(isQrVisible ? "invitation.hideQr" : "invitation.showQr")}
          </Text>
        </Pressable>
      </View>
      {status === "copied" ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {t("invitation.copied")}
        </Text>
      ) : null}
      {failed ? (
        <>
          <Text accessibilityRole="alert" style={styles.error}>
            {t(
              status === "copyFailed"
                ? "invitation.copyError"
                : "invitation.shareError",
            )}
          </Text>
          <Text selectable style={styles.link}>
            {link}
          </Text>
        </>
      ) : null}
      {isQrVisible ? <InvitationQrCode link={link} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingHorizontal: 16,
  },
  actionText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  notice: { color: "#285c3c", fontSize: 14, lineHeight: 20 },
  error: { color: "#a33024", fontSize: 14, lineHeight: 20 },
  link: { color: "#234b34", fontSize: 14, lineHeight: 20 },
});
