import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { ReactNode } from "react";

export function TripButton({
  children,
  onPress,
  selected = false,
  disabled = false,
}: {
  children: ReactNode;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        selected && styles.selected,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.buttonText, selected && styles.selectedText]}>
        {children}
      </Text>
    </Pressable>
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
  page: { flex: 1, backgroundColor: "#f0f3ed" },
  content: {
    width: "100%",
    maxWidth: 920,
    alignSelf: "center",
    padding: 20,
    paddingBottom: 48,
    gap: 16,
  },
  card: {
    backgroundColor: "#fff",
    borderColor: "#d3dfd4",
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
    borderBottomColor: "#e1e8e0",
    paddingVertical: 8,
    gap: 4,
  },
  track: {
    height: 12,
    borderRadius: 8,
    backgroundColor: "#e3eae2",
    overflow: "hidden",
  },
  bar: { height: 12, borderRadius: 8, backgroundColor: "#36754f" },
});
const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#9bb6a2",
    justifyContent: "center",
  },
  selected: { backgroundColor: "#285c3c", borderColor: "#285c3c" },
  disabled: { opacity: 0.5 },
  buttonText: { color: "#285c3c", fontWeight: "600", fontSize: 15 },
  selectedText: { color: "#fff" },
  field: { gap: 5 },
  label: { color: "#253b30", fontSize: 15, fontWeight: "600" },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: "#a9bcae",
    borderRadius: 10,
    paddingHorizontal: 12,
    color: "#182e23",
    backgroundColor: "#fff",
    fontSize: 16,
  },
});
