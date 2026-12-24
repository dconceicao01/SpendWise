import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { styles } from "./styles";

export function DashboardCard({
  label,
  value,
  recent,
  empty,
  format,
  compact = false,
  onPress,
}: {
  label: string;
  value: string;
  recent: { label: string; date: string; amount: number }[];
  empty: string;
  format: Intl.NumberFormat;
  compact?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.summaryItem, compact && styles.summaryItemCompact]}
    >
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
      {recent.length ? (
        <View style={styles.cardRecentList}>
          {recent.map((item, index) => (
            <View key={`${item.date}-${index}`} style={styles.cardRecentItem}>
              <View style={styles.cardRecentText}>
                <Text numberOfLines={1} style={styles.cardRecentLabel}>
                  {item.label}
                </Text>
                <Text style={styles.cardRecentDate}>{item.date}</Text>
              </View>
              <Text style={styles.cardRecentAmount}>
                {format.format(item.amount)}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.cardHint}>{empty}</Text>
      )}
      <Text style={styles.link}>{t("dashboard.openDetails")}</Text>
    </Pressable>
  );
}

export function DashboardShortcut({
  title,
  description,
  action,
  onPress,
}: {
  title: string;
  description: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}. ${action}`}
      onPress={onPress}
      style={styles.dashboardShortcut}
    >
      <Text style={styles.dashboardShortcutTitle}>{title}</Text>
      <Text style={styles.cardHint}>{description}</Text>
      <Text style={styles.link}>{action} ›</Text>
    </Pressable>
  );
}
