import { Text, type TextStyle } from "react-native";
import { useTranslation } from "react-i18next";
import type { Debt } from "@/lib/spendwise-api";
import { formatMoney, personBalances, type Balance } from "./debt-rules";

/** Says who owes what, such as "Owes you €30.00". */
export function useBalanceText() {
  const { t, i18n } = useTranslation();
  return ({ amount, currency }: Balance) =>
    amount
      ? t(amount > 0 ? "debts.owesYouAmount" : "debts.youOweAmount", {
          amount: formatMoney(Math.abs(amount), currency, i18n.language),
        })
      : t("debts.evenIn", { currency });
}

/** One line for each currency in which a person has unpaid debts. */
export function BalanceLines({
  debts,
  style,
}: {
  debts: Debt[];
  style: TextStyle;
}) {
  const { t } = useTranslation();
  const balanceText = useBalanceText();
  const balances = personBalances(debts);
  if (!balances.length)
    return (
      <Text style={style}>
        {t(debts.length ? "debts.settled" : "debts.noDebts")}
      </Text>
    );
  return balances.map((balance) => (
    <Text key={balance.currency} style={style}>
      {balanceText(balance)}
    </Text>
  ));
}
