import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  ActionButton,
  ArchiveActionButton,
  CancelActionButton,
  FieldError,
  SecondaryActionButton,
} from "@/features/budget/workspace/WorkspaceUi";
import { styles } from "@/features/budget/workspace/styles";
import { today } from "@/features/budget/workspace/workspace-rules";
import { useAndroidBack } from "@/lib/use-android-back";
import {
  spendwiseApi,
  type Debt,
  type DebtList,
  type DebtPerson,
} from "@/lib/spendwise-api";
import { useBalanceText } from "./BalanceLines";
import { DebtCard, type OpenPanel } from "./DebtCard";
import { DebtForm } from "./DebtForm";
import { DebtsScreen } from "./DebtsScreen";
import { PaymentForm } from "./PaymentForm";
import { PersonForm } from "./PersonForm";
import {
  formatDate,
  formatMoney,
  jointPayments,
  personBalances,
  type Balance,
} from "./debt-rules";
import type { Debts } from "./useDebts";

const pageSize = 20;

const goToPeople = () =>
  router.canGoBack() ? router.back() : router.replace("/debts");

export function PersonWorkspace() {
  const { t } = useTranslation();
  const { personId } = useLocalSearchParams<{ personId: string }>();
  return (
    <DebtsScreen backLabel={t("debts.backToPeople")} onBack={goToPeople}>
      {(list, debts) => {
        const person = list.people.find(({ id }) => id === personId);
        return person ? (
          <PersonDebts debts={debts} list={list} person={person} />
        ) : (
          <Text style={styles.muted}>{t("debts.personMissing")}</Text>
        );
      }}
    </DebtsScreen>
  );
}

/** Only one form is open at a time, here or in one of the debts. */
type PersonPanel = "debt" | "rename" | "delete" | { payment: string } | null;

