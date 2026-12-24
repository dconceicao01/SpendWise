import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  spendwiseApi,
  type BudgetCategory,
  type BudgetPeriod,
  type PeriodStatisticsResponse,
} from "@/lib/spendwise-api";

export function PeriodTrends({
  token,
  budgetId,
  periods,
  currentPeriodId,
  categories,
  format,
}: {
  token: string;
  budgetId: string;
  periods: BudgetPeriod[];
  currentPeriodId: string;
  categories: BudgetCategory[];
  format: Intl.NumberFormat;
}) {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<
    { period: BudgetPeriod; stats: PeriodStatisticsResponse }[]
  >([]);
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const requestId = useRef(0);
  // The parent keys this view by budget and period, so changing either remounts it.
  useEffect(() => {
    const requests = requestId;
    return () => {
      requests.current++;
    };
  }, []);

  async function load() {
    const current = periods.find((period) => period.id === currentPeriodId);
    if (!current) return;
    const history = periods
      .filter((period) => period.starts_on <= current.starts_on)
      .sort((a, b) => b.starts_on.localeCompare(a.starts_on))
      .slice(0, 6)
      .reverse();
    const id = ++requestId.current;
    setStatus("loading");
    try {
      const result = await Promise.all(
        history.map(async (period) => ({
          period,
          stats: await spendwiseApi.getPeriodStatistics(
            token,
            budgetId,
            period.id,
          ),
        })),
      );
      if (id !== requestId.current) return;
      setRows(result);
      setStatus("idle");
    } catch {
      if (id === requestId.current) setStatus("error");
    }
  }

  const values = rows.map(({ stats }) =>
    categoryId
      ? (stats.categories.find((row) => row.category_id === categoryId)
          ?.spent_amount ?? 0)
      : stats.expense,
  );
  const max = Math.max(0, ...values);
  const percent = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
    style: "percent",
  });
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {t("comparison.trends")}
      </Text>
      <Text style={styles.text}>{t("comparison.trendDescription")}</Text>
      <Pressable
        accessibilityRole="button"
        disabled={status === "loading"}
        onPress={() => void load()}
        style={styles.option}
      >
        <Text style={styles.link}>
          {status === "loading"
            ? t("common.loading")
            : t("comparison.loadTrends")}
        </Text>
      </Pressable>
      {status === "error" ? (
        <Text accessibilityRole="alert" style={styles.text}>
          {t("dashboard.loadError")}
        </Text>
      ) : null}
      {rows.length ? (
        <>
          <Text style={styles.title}>{t("comparison.trendCategory")}</Text>
          <View style={styles.options}>
            {[{ id: "", name: t("movement.expense") }, ...categories].map(
              (category) => (
                <Pressable
                  key={category.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: categoryId === category.id }}
                  style={[
                    styles.option,
                    categoryId === category.id && styles.selected,
                  ]}
                  onPress={() => setCategoryId(category.id)}
                >
                  <Text style={styles.text}>{category.name}</Text>
                </Pressable>
              ),
            )}
          </View>
          {rows.map(({ period, stats }, index) => {
            const remaining =
              stats.income > 0
                ? (stats.income - stats.expense + stats.adjustment) /
                  stats.income
                : null;
            return (
              <View key={period.id} style={styles.row}>
                <Text style={styles.text}>
                  {period.starts_on} – {period.ends_on}
                </Text>
                <Text style={styles.title}>{format.format(values[index])}</Text>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.bar,
                      { width: (max ? (values[index] / max) * 100 : 0) + "%" },
                    ]}
                  />
                </View>
                <Text style={styles.text}>
                  {t("comparison.unspentRate")}:{" "}
                  {remaining === null ? "—" : percent.format(remaining)}
                </Text>
              </View>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#f8faf7",
    borderColor: "#cfddd1",
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  title: { color: "#172d22", fontSize: 17, fontWeight: "700" },
  text: { color: "#46594d", fontSize: 14 },
  link: { color: "#285c3c", fontWeight: "700" },
  option: {
    borderWidth: 1,
    borderColor: "#cfddd1",
    borderRadius: 10,
    padding: 10,
  },
  selected: { backgroundColor: "#e1ece3", borderColor: "#43805a" },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { gap: 5, paddingVertical: 6 },
  track: {
    height: 8,
    backgroundColor: "#dce7dc",
    borderRadius: 8,
    overflow: "hidden",
  },
  bar: { height: "100%", backgroundColor: "#43805a" },
});
