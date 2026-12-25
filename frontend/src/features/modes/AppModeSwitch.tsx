import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { TabIcon } from "@/features/budget/workspace/TabIcon";
import type { AppMode } from "./app-mode";
import { modeColors } from "./mode-colors";

const modes = [
  { mode: "budget", icon: "budgets" },
  { mode: "trips", icon: "trip" },
] as const;

export function AppModeSwitch({
  current,
  onChange,
}: {
  current: AppMode;
  onChange: (mode: AppMode) => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("modes.label")}
      style={styles.container}
    >
      {modes.map(({ mode, icon }) => {
        const isCurrent = mode === current;
        const color = isCurrent ? "#fff" : "#4d5851";
        return (
          <Pressable
            key={mode}
            accessibilityRole="radio"
            aria-checked={isCurrent}
            onPress={() => {
              if (!isCurrent) onChange(mode);
            }}
            style={[
              styles.option,
              isCurrent && { backgroundColor: modeColors[mode].strong },
            ]}
          >
            <TabIcon name={icon} color={color} size={18} />
            <Text style={[styles.label, { color }]}>{t(`modes.${mode}`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    maxWidth: 420,
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d5dcd8",
    backgroundColor: "#fff",
  },
  option: {
    minHeight: 44,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
  },
  label: { fontSize: 15, fontWeight: "700" },
});
