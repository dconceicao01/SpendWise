import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  spendwiseApi,
  type BudgetPeriod,
  type SavingsReservation,
} from "@/lib/spendwise-api";
import { formatSavingsDate } from "./SavingsGoalCard";

export function SavingsGoalHistory({
  accessToken,
  budgetId,
  goalId,
  periods,
  formatAmount,
}: {
  accessToken: string;
  budgetId: string;
  goalId: string;
  periods: BudgetPeriod[];
  formatAmount: Intl.NumberFormat;
}) {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<SavingsReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void spendwiseApi
      .listSavingsGoalReservations(accessToken, budgetId, goalId)
      .then((result) => {
        if (cancelled) return;
        setRows(result);
        setMore(result.length === 20);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, budgetId, goalId, attempt]);

  async function loadMore() {
    setLoading(true);
    try {
      const result = await spendwiseApi.listSavingsGoalReservations(
        accessToken,
        budgetId,
        goalId,
        rows.length,
      );
      setRows((current) => [...current, ...result]);
      setMore(result.length === 20);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View>
      <Text>{t("savings.historyTitle")}</Text>
      {rows.map((row) => {
        const period = periods.find((item) => item.id === row.period_id);
        return (
          <View
            key={row.id}
            style={{
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderColor: "#cfddd1",
            }}
          >
            <Text style={{ fontWeight: "700" }}>
              {formatAmount.format(row.amount)}
            </Text>
            <Text>
              {row.reservation_type === "AUTOMATIC"
                ? t("savings.automaticReservation")
                : t("savings.manualReservation")}
            </Text>
            <Text>
              {period
                ? formatSavingsDate(period.starts_on, i18n.language) +
                  " – " +
                  formatSavingsDate(period.ends_on, i18n.language)
                : formatSavingsDate(row.created_at, i18n.language)}
            </Text>
          </View>
        );
      })}
      {loading ? <Text>{t("common.loading")}</Text> : null}
      {failed ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (rows.length) void loadMore();
            else {
              setLoading(true);
              setAttempt((n) => n + 1);
            }
          }}
        >
          <Text style={{ color: "#285c3c" }}>{t("common.retry")}</Text>
        </Pressable>
      ) : null}
      {!loading && !failed && !rows.length ? (
        <Text>{t("savings.noHistory")}</Text>
      ) : null}
      {more && !loading && !failed ? (
        <Pressable accessibilityRole="button" onPress={() => void loadMore()}>
          <Text style={{ color: "#285c3c" }}>{t("common.loadMore")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
