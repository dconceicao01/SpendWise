import { Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { splitEqually, type ExpenseSplit } from "../expense-split";
import { Choice, FieldError } from "./WorkspaceUi";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

/** Who paid an expense, who shares it, and how much each person's part is. */
export function ExpenseSplitFields({
  workspace,
  amount,
  split,
  error,
  onChange,
}: {
  workspace: BudgetWorkspaceState;
  amount: number | null;
  split: ExpenseSplit;
  error?: string;
  onChange: (split: ExpenseSplit) => void;
}) {
  const { t } = useTranslation();
  const { currency, formatAmount, memberName, members } = workspace.settlement;
  const { payerId, participantIds, customAmounts } = split;
  const choices = members.filter(
    (member) =>
      member.active ||
      member.member_id === payerId ||
      participantIds.includes(member.member_id),
  );
  const equalShares =
    amount && !customAmounts && participantIds.length
      ? splitEqually(amount, participantIds, payerId, currency)
      : [];

  function toggleParticipant(memberId: string) {
    onChange({
      ...split,
      participantIds: participantIds.includes(memberId)
        ? participantIds.filter((id) => id !== memberId)
        : [...participantIds, memberId],
    });
  }

  return (
    <>
      <Text style={styles.label}>{t("settlement.paidBy")}</Text>
      <View
        accessibilityLabel={t("settlement.paidBy")}
        role="group"
        style={styles.rowWrap}
      >
        <Choice
          label={t("settlement.pot")}
          selected={!payerId}
          onPress={() => onChange({ ...split, payerId: "" })}
        />
        {choices.map((member) => (
          <Choice
            key={member.member_id}
            label={memberName(member.member_id)}
            selected={payerId === member.member_id}
            onPress={() => onChange({ ...split, payerId: member.member_id })}
          />
        ))}
      </View>
      {payerId ? (
        <>
          <Text style={styles.label}>{t("settlement.splitBetween")}</Text>
          <View
            accessibilityLabel={t("settlement.splitBetween")}
            role="group"
            style={styles.rowWrap}
          >
            {choices.map((member) => (
              <Choice
                key={member.member_id}
                label={memberName(member.member_id)}
                selected={participantIds.includes(member.member_id)}
                onPress={() => toggleParticipant(member.member_id)}
              />
            ))}
          </View>
          <Text style={styles.label}>{t("settlement.splitMode")}</Text>
          <View style={styles.rowWrap}>
            <Choice
              label={t("settlement.equal")}
              selected={!customAmounts}
              onPress={() => onChange({ ...split, customAmounts: null })}
            />
            <Choice
              label={t("settlement.custom")}
              selected={Boolean(customAmounts)}
              onPress={() =>
                onChange({ ...split, customAmounts: customAmounts ?? {} })
              }
            />
          </View>
          {equalShares.length ? (
            <Text style={styles.muted}>
              {t("settlement.each", {
                // The last person never has a cent that was left over.
                amount: formatAmount(equalShares.at(-1)!.amount),
              })}
            </Text>
          ) : null}
          {customAmounts
            ? participantIds.map((memberId) => {
                const label = t("settlement.shareOf", {
                  name: memberName(memberId),
                });
                return (
                  <View key={memberId}>
                    <Text style={styles.label}>{label}</Text>
                    <TextInput
                      accessibilityLabel={label}
                      keyboardType="decimal-pad"
                      onChangeText={(value) =>
                        onChange({
                          ...split,
                          customAmounts: {
                            ...customAmounts,
                            [memberId]: value,
                          },
                        })
                      }
                      placeholder="0,00"
                      style={[styles.input, error && styles.inputInvalid]}
                      value={customAmounts[memberId] ?? ""}
                    />
                  </View>
                );
              })
            : null}
        </>
      ) : (
        <Text style={styles.muted}>{t("settlement.potHelp")}</Text>
      )}
      <FieldError message={error} />
    </>
  );
}
