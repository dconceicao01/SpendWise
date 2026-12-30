import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { styles } from "@/features/budget/workspace/styles";
import { formatMoney } from "@/features/debts/debt-rules";
import { effectOnBudget, splitWaiting } from "./bank-rules";
import { useBankOverview } from "./bank-store";
import { bankStyles } from "./bank-styles";

/** The way from Home to what the bank reported. Nothing when nothing waits. */
export function WaitingCard({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  const transactions = useBankOverview()?.transactions ?? [];
  if (!transactions.length) return null;
  const { ready, needsYou } = splitWaiting(transactions);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={[bankStyles.card, bankStyles.waitingCard]}
    >
      <View style={bankStyles.heading}>
        <View style={bankStyles.rowText}>
          <Text style={bankStyles.waitingTitle}>
            {t("bank.waiting", { count: transactions.length })}
          </Text>
          <Text style={styles.muted}>
            {[
              ...(ready.length
                ? [t("bank.readyCount", { count: ready.length })]
                : []),
              ...(needsYou.length
                ? [t("bank.needsCount", { count: needsYou.length })]
                : []),
            ].join(" · ")}
          </Text>
        </View>
        <Text aria-hidden style={bankStyles.arrow}>
          ›
        </Text>
      </View>
    </Pressable>
  );
}

/** What will be left once the waiting transactions of this budget count. */
export function LeftAfterConfirming({
  budgetId,
  currency,
  left,
  period,
}: {
  budgetId: string;
  currency: string;
  left: number;
  period: { starts_on: string; ends_on: string };
}) {
  const { t, i18n } = useTranslation();
  const transactions = useBankOverview()?.transactions ?? [];
  const effect = effectOnBudget(transactions, budgetId, period);
  if (!effect) return null;
  return (
    <>
      <View style={bankStyles.divider} />
      <Text style={bankStyles.afterConfirming}>
        {t("bank.afterConfirming", {
          amount: formatMoney(
            Math.round((left + effect) * 100) / 100,
            currency,
            i18n.language,
          ),
        })}
      </Text>
    </>
  );
}
