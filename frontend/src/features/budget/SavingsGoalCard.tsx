import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { SavingsGoal } from "@/lib/spendwise-api";
import { nextCalendarDate, savingsProgressPercent } from "./savings-progress";

export function formatSavingsDate(date: string, language: string) {
  return new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date.slice(0, 10) + "T12:00:00Z"));
}

export function SavingsGoalCard({
  goal,
  confirmed,
  estimate,
  periodEnd,
  formatAmount,
  onPress,
}: {
  goal: SavingsGoal;
  confirmed: number;
  estimate: number | null;
  periodEnd?: string;
  formatAmount: Intl.NumberFormat;
  onPress?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const progress = savingsProgressPercent(confirmed, goal.target_amount);
  const percent = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 2,
  });
  const pendingConfiguration =
    goal.configuration_effective_on != null &&
    goal.configuration_effective_on > new Date().toISOString().slice(0, 10);
  const content = (
    <>
      <Text style={styles.title}>{goal.name}</Text>
      <Text style={styles.text}>
        {goal.target_amount === null
          ? t("savings.confirmedOpen", {
              amount: formatAmount.format(confirmed),
            })
          : t("savings.confirmedTarget", {
              amount: formatAmount.format(confirmed),
              target: formatAmount.format(goal.target_amount),
            })}
      </Text>
      {progress !== null ? (
        <View>
          <View
            style={styles.track}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progress) }}
          >
            <View
              style={[styles.fill, { width: (progress + "%") as `${number}%` }]}
            />
          </View>
          <Text style={styles.text}>
            {t("savings.progressPercent", {
              percent: percent.format(progress),
            })}
          </Text>
        </View>
      ) : null}
      {goal.automatic_percentage !== null ? (
        <Text style={styles.text}>
          {t("savings.automaticPercentage", {
            percent: percent.format(goal.automatic_percentage),
          })}
        </Text>
      ) : null}
      {pendingConfiguration && goal.configuration_effective_on ? (
        <Text style={styles.text}>
          {t("savings.configurationPending", {
            date: formatSavingsDate(
              goal.configuration_effective_on,
              i18n.language,
            ),
          })}
        </Text>
      ) : null}
      {estimate !== null && !pendingConfiguration ? (
        <Text style={styles.estimate}>
          {t("savings.periodEstimate", {
            amount: formatAmount.format(estimate),
          })}
        </Text>
      ) : null}
      {periodEnd && goal.automatic_percentage !== null ? (
        <Text style={styles.text}>
          {t("savings.nextConsolidation", {
            date: formatSavingsDate(nextCalendarDate(periodEnd), i18n.language),
          })}
        </Text>
      ) : null}
      {onPress ? (
        <Text style={styles.link}>{t("savings.goalDetails")} ›</Text>
      ) : null}
    </>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.card}>
      {content}
    </Pressable>
  ) : (
    <View style={styles.card}>{content}</View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#f8faf7",
    borderColor: "#cfddd1",
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 8,
    flexGrow: 1,
    flexBasis: 240,
  },
  title: { color: "#172d22", fontSize: 18, fontWeight: "700" },
  text: { color: "#46594d", fontSize: 14 },
  estimate: { color: "#285c3c", fontSize: 15, fontWeight: "600" },
  track: {
    height: 8,
    borderRadius: 8,
    backgroundColor: "#dce7dc",
    overflow: "hidden",
    marginVertical: 5,
  },
  fill: { height: "100%", backgroundColor: "#43805a" },
  link: { color: "#285c3c", fontWeight: "700" },
});
