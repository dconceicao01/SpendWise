import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  ActionButton,
  InlineLoadFailure,
  SecondaryActionButton,
} from "@/features/budget/workspace/WorkspaceUi";
import { styles } from "@/features/budget/workspace/styles";
import { useWorkspaceLayout } from "@/features/budget/workspace/useWorkspaceLayout";
import { today } from "@/features/budget/workspace/workspace-rules";
import {
  spendwiseApi,
  type Debt,
  type DebtDirection,
  type DebtList,
  type DebtPerson,
} from "@/lib/spendwise-api";
import { BalanceLines } from "./BalanceLines";
import { DebtForm } from "./DebtForm";
import { PersonDebts } from "./PersonDebts";
import { PersonForm } from "./PersonForm";
import {
  debtsByPerson,
  formatMoney,
  isOverdue,
  totalsByCurrency,
} from "./debt-rules";
import { useCloseForm, type RegisterCloseForm } from "./useCloseForm";
import { useDebts, type Debts } from "./useDebts";

const pageSize = 20;

type Props = {
  accessToken: string;
  /** Empty while the list of people is on screen. */
  personId: string;
  onOpenPerson: (personId: string) => void;
  /** Receives how to close the open form, for Android's back button. */
  registerCloseForm: RegisterCloseForm;
};

export function DebtsWorkspace(props: Props) {
  const { t } = useTranslation();
  const debts = useDebts(props.accessToken);

  if (debts.hasFailed)
    return (
      <InlineLoadFailure
        message={t("debts.loadError")}
        retryLabel={t("common.retry")}
        onRetry={() => void debts.load()}
      />
    );
  if (!debts.list)
    return <Text style={styles.muted}>{t("common.loading")}</Text>;
  if (!debts.list.available)
    return (
      <View style={styles.card}>
        <Text style={styles.muted}>{t("debts.unavailable")}</Text>
      </View>
    );
  if (!props.personId)
    return <DebtsOverview {...props} debts={debts} list={debts.list} />;
  const person = debts.list.people.find(({ id }) => id === props.personId);
  return person ? (
    <PersonDebts
      key={person.id}
      debts={debts}
      list={debts.list}
      onDeleted={() => props.onOpenPerson("")}
      person={person}
      registerCloseForm={props.registerCloseForm}
    />
  ) : (
    <Text style={styles.muted}>{t("debts.personMissing")}</Text>
  );
}

function DebtsOverview({
  debts,
  list,
  onOpenPerson,
  registerCloseForm,
}: Omit<Props, "accessToken" | "personId"> & {
  debts: Debts;
  list: DebtList;
}) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState<"debt" | "person" | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const show = (next: "debt" | "person" | null) => {
    debts.clearError();
    setAdding(next);
  };

  useCloseForm(registerCloseForm, () => {
    if (!adding) return false;
    show(null);
    return true;
  });

  const debtsOf = debtsByPerson(list.debts);
  const hasUnpaid = (person: DebtPerson) =>
    Boolean(debtsOf.get(person.id)?.some((debt) => debt.remaining > 0));
  const people = [
    ...list.people.filter(hasUnpaid),
    ...list.people.filter((person) => !hasUnpaid(person)),
  ];
  return (
    <>
      <Text style={styles.muted}>{t("debts.intro")}</Text>
      <View style={styles.summaryCards}>
        <Total debts={list.debts} direction="OWED_TO_ME" />
        <Total debts={list.debts} direction="I_OWE" />
      </View>
      {adding === "debt" ? (
        <DebtForm
          defaultCurrency={debts.currency}
          error={debts.error}
          isSaving={debts.isSaving}
          people={list.people}
          onCancel={() => show(null)}
          onSave={(input) =>
            void debts
              .change((token) => spendwiseApi.createDebt(token, input))
              .then((saved) => saved && show(null))
          }
        />
      ) : adding === "person" ? (
        <PersonForm
          debts={debts}
          people={list.people}
          onClose={() => show(null)}
          onSave={(token, name) => spendwiseApi.createDebtPerson(token, name)}
        />
      ) : (
        <>
          <ActionButton label={t("debts.add")} onPress={() => show("debt")} />
          <SecondaryActionButton
            label={t("debts.addPerson")}
            onPress={() => show("person")}
          />
        </>
      )}
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {t("debts.people")}
      </Text>
      {people.length ? (
        people
          .slice(0, limit)
          .map((person) => (
            <PersonRow
              key={person.id}
              debts={debtsOf.get(person.id) ?? []}
              person={person}
              onPress={() => onOpenPerson(person.id)}
            />
          ))
      ) : (
        <Text style={styles.muted}>{t("debts.noPeople")}</Text>
      )}
      {people.length > limit ? (
        <SecondaryActionButton
          label={t("common.loadMore")}
          onPress={() => setLimit((current) => current + pageSize)}
        />
      ) : null}
    </>
  );
}

function PersonRow({
  debts,
  person,
  onPress,
}: {
  debts: Debt[];
  person: DebtPerson;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.budgetHubItem}
    >
      <View style={styles.entryText}>
        <Text style={styles.entryTitle}>{person.name}</Text>
        <BalanceLines debts={debts} style={styles.muted} />
        {debts.some((debt) => isOverdue(debt, today())) ? (
          <Text style={styles.error}>{t("debts.hasOverdue")}</Text>
        ) : null}
      </View>
      <Text aria-hidden style={styles.budgetHubArrow}>
        ›
      </Text>
    </Pressable>
  );
}

function Total({
  debts,
  direction,
}: {
  debts: Debt[];
  direction: DebtDirection;
}) {
  const { t, i18n } = useTranslation();
  const { isCompact } = useWorkspaceLayout();
  const totals = totalsByCurrency(debts, direction);
  return (
    <View style={[styles.summaryItem, isCompact && styles.summaryItemCompact]}>
      <Text style={styles.muted}>
        {t(direction === "OWED_TO_ME" ? "debts.owedToMe" : "debts.iOwe")}
      </Text>
      {totals.length ? (
        totals.map(({ currency, amount }) => (
          <Text key={currency} style={styles.summaryValue}>
            {formatMoney(amount, currency, i18n.language)}
          </Text>
        ))
      ) : (
        <Text style={styles.summaryValue}>—</Text>
      )}
    </View>
  );
}
