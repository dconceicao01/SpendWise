import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import createQrCode from "qrcode-generator";

// Scanners need four empty modules around the code.
const QUIET_ZONE = 4;

function qrPath(value: string) {
  const code = createQrCode(0, "M");
  code.addData(value);
  code.make();
  const count = code.getModuleCount();
  let path = "";
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      if (code.isDark(row, column)) {
        path += `M${column + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
      }
    }
  }
  return { path, size: count + QUIET_ZONE * 2 };
}

/** The invitation link as a QR code, drawn on the device. */
export function InvitationQrCode({ link }: { link: string }) {
  const { t } = useTranslation();
  const { path, size } = useMemo(() => qrPath(link), [link]);
  return (
    <View style={styles.container}>
      <View
        accessible
        accessibilityLabel={t("invitation.qrLabel")}
        accessibilityRole="image"
        style={styles.code}
      >
        <Svg height="100%" viewBox={`0 0 ${size} ${size}`} width="100%">
          <Path d={path} fill="#000" />
        </Svg>
      </View>
      <Text style={styles.hint}>{t("invitation.qrHint")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", gap: 8 },
  code: {
    width: "100%",
    maxWidth: 260,
    aspectRatio: 1,
    backgroundColor: "#fff",
    borderRadius: 10,
    overflow: "hidden",
  },
  hint: {
    color: "#4c5d52",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
});
