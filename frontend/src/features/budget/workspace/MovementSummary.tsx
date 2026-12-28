import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { currentExpenseAmount } from "@/features/budget/expense-amount";
import { formatDay } from "@/features/budget/format-date";
import type { Movement } from "@/features/budget/movement-list";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { today } from "./workspace-rules";

/** One income or expense in a single line, with its corrections included. */
export function MovementSummary({
  movement,
  workspace,
}: {
  movement: Movement;
  workspace: BudgetWorkspaceState;
}) {
  const { t, i18n } = useTranslation();
  const { formatAmount } = workspace.format;
  const { categories } = workspace.data;
  const day = formatDay(movement.date, i18n.language, today());
  let title = movement.entry.description;
  let detail = t("movement.singleIncome");
  let amount = "";

  if (movement.kind === "income") {
    const corrected = workspace.movements.incomeCorrections
      .filter((item) => item.income_entry_id === movement.id)
      .reduce((total, item) => total + item.amount_delta, 0);
    title ||= detail;
    amount = `+${formatAmount.format(movement.entry.amount + corrected)}`;
  } else {
    const { entry } = movement;
    const label = entry.label?.name ?? t("movement.unclassifiedLabel");
    const category =
      categories.find((item) => item.id === entry.category_id)?.name ??
      t("movement.expense");
    title ||= label;
    detail = title === label ? category : `${category} · ${label}`;
    amount = formatAmount.format(-currentExpenseAmount(entry) || 0);
  }

  return (
    <View style={styles.movementSummary}>
      <View style={styles.entryText}>
        <Text numberOfLines={1} style={styles.entryTitle}>
          {title}
        </Text>
        <Text numberOfLines={1} style={styles.muted}>
          {title === detail ? day : `${day} · ${detail}`}
        </Text>
      </View>
      <Text
        style={[
          styles.entryAmount,
          movement.kind === "income" && styles.incomeAmount,
        ]}
      >
        {amount}
      </Text>
    </View>
  );
}
