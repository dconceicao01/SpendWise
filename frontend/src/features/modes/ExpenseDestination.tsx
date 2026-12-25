import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { TabIcon } from "@/features/budget/workspace/TabIcon";
import type { AppMode } from "./app-mode";
import { modeColors } from "./mode-colors";

/** Says which budget or trip the expense being written will be added to. */
export function ExpenseDestination({
  mode,
  name,
}: {
  mode: AppMode;
  name: string;
}) {
  const { t } = useTranslation();
  const { strong, soft, border } = modeColors[mode];
  return (
    <View
      style={[styles.container, { backgroundColor: soft, borderColor: border }]}
    >
      <TabIcon
        name={mode === "trips" ? "trip" : "budgets"}
        color={strong}
        size={20}
      />
      <Text style={[styles.text, { color: strong }]}>
        {t(mode === "trips" ? "modes.goesToTrip" : "modes.goesToBudget", {
          name,
        })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  text: { flex: 1, fontSize: 15, fontWeight: "700" },
});
