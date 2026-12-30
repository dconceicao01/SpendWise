import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formatDay } from "@/features/budget/format-date";
import { styles } from "@/features/budget/workspace/styles";
import { ActionButton } from "@/features/budget/workspace/WorkspaceUi";
import { today } from "@/features/budget/workspace/workspace-rules";
import { SpendWiseApiError } from "@/lib/spendwise-api";
import { bankApi } from "./bank-api";
import {
  askAbout,
  readyDescription,
  signedAmount,
  splitWaiting,
} from "./bank-rules";
import { changeBank, loadBank, useBankOverview } from "./bank-store";
import { bankStyles } from "./bank-styles";
import type { BankAnswer, BankOverview, BankTransaction } from "./bank-types";
import { ReplyButton } from "./BankUi";
import { TransactionDetails } from "./TransactionDetails";

/** What the bank reported, waiting for the person's word. */
export function ToConfirm({
  accessToken,
  registerCloseForm,
  onOpenDetails,
}: {
  accessToken: string;
  registerCloseForm: (close: (() => boolean) | null) => void;
  /** Lets the page hide its own title while the details show theirs. */
  onOpenDetails: (isOpen: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const transactions = useBankOverview()?.transactions ?? [];
  const [opened, setOpened] = useState<{ id: string; categoryId?: string }>();
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const current = transactions.find(({ id }) => id === opened?.id);
  const isOpen = Boolean(current);

  useEffect(() => {
    onOpenDetails(isOpen);
    registerCloseForm(() => {
      if (!isOpen) return false;
      setOpened(undefined);
      return true;
    });
    return () => {
      registerCloseForm(null);
      onOpenDetails(false);
    };
  }, [isOpen, onOpenDetails, registerCloseForm]);

  async function change(operation: () => Promise<BankOverview>) {
    setIsSaving(true);
    setNotice("");
    setError("");
    try {
      return await changeBank(operation);
    } catch (failure) {
      const status = failure instanceof SpendWiseApiError ? failure.status : 0;
      setError(
        t(
          status === 409
            ? "bank.doesNotFit"
            : status === 404
              ? "bank.gone"
              : "common.error",
        ),
      );
      // Something changed meanwhile, so show how the list is now.
      if (status === 404 || status === 409)
        void loadBank(accessToken).catch(() => undefined);
      return null;
    } finally {
      setIsSaving(false);
    }
  }

  async function answer(id: string, value: BankAnswer) {
    if (await change(() => bankApi.answer(accessToken, id, value)))
      setOpened(undefined);
  }

  async function confirmAll(ids: string[]) {
    const next = await change(() => bankApi.confirm(accessToken, ids));
    if (!next?.available) return;
    const left = next.transactions.filter(({ id }) => ids.includes(id)).length;
    if (left) setError(t("bank.notConfirmed"));
    if (left < ids.length)
      setNotice(t("bank.confirmed", { count: ids.length - left }));
  }

  const messages = (
    <>
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.movementNotice}>
          {notice}
        </Text>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </>
  );

  if (current)
    return (
      <TransactionDetails
        key={current.id}
        accessToken={accessToken}
        categoryId={opened?.categoryId}
        isSaving={isSaving}
        messages={messages}
        onAnswer={(value) => void answer(current.id, value)}
        onBack={() => {
          setError("");
          setOpened(undefined);
        }}
        transaction={current}
      />
    );

  const { ready, needsYou } = splitWaiting(transactions);
  const open = (id: string, categoryId?: string) => {
    setNotice("");
    setError("");
    setOpened({ id, categoryId });
  };
  return (
    <>
      <Text style={styles.muted}>{t("bank.onlyYou")}</Text>
      {messages}
      {!transactions.length ? (
        <Text style={bankStyles.text}>{t("bank.nothing")}</Text>
      ) : null}
      {ready.length ? (
        <View style={bankStyles.card}>
          <GroupTitle count={ready.length} title={t("bank.ready")} />
          {ready.map((transaction) => (
            <Pressable
              key={transaction.id}
              accessibilityRole="button"
              onPress={() => open(transaction.id)}
              style={bankStyles.row}
            >
              <Summary
                description={readyDescription(transaction, t)}
                transaction={transaction}
              />
            </Pressable>
          ))}
          <ActionButton
            disabled={isSaving}
            label={
              isSaving
                ? t("common.saving")
                : t("bank.confirmAll", { count: ready.length })
            }
            onPress={() => void confirmAll(ready.map(({ id }) => id))}
          />
        </View>
      ) : null}
      {needsYou.length ? (
        <GroupTitle count={needsYou.length} title={t("bank.needsYou")} />
      ) : null}
      {needsYou.map((transaction) => {
        const { question, replies } = askAbout(
          transaction,
          t,
          i18n.language,
          today(),
        );
        return (
          <View key={transaction.id} style={bankStyles.card}>
            <Pressable
              accessibilityRole="button"
              onPress={() => open(transaction.id)}
              style={bankStyles.heading}
            >
              <Summary
                description={`${formatDay(transaction.occurred_on, i18n.language, today())} · ${transaction.suggestion.budget_name ?? transaction.account_name}`}
                transaction={transaction}
              />
            </Pressable>
            <Text style={bankStyles.text}>{question}</Text>
            <View style={bankStyles.replies}>
              {replies.map((reply) => (
                <ReplyButton
                  key={reply.label}
                  disabled={isSaving}
                  isMain={reply.isMain}
                  label={reply.label}
                  onPress={() =>
                    reply.answer
                      ? void answer(transaction.id, reply.answer)
                      : open(transaction.id, reply.categoryId)
                  }
                />
              ))}
            </View>
          </View>
        );
      })}
    </>
  );
}

function GroupTitle({ count, title }: { count: number; title: string }) {
  return (
    <View style={bankStyles.heading}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      <Text style={styles.muted}>{count}</Text>
    </View>
  );
}

function Summary({
  description,
  transaction,
}: {
  description: string;
  transaction: BankTransaction;
}) {
  const { i18n } = useTranslation();
  return (
    <>
      <View style={bankStyles.rowText}>
        <Text style={bankStyles.rowTitle}>{transaction.counterparty}</Text>
        <Text style={styles.muted}>{description}</Text>
      </View>
      <Text
        style={[
          bankStyles.amount,
          transaction.direction === "IN" && bankStyles.amountIn,
        ]}
      >
        {signedAmount(transaction, i18n.language)}
      </Text>
    </>
  );
}
