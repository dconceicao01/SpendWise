import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { ReactNode } from "react";
import { modeColors } from "@/features/modes/mode-colors";
import { useTripCopy } from "./trip-copy";

const { strong, soft, border } = modeColors.trips;

export function TripButton({
  children,
  onPress,
  selected = false,
  disabled = false,
  danger = false,
}: {
  children: ReactNode;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  /** For what takes something away. */
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        danger && styles.danger,
        selected && (danger ? styles.dangerSelected : styles.selected),
        disabled && styles.disabled,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          danger && styles.dangerText,
          selected && styles.selectedText,
        ]}
      >
        {children}
      </Text>
    </Pressable>
  );
}
/** A question before something that can't be taken back with one tap. */
export function TripConfirm({
  busy,
  confirmLabel,
  danger = false,
  onCancel,
  onConfirm,
  text,
}: {
  busy: boolean;
  confirmLabel: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  text: string;
}) {
  const c = useTripCopy();
  return (
    <>
      <Text accessibilityRole="alert" style={tripStyles.text}>
        {text}
      </Text>
      <View style={tripStyles.row}>
        <TripButton
          selected
          danger={danger}
          disabled={busy}
          onPress={onConfirm}
        >
          {confirmLabel}
        </TripButton>
        <TripButton disabled={busy} onPress={onCancel}>
          {c.cancel}
        </TripButton>
      </View>
    </>
  );
}
export function TripField({
  label,
  value,
  onChange,
  placeholder,
  numeric = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  numeric?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={numeric ? "decimal-pad" : "default"}
        style={styles.input}
      />
    </View>
  );
}
export const tripStyles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f3f6fa" },
  // The same measures as the budget screens, so changing mode moves nothing.
  content: {
    width: "100%",
    maxWidth: 900,
    alignSelf: "center",
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 56,
    gap: 14,
  },
  contentCompact: { paddingHorizontal: 16, paddingTop: 18 },
  highlight: { backgroundColor: soft, borderColor: border },
  total: { fontSize: 34, fontWeight: "700", color: "#182e23" },
  tripItem: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d6e0ea",
    backgroundColor: "#fff",
  },
  tripItemText: { flex: 1, gap: 3 },
  emptyIcon: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 28,
    backgroundColor: soft,
  },
  card: {
    backgroundColor: "#fff",
    borderColor: "#d6e0ea",
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  title: { fontSize: 28, fontWeight: "700", color: "#182e23" },
  heading: { fontSize: 20, fontWeight: "700", color: "#182e23" },
  text: { fontSize: 16, color: "#253b30" },
  muted: { fontSize: 14, color: "#52675a" },
  error: { fontSize: 15, color: "#a32424" },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  line: {
    borderBottomWidth: 1,
    borderBottomColor: "#e3eaf1",
    paddingVertical: 8,
    gap: 4,
  },
  track: {
    height: 12,
    borderRadius: 8,
    backgroundColor: "#e1e9f1",
    overflow: "hidden",
  },
  bar: { height: 12, borderRadius: 8, backgroundColor: strong },
});
const styles = StyleSheet.create({
  button: {
    alignSelf: "flex-start",
    minHeight: 44,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#96b3cc",
    justifyContent: "center",
  },
  selected: { backgroundColor: strong, borderColor: strong },
  danger: { borderColor: "#d9a3a3" },
  dangerSelected: { backgroundColor: "#a32424", borderColor: "#a32424" },
  dangerText: { color: "#a32424" },
  disabled: { opacity: 0.5 },
  buttonText: { color: strong, fontWeight: "600", fontSize: 15 },
  selectedText: { color: "#fff" },
  field: { gap: 5 },
  label: { color: "#253b30", fontSize: 15, fontWeight: "600" },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: "#a9b8c6",
    borderRadius: 10,
    paddingHorizontal: 12,
    color: "#182e23",
    backgroundColor: "#fff",
    fontSize: 16,
  },
});
