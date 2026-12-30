import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  ActionButton,
  Choice,
  FieldError,
  InlineLoadFailure,
  SecondaryActionButton,
} from "./WorkspaceUi";
import { MbWayPayment } from "@/features/mbway/MbWayPayment";
import { styles } from "./styles";
import type { SettlementTransfer } from "@/lib/spendwise-api";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

type Props = { workspace: BudgetWorkspaceState };

export function SettlementView({ workspace }: Props) {
  const { t } = useTranslation();
  const { hasFailed, isLoading, reload, settlement } = workspace.settlement;

  if (hasFailed) {
    return (
      <InlineLoadFailure
        message={t("settlement.loadError")}
        retryLabel={t("common.retry")}
        onRetry={() => void reload()}
      />
    );
  }
  if (isLoading) return <Text style={styles.muted}>{t("common.loading")}</Text>;
  if (!settlement) return null;
  if (!settlement.in_use && !settlement.settlements.length) {
    return (
      <View style={styles.card}>
        <Text style={styles.muted}>{t("settlement.empty")}</Text>
      </View>
    );
  }
  return (
    <>
      <Balances workspace={workspace} />
      <Suggestions workspace={workspace} />
      <TransferForm workspace={workspace} />
      <TransferHistory workspace={workspace} />
    </>
  );
}

function Balances({ workspace }: Props) {
  const { t } = useTranslation();
  const { formatAmount, memberName, members, myMemberId } =
    workspace.settlement;
  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t("settlement.balances")}</Text>
      <View style={styles.list}>
        {members
          .filter((member) => member.active || member.balance)
          .map((member) => (
            <View key={member.member_id} style={styles.entry}>
              <View style={styles.entryText}>
                <Text style={styles.entryTitle}>
                  {memberName(member.member_id)}
                </Text>
                <Text style={styles.muted}>
                  {member.balance > 0
                    ? t(
                        member.member_id === myMemberId
                          ? "settlement.youAreOwed"
                          : "settlement.isOwed",
                      )
                    : member.balance < 0
                      ? t(
                          member.member_id === myMemberId
                            ? "settlement.youOwe"
                            : "settlement.owes",
                        )
                      : t("settlement.settled")}
                </Text>
              </View>
              <Text style={styles.entryAmount}>
                {formatAmount(Math.abs(member.balance))}
              </Text>
            </View>
          ))}
      </View>
    </View>
  );
}

