import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  spendwiseApi,
  type BudgetCategory,
  type BudgetPeriod,
} from "@/lib/spendwise-api";
import { comparePeriods } from "./period-comparison";

export function PeriodComparison({
  token,
  budgetId,
  currentPeriodId,
  periods,
  categories,
  format,
}: {
  token: string;
  budgetId: string;
  currentPeriodId: string;
  periods: BudgetPeriod[];
  categories: BudgetCategory[];
  format: Intl.NumberFormat;
}) {
  const { t, i18n } = useTranslation();
  const candidates = periods
    .filter((period) => period.id !== currentPeriodId)
    .sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  const [referenceId, setReferenceId] = useState("");
  const [visible, setVisible] = useState(4);
  const [result, setResult] = useState<ReturnType<
    typeof comparePeriods
  > | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const requestId = useRef(0);
  useEffect(() => {
    requestId.current++;
    setResult(null);
    setStatus("idle");
    setReferenceId("");
    return () => {
      requestId.current++;
    };
  }, [budgetId, currentPeriodId]);

  async function compare() {
    if (!referenceId || !currentPeriodId || referenceId === currentPeriodId)
      return;
    const id = ++requestId.current;
    setStatus("loading");
    setResult(null);
    try {
      const [current, previous] = await Promise.all([
        spendwiseApi.getPeriodStatistics(token, budgetId, currentPeriodId),
        spendwiseApi.getPeriodStatistics(token, budgetId, referenceId),
      ]);
      if (id !== requestId.current) return;
      setResult(comparePeriods(current, previous, categories));
      setStatus("idle");
    } catch {
      if (id === requestId.current) setStatus("error");
    }
  }

  const signed = (amount: number) =>
    (amount > 0 ? "+" : "") + format.format(amount);
  const percent = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {t("comparison.title")}
      </Text>
      <Text style={styles.text}>{t("comparison.description")}</Text>
      {candidates.length === 0 ? (
        <Text style={styles.text}>{t("comparison.empty")}</Text>
      ) : (
        <>
          <Text style={styles.text}>{t("comparison.reference")}</Text>
          {candidates.slice(0, visible).map((period) => (
            <Pressable
              key={period.id}
              accessibilityRole="button"
              accessibilityState={{ selected: referenceId === period.id }}
              style={[
                styles.option,
                referenceId === period.id && styles.selected,
              ]}
              onPress={() => {
                requestId.current++;
                setReferenceId(period.id);
                setResult(null);
                setStatus("idle");
              }}
            >
              <Text style={styles.text}>
                {period.starts_on} – {period.ends_on}
              </Text>
            </Pressable>
          ))}
          {visible < candidates.length ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setVisible((n) => n + 4)}
            >
              <Text style={styles.link}>{t("comparison.more")}</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{
              disabled: !referenceId || status === "loading",
            }}
            disabled={!referenceId || status === "loading"}
            style={styles.option}
            onPress={() => void compare()}
          >
            <Text style={styles.link}>
              {status === "loading"
                ? t("common.loading")
                : t("comparison.compare")}
            </Text>
          </Pressable>
        </>
      )}
      {status === "error" ? (
        <Text accessibilityRole="alert" style={styles.text}>
          {t("dashboard.loadError")}
        </Text>
      ) : null}
      {result ? (
        <View style={styles.results}>
          <Text style={styles.text}>
            {t("comparison.income")}: {signed(result.incomeDelta)}
          </Text>
          <Text style={styles.text}>
            {t("comparison.expense")}: {signed(result.expenseDelta)}
          </Text>
          <Text style={styles.text}>
            {t("comparison.remaining")}: {signed(result.remainingDelta)}
          </Text>
          <Text style={styles.text}>
            {t("comparison.rate")}:{" "}
            {result.rateDelta === null
              ? "—"
              : (result.rateDelta > 0 ? "+" : "") +
                percent.format(result.rateDelta) +
                " pp"}
          </Text>
          <Text style={styles.title}>{t("comparison.categories")}</Text>
          {result.categories.length === 0 ? (
            <Text style={styles.text}>{t("comparison.noExpenses")}</Text>
          ) : null}
          {result.categories.map((row) => {
            const max = Math.max(row.currentAmount, row.previousAmount);
            return (
              <View key={row.category.id} style={styles.results}>
                <Text style={styles.title}>
                  {row.category.name} · {signed(row.delta)}
                </Text>
                <Text style={styles.text}>
                  {t("comparison.current")}: {format.format(row.currentAmount)}
                </Text>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.bar,
                      {
                        width:
                          (max ? (row.currentAmount / max) * 100 : 0) + "%",
                      },
                    ]}
                  />
                </View>
                <Text style={styles.text}>
                  {t("comparison.referenceShort")}:{" "}
                  {format.format(row.previousAmount)}
                </Text>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.bar,
                      styles.previous,
                      {
                        width:
                          (max ? (row.previousAmount / max) * 100 : 0) + "%",
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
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
  option: {
    borderWidth: 1,
    borderColor: "#cfddd1",
    borderRadius: 10,
    padding: 12,
  },
  selected: { backgroundColor: "#e1ece3", borderColor: "#43805a" },
  link: { color: "#285c3c", fontWeight: "700" },
  results: { gap: 6 },
  track: {
    height: 8,
    backgroundColor: "#dce7dc",
    borderRadius: 8,
    overflow: "hidden",
  },
  bar: { height: "100%", backgroundColor: "#43805a" },
  previous: { backgroundColor: "#9aab87" },
});