function PersonDebts({
  debts,
  list,
  person,
}: {
  debts: Debts;
  list: DebtList;
  person: DebtPerson;
}) {
  const { t } = useTranslation();
  const [panel, setPanel] = useState<PersonPanel>(null);
  const [openDebt, setOpenDebt] = useState<OpenPanel>(null);
  const [showPaid, setShowPaid] = useState(false);
  const show = (next: PersonPanel, debt: OpenPanel = null) => {
    debts.clearError();
    setPanel(next);
    setOpenDebt(debt);
  };
  const close = () => show(null);

  // Closes an open form first; otherwise the system goes back to the people.
  useAndroidBack(() => {
    if (!panel && !openDebt) return false;
    close();
    return true;
  });

  const own = list.debts.filter((debt) => debt.person_id === person.id);
  const unpaid = own.filter((debt) => debt.remaining > 0);
  const paid = own.filter((debt) => debt.remaining <= 0);
  const openPanel = (next: OpenPanel) => show(null, next);

  return (
    <>
      <View style={styles.detailHeader}>
        <Text accessibilityRole="header" style={styles.brand}>
          {person.name}
        </Text>
      </View>
      {unpaid.length ? (
        personBalances(own).map((balance) => (
          <BalanceCard
            key={balance.currency}
            balance={balance}
            debts={debts}
            isPaying={
              typeof panel === "object" && panel?.payment === balance.currency
            }
            person={person}
            onClose={close}
            onPay={() => show({ payment: balance.currency })}
          />
        ))
      ) : (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            {t(own.length ? "debts.settled" : "debts.noDebts")}
          </Text>
        </View>
      )}
      {panel === "debt" ? (
        <DebtForm
          defaultCurrency={debts.currency}
          error={debts.error}
          isSaving={debts.isSaving}
          people={list.people}
          person={person}
          onCancel={close}
          onSave={(input) =>
            void debts
              .change((token) => spendwiseApi.createDebt(token, input))
              .then((saved) => saved && close())
          }
        />
      ) : (
        <ActionButton label={t("debts.add")} onPress={() => show("debt")} />
      )}
      {!panel && !openDebt && debts.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {debts.error}
        </Text>
      ) : null}
      <DebtCards
        debts={debts}
        items={unpaid}
        open={openDebt}
        onOpen={openPanel}
      />
      <JointPayments debts={debts} own={own} />
      {paid.length ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showPaid }}
            onPress={() => setShowPaid((current) => !current)}
            style={styles.disclaimerToggle}
          >
            <Text style={styles.sectionTitle}>
              {t("debts.paidTitle", { total: paid.length })}
            </Text>
            <Text style={styles.link}>
              {t(showPaid ? "debts.hide" : "debts.show")}
            </Text>
          </Pressable>
          {showPaid ? (
            <DebtCards
              debts={debts}
              items={paid}
              open={openDebt}
              onOpen={openPanel}
            />
          ) : null}
        </>
      ) : null}
      {panel === "rename" ? (
        <PersonForm
          debts={debts}
          people={list.people}
          person={person}
          onClose={close}
          onSave={(token, name) =>
            spendwiseApi.renameDebtPerson(token, person.id, name)
          }
        />
      ) : panel === "delete" ? (
        <View style={styles.archiveConfirmation}>
          <Text style={styles.label}>
            {t("debts.deletePersonConfirm", { name: person.name })}
          </Text>
          <FieldError message={debts.error} />
          <View style={styles.rowWrap}>
            <ArchiveActionButton
              disabled={debts.isSaving}
              label={t("debts.delete")}
              onPress={() =>
                void debts
                  .change((token) =>
                    spendwiseApi.deleteDebtPerson(token, person.id),
                  )
                  .then((deleted) => deleted && goToPeople())
              }
            />
            <CancelActionButton label={t("common.cancel")} onPress={close} />
          </View>
        </View>
      ) : (
        <View style={styles.rowWrap}>
          <Pressable
            accessibilityRole="button"
            onPress={() => show("rename")}
            style={styles.headerCreateButton}
          >
            <Text style={styles.link}>{t("debts.renamePerson")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => show("delete")}
            style={styles.headerCreateButton}
          >
            <Text style={styles.link}>{t("debts.deletePerson")}</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

function BalanceCard({
  balance,
  debts,
  isPaying,
  person,
  onClose,
  onPay,
}: {
  balance: Balance;
  debts: Debts;
  isPaying: boolean;
  person: DebtPerson;
  onClose: () => void;
  onPay: () => void;
}) {
  const { t } = useTranslation();
  const balanceText = useBalanceText();
  const pay = (token: string, payment: { amount: number; paid_on: string }) =>
    spendwiseApi.recordDebtPersonPayment(token, person.id, {
      direction: balance.amount < 0 ? "I_OWE" : "OWED_TO_ME",
      currency_code: balance.currency,
      ...payment,
    });
  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{balanceText(balance)}</Text>
      {!balance.amount ? (
        <>
          <Text style={styles.muted}>{t("debts.evenHint")}</Text>
          <SecondaryActionButton
            label={t("debts.closeEven")}
            onPress={() => {
              if (!debts.isSaving)
                void debts.change((token) =>
                  pay(token, { amount: 0, paid_on: today() }),
                );
            }}
          />
        </>
      ) : isPaying ? (
        <>
          <Text style={styles.muted}>{t("debts.payAllHint")}</Text>
          <PaymentForm
            currency={balance.currency}
            debts={debts}
            remaining={Math.abs(balance.amount)}
            onClose={onClose}
            onSave={pay}
          />
        </>
      ) : (
        <SecondaryActionButton label={t("debts.settleUp")} onPress={onPay} />
      )}
    </View>
  );
}

function JointPayments({ debts, own }: { debts: Debts; own: Debt[] }) {
  const { t, i18n } = useTranslation();
  const payments = jointPayments(own);
  if (!payments.length) return null;
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {t("debts.jointTitle")}
      </Text>
      {payments.map((payment) => {
        const amount = formatMoney(
          payment.amount,
          payment.currency,
          i18n.language,
        );
        const date = formatDate(payment.paidOn, i18n.language);
        return (
          <View key={payment.id} style={styles.entry}>
            <Text style={[styles.muted, styles.entryText]}>
              {t(payment.amount ? "debts.paymentOn" : "debts.evenOn", { date })}
            </Text>
            <Text style={styles.entryAmount}>{amount}</Text>
            <Pressable
              accessibilityLabel={t("debts.removePaymentLabel", {
                amount,
                date,
              })}
              accessibilityRole="button"
              disabled={debts.isSaving}
              hitSlop={12}
              onPress={() =>
                void debts.change((token) =>
                  spendwiseApi.deleteDebtPayment(
                    token,
                    payment.part.debtId,
                    payment.part.paymentId,
                  ),
                )
              }
            >
              <Text style={styles.link}>{t("debts.remove")}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

function DebtCards({
  debts,
  items,
  open,
  onOpen,
}: {
  debts: Debts;
  items: Debt[];
  open: OpenPanel;
  onOpen: (panel: OpenPanel) => void;
}) {
  const { t } = useTranslation();
  const [limit, setLimit] = useState(pageSize);
  return (
    <>
      {items.slice(0, limit).map((debt) => (
        <DebtCard
          key={debt.id}
          debt={debt}
          debts={debts}
          open={open}
          onOpen={onOpen}
        />
      ))}
      {items.length > limit ? (
        <SecondaryActionButton
          label={t("common.loadMore")}
          onPress={() => setLimit((current) => current + pageSize)}
        />
      ) : null}
    </>
  );
}
