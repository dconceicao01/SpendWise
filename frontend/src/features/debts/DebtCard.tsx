import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  ArchiveActionButton,
  CancelActionButton,
  FieldError,
  SecondaryActionButton,
} from "@/features/budget/workspace/WorkspaceUi";
import { styles } from "@/features/budget/workspace/styles";
import { today } from "@/features/budget/workspace/workspace-rules";
import { spendwiseApi, type Debt } from "@/lib/spendwise-api";
import { DebtForm } from "./DebtForm";
import { PaymentForm } from "./PaymentForm";
import {
  formatDate,
  formatMoney,
  hasJointPayment,
  isOverdue,
} from "./debt-rules";
import type { Debts } from "./useDebts";

export type OpenPanel = {
  debtId: string;
  panel: "edit" | "payment" | "delete";
} | null;

export function DebtCard({
  debt,
  debts,
  open,
  onOpen,
}: {
  debt: Debt;
  debts: Debts;
  open: OpenPanel;
  onOpen: (panel: OpenPanel) => void;
}) {
  const { t, i18n } = useTranslation();
  const panel = open?.debtId === debt.id ? open.panel : null;
  const close = () => onOpen(null);
  const show = (next: "edit" | "payment" | "delete") =>
    onOpen({ debtId: debt.id, panel: next });
  const money = (amount: number) =>
    formatMoney(amount, debt.currency_code, i18n.language);
  const date = (value: string) => formatDate(value, i18n.language);

  if (panel === "edit")
    return (
      <DebtForm
        debt={debt}
        defaultCurrency={debt.currency_code}
        error={debts.error}
        isSaving={debts.isSaving}
        people={debts.list?.people ?? []}
        onCancel={close}
        onSave={(input) =>
          void debts
            .change((token) => spendwiseApi.updateDebt(token, debt.id, input))
            .then((saved) => saved && close())
        }
      />
    );

  return (
    <View style={styles.card}>
      <View style={styles.statisticsHeading}>
        <View style={styles.entryText}>
          <Text style={styles.sectionTitle}>
            {t(
              debt.direction === "OWED_TO_ME"
                ? "debts.owesYou"
                : "debts.youOwe",
            )}
          </Text>
          <Text style={styles.muted}>{date(debt.incurred_on)}</Text>
        </View>
        <Text style={styles.sectionTitle}>
          {money(debt.remaining || debt.amount)}
        </Text>
      </View>
      {debt.remaining && debt.remaining !== debt.amount ? (
        <Text style={styles.muted}>
          {t("debts.leftOf", { amount: money(debt.amount) })}
        </Text>
      ) : null}
      {debt.due_on && debt.remaining ? (
        <Text style={isOverdue(debt, today()) ? styles.error : styles.muted}>
          {t(isOverdue(debt, today()) ? "debts.overdue" : "debts.dueOn", {
            date: date(debt.due_on),
          })}
        </Text>
      ) : null}
      {debt.note ? <Text style={styles.muted}>{debt.note}</Text> : null}
      {debt.payments.map((payment) => (
        <View key={payment.id} style={styles.entry}>
          <Text style={[styles.muted, styles.entryText]}>
            {t(payment.joint_id ? "debts.jointPaymentOn" : "debts.paymentOn", {
              date: date(payment.paid_on),
            })}
          </Text>
          <Text style={styles.entryAmount}>{money(payment.amount)}</Text>
          {payment.joint_id ? null : (
            <Pressable
              accessibilityLabel={t("debts.removePaymentLabel", {
                amount: money(payment.amount),
                date: date(payment.paid_on),
              })}
              accessibilityRole="button"
              disabled={debts.isSaving}
              hitSlop={12}
              onPress={() =>
                void debts.change((token) =>
                  spendwiseApi.deleteDebtPayment(token, debt.id, payment.id),
                )
              }
            >
              <Text style={styles.link}>{t("debts.remove")}</Text>
            </Pressable>
          )}
        </View>
      ))}
      {panel === "payment" ? (
        <PaymentForm
          currency={debt.currency_code}
          debts={debts}
          isReceiving={debt.direction === "OWED_TO_ME"}
          name={debt.person_name}
          remaining={debt.remaining}
          onClose={close}
          onSave={(token, payment) =>
            spendwiseApi.recordDebtPayment(token, debt.id, payment)
          }
        />
      ) : panel === "delete" && hasJointPayment(debt) ? (
        <View style={styles.archiveConfirmation}>
          <Text style={styles.label}>{t("debts.jointDelete")}</Text>
          <CancelActionButton label={t("common.cancel")} onPress={close} />
        </View>
      ) : panel === "delete" ? (
        <View style={styles.archiveConfirmation}>
          <Text style={styles.label}>
            {t("debts.deleteConfirm", { name: debt.person_name })}
          </Text>
          <FieldError message={debts.error} />
          <View style={styles.rowWrap}>
            <ArchiveActionButton
              disabled={debts.isSaving}
              label={t("debts.delete")}
              onPress={() =>
                void debts
                  .change((token) => spendwiseApi.deleteDebt(token, debt.id))
                  .then((deleted) => deleted && close())
              }
            />
            <CancelActionButton label={t("common.cancel")} onPress={close} />
          </View>
        </View>
      ) : (
        <View style={styles.rowWrap}>
          {debt.remaining ? (
            <SecondaryActionButton
              label={t("debts.recordPayment")}
              onPress={() => show("payment")}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => show("edit")}
            style={styles.headerCreateButton}
          >
            <Text style={styles.link}>{t("debts.edit")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => show("delete")}
            style={styles.headerCreateButton}
          >
            <Text style={styles.link}>{t("debts.delete")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