function Suggestions({ workspace }: Props) {
  const { t } = useTranslation();
  const {
    canSettle,
    chooseSuggestion,
    currency,
    formatAmount,
    memberName,
    myMemberId,
    recordPaid,
    settlement,
  } = workspace.settlement;
  const suggestions = settlement?.suggestions ?? [];
  // Only who pays or receives uses MB WAY, and a viewer can't record it after.
  const isMine = (item: SettlementTransfer) =>
    [item.from_member_id, item.to_member_id].includes(myMemberId) &&
    canSettle(item.from_member_id, item.to_member_id);
  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t("settlement.suggestions")}</Text>
      {!suggestions.length ? (
        <Text style={styles.muted}>{t("settlement.allSettled")}</Text>
      ) : null}
      {suggestions.map((item) => (
        <View
          key={`${item.from_member_id}-${item.to_member_id}`}
          style={isMine(item) ? styles.entryGroup : null}
        >
          <View style={[styles.entry, isMine(item) && styles.entryOpen]}>
            <View style={styles.entryText}>
              <Text style={styles.entryTitle}>
                {t("settlement.transfer", {
                  from: memberName(item.from_member_id),
                  to: memberName(item.to_member_id),
                })}
              </Text>
              {canSettle(item.from_member_id, item.to_member_id) ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => chooseSuggestion(item)}
                >
                  <Text style={styles.link}>
                    {t("settlement.useSuggestion")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.entryAmount}>{formatAmount(item.amount)}</Text>
          </View>
          {isMine(item) ? (
            <MbWayPayment
              key={item.amount}
              amount={item.amount}
              currency={currency}
              disabled={workspace.feedback.isSaving}
              isRequest={item.to_member_id === myMemberId}
              name={memberName(
                item.to_member_id === myMemberId
                  ? item.from_member_id
                  : item.to_member_id,
              )}
              onPaid={(amount) => void recordPaid({ ...item, amount })}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function TransferForm({ workspace }: Props) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const { isSaving } = workspace.feedback;
  const {
    canSettle,
    memberName,
    members,
    saveTransfer,
    setTransfer,
    setTransferError,
    transfer,
    transferError,
  } = workspace.settlement;
  const debtors = members.filter((member) => member.balance < 0);
  const creditors = members.filter((member) => member.balance > 0);
  const isPossible = debtors.some((debtor) =>
    creditors.some((creditor) =>
      canSettle(debtor.member_id, creditor.member_id),
    ),
  );
  if (!isPossible) return <FieldError message={transferError} />;
  // A suggestion fills in who pays whom, which also opens the form.
  if (!isOpen && !transfer.from && !transfer.to)
    return (
      <SecondaryActionButton
        label={t("settlement.recordOther")}
        onPress={() => setIsOpen(true)}
      />
    );

  const change = (values: Partial<typeof transfer>) => {
    setTransfer({ ...transfer, ...values });
    setTransferError("");
  };
  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t("settlement.record")}</Text>
      {(
        [
          ["from", debtors, transfer.to],
          ["to", creditors, transfer.from],
        ] as const
      ).map(([side, people, other]) => (
        <View key={side}>
          <Text style={styles.label}>{t(`settlement.${side}`)}</Text>
          <View
            accessibilityLabel={t(`settlement.${side}`)}
            role="group"
            style={styles.rowWrap}
          >
            {people.map(({ member_id: memberId }) => (
              <Choice
                key={memberId}
                disabled={Boolean(other) && !canSettle(memberId, other)}
                label={memberName(memberId)}
                selected={transfer[side] === memberId}
                onPress={() =>
                  change({
                    [side]: transfer[side] === memberId ? "" : memberId,
                  })
                }
              />
            ))}
          </View>
        </View>
      ))}
      <Text style={styles.label}>{t("settlement.amount")}</Text>
      <TextInput
        accessibilityLabel={t("settlement.amount")}
        keyboardType="decimal-pad"
        onChangeText={(amount) => change({ amount })}
        placeholder="0,00"
        style={[styles.input, transferError ? styles.inputInvalid : null]}
        value={transfer.amount}
      />
      <FieldError message={transferError} />
      <ActionButton
        disabled={isSaving}
        label={isSaving ? t("common.saving") : t("settlement.save")}
        onPress={() => void saveTransfer()}
      />
    </View>
  );
}

function TransferHistory({ workspace }: Props) {
  const { t, i18n } = useTranslation();
  const {
    canRecord,
    formatAmount,
    memberName,
    myMemberId,
    settlement,
    transferNotice,
    undoTransfer,
  } = workspace.settlement;
  const isOwner = workspace.data.selectedBudget?.current_user_role === "OWNER";
  const settlements = settlement?.settlements ?? [];
  if (!settlements.length && !transferNotice) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t("settlement.history")}</Text>
      {transferNotice ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {transferNotice}
        </Text>
      ) : null}
      {settlements.map((item) => (
        <View key={item.id} style={styles.scheduleItem}>
          <View style={styles.entryText}>
            <Text style={styles.entryTitle}>
              {t("settlement.transfer", {
                from: memberName(item.from_member_id),
                to: memberName(item.to_member_id),
              })}
            </Text>
            <Text style={styles.muted}>
              {new Date(item.created_at).toLocaleDateString(i18n.language)}
              {item.voided_at ? ` · ${t("settlement.voided")}` : ""}
            </Text>
          </View>
          <Text style={styles.entryAmount}>{formatAmount(item.amount)}</Text>
          {!item.voided_at &&
          canRecord &&
          (isOwner || item.recorded_by_member_id === myMemberId) ? (
            <SecondaryActionButton
              label={t("settlement.undo")}
              onPress={() => void undoTransfer(item.id)}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}
