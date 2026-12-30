import { useEffect, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { formatDay } from "@/features/budget/format-date";
import { styles } from "@/features/budget/workspace/styles";
import { ActionButton, Choice } from "@/features/budget/workspace/WorkspaceUi";
import { today } from "@/features/budget/workspace/workspace-rules";
import { tripOperation, type TripSummary } from "@/features/trips/trip-api";
import {
  spendwiseApi,
  type Budget,
  type BudgetCategory,
  type ExpenseLabel,
  type SettlementMember,
} from "@/lib/spendwise-api";
import { askAbout, readyDescription, signedAmount } from "./bank-rules";
import { bankStyles } from "./bank-styles";
import type { BankAnswer, BankTransaction } from "./bank-types";
import { ReplyButton, SwitchRow } from "./BankUi";

type Place = { budgetId: string } | { tripId: string };
type BudgetDetails = {
  budgetId: string;
  categories: { category: BudgetCategory; types: ExpenseLabel[] }[];
  /** Empty when the budget is personal or does not split expenses. */
  members: SettlementMember[];
  myMemberId: string | null;
};

async function loadBudgetDetails(
  token: string,
  budget: Budget,
): Promise<BudgetDetails> {
  const [categories, settlement] = await Promise.all([
    spendwiseApi.listCategories(token, budget.id),
    budget.budget_type === "SHARED"
      ? spendwiseApi.getSettlement(token, budget.id)
      : null,
  ]);
  const withTypes = await Promise.all(
    categories
      .filter((category) => !category.archived_at)
      .map(async (category) => ({
        category,
        types: (
          await spendwiseApi.listExpenseLabels(token, budget.id, category.id)
        ).filter((label) => !label.is_system),
      })),
  );
  return {
    budgetId: budget.id,
    categories: withTypes.filter(({ types }) => types.length),
    members: settlement?.available
      ? settlement.members.filter((member) => member.active)
      : [],
    myMemberId: settlement?.my_member_id ?? null,
  };
}

/** Everything about one transaction that can be changed before it counts. */
export function TransactionDetails({
  accessToken,
  categoryId: firstCategoryId,
  isSaving,
  messages,
  onAnswer,
  onBack,
  transaction,
}: {
  accessToken: string;
  categoryId?: string;
  isSaving: boolean;
  messages: ReactNode;
  onAnswer: (answer: BankAnswer) => void;
  onBack: () => void;
  transaction: BankTransaction;
}) {
  const { t, i18n } = useTranslation();
  const { suggestion } = transaction;
  const isIncome = transaction.direction === "IN";
  const [budgets, setBudgets] = useState<Budget[] | null>(null);
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [place, setPlace] = useState<Place | null>(
    suggestion.budget_id ? { budgetId: suggestion.budget_id } : null,
  );
  const [details, setDetails] = useState<BudgetDetails | null>(null);
  const [categoryId, setCategoryId] = useState(
    firstCategoryId ?? suggestion.category_id ?? "",
  );
  const [labelId, setLabelId] = useState(suggestion.label_id ?? "");
  /** Undefined until chosen: then the usual payer. Null is the shared pot. */
  const [payer, setPayer] = useState<string | null | undefined>(undefined);
  const [tripCategory, setTripCategory] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const isCounted = suggestion.kind === "RECURRING";

  useEffect(() => {
    let isCurrent = true;
    spendwiseApi
      .listBudgets(accessToken)
      .then((all) => {
        if (isCurrent)
          setBudgets(
            all.filter(
              (budget) =>
                !budget.archived_at &&
                budget.current_user_role !== "VIEWER" &&
                budget.currency_code === transaction.currency_code,
            ),
          );
      })
      .catch(() => isCurrent && setError(t("common.error")));
    // Trips are one more option: without them, the budgets still work.
    if (!isIncome)
      tripOperation<TripSummary[]>(accessToken, "list")
        .then((all) => {
          if (isCurrent)
            setTrips(
              all.filter((trip) => trip.currency === transaction.currency_code),
            );
        })
        .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [accessToken, isIncome, t, transaction.currency_code]);

  const budgetId = place && "budgetId" in place ? place.budgetId : "";
  const tripId = place && "tripId" in place ? place.tripId : "";
  const budget = budgets?.find(({ id }) => id === budgetId);

  useEffect(() => {
    if (!budget) return;
    let isCurrent = true;
    loadBudgetDetails(accessToken, budget)
      .then((next) => isCurrent && setDetails(next))
      .catch(() => isCurrent && setError(t("common.error")));
    return () => {
      isCurrent = false;
    };
  }, [accessToken, budget, t]);

  const known = details?.budgetId === budgetId ? details : null;
  const category = known?.categories.find(
    ({ category: item }) => item.id === categoryId,
  );
  const type =
    category?.types.find(({ id }) => id === labelId) ??
    (category?.types.length === 1 ? category.types[0] : undefined);
  const paidBy =
    payer === undefined
      ? budgetId === suggestion.budget_id
        ? (suggestion.paid_by_member_id ?? null)
        : null
      : payer;
  const others = (known?.members ?? []).filter(
    ({ member_id: id }) => id !== known?.myMemberId,
  );
  const nameOf = (member: SettlementMember) =>
    member.display_name?.split(" ")[0] ?? t("bank.ask.someone");

  function choosePlace(next: Place) {
    setPlace(next);
    setCategoryId("");
    setLabelId("");
    setPayer(undefined);
    setError("");
  }

  function confirm() {
    if (tripId && tripCategory.trim())
      onAnswer({
        action: "TRIP",
        details: { trip_id: tripId, category: tripCategory.trim() },
      });
    else if (budget && isIncome)
      onAnswer({
        action: "INCOME",
        details: { budget_id: budget.id, remember },
      });
    else if (budget && type)
      onAnswer({
        action: "EXPENSE",
        details: {
          budget_id: budget.id,
          category_id: categoryId,
          label_id: type.id,
          paid_by_member_id: paidBy,
          remember,
        },
      });
    else setError(t("bank.chooseAll"));
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("more.backTo", { title: t("bank.toConfirm") })}
        hitSlop={8}
        onPress={onBack}
        style={styles.backLink}
      >
        <Text style={styles.link}>‹ {t("bank.toConfirm")}</Text>
      </Pressable>
      <View>
        <View style={bankStyles.heading}>
          <Text accessibilityRole="header" style={bankStyles.title}>
            {transaction.counterparty}
          </Text>
          <Text
            style={[
              bankStyles.amount,
              bankStyles.detailAmount,
              isIncome && bankStyles.amountIn,
            ]}
          >
            {signedAmount(transaction, i18n.language)}
          </Text>
        </View>
        <Text style={styles.muted}>
          {formatDay(transaction.occurred_on, i18n.language, today())} ·{" "}
          {transaction.account_name}
        </Text>
      </View>

      {isCounted ? (
        <CountedAlready
          isSaving={isSaving}
          onAnswer={onAnswer}
          transaction={transaction}
        />
      ) : (
        <>
          <View style={bankStyles.card}>
            <Text style={styles.label}>{t("bank.goesTo")}</Text>
            {!budgets && !error ? <ActivityIndicator color="#285c3c" /> : null}
            <View style={styles.rowWrap}>
              {(budgets ?? []).map((item) => (
                <Choice
                  key={item.id}
                  label={item.name}
                  onPress={() => choosePlace({ budgetId: item.id })}
                  selected={item.id === budgetId}
                />
              ))}
              {trips.map((trip) => (
                <Choice
                  key={trip.id}
                  label={t("bank.trip", { name: trip.name })}
                  onPress={() => choosePlace({ tripId: trip.id })}
                  selected={trip.id === tripId}
                />
              ))}
            </View>
            {tripId ? (
              <>
                <Text style={styles.label}>{t("bank.category")}</Text>
                <TextInput
                  accessibilityLabel={t("bank.category")}
                  maxLength={80}
                  onChangeText={(value) => {
                    setTripCategory(value);
                    setError("");
                  }}
                  style={styles.input}
                  value={tripCategory}
                />
              </>
            ) : null}
            {budget && !known && !error ? (
              <ActivityIndicator color="#285c3c" />
            ) : null}
            {known && !isIncome ? (
              <>
                <Text style={styles.label}>{t("bank.category")}</Text>
                {known.categories.length ? (
                  <View style={styles.rowWrap}>
                    {known.categories.map(({ category: item }) => (
                      <Choice
                        key={item.id}
                        label={item.name}
                        onPress={() => {
                          setCategoryId(item.id);
                          setLabelId("");
                          setError("");
                        }}
                        selected={item.id === categoryId}
                      />
                    ))}
                  </View>
                ) : (
                  <Text style={styles.muted}>{t("bank.noCategories")}</Text>
                )}
                {category ? (
                  <>
                    <Text style={styles.label}>{t("bank.type")}</Text>
                    <View style={styles.rowWrap}>
                      {category.types.map((item) => (
                        <Choice
                          key={item.id}
                          label={item.name}
                          onPress={() => {
                            setLabelId(item.id);
                            setError("");
                          }}
                          selected={item.id === type?.id}
                        />
                      ))}
                    </View>
                  </>
                ) : null}
                {known.members.length > 1 ? (
                  <>
                    <Text style={styles.label}>{t("bank.whoPaid")}</Text>
                    <View style={styles.rowWrap}>
                      <Choice
                        label={t("bank.pot")}
                        onPress={() => setPayer(null)}
                        selected={paidBy === null}
                      />
                      {known.members.map((member) => (
                        <Choice
                          key={member.member_id}
                          label={
                            member.member_id === known.myMemberId
                              ? t("bank.you")
                              : nameOf(member)
                          }
                          onPress={() => setPayer(member.member_id)}
                          selected={paidBy === member.member_id}
                        />
                      ))}
                    </View>
                  </>
                ) : null}
              </>
            ) : null}
          </View>
          {!tripId ? (
            <View style={bankStyles.card}>
              <SwitchRow
                isFirst
                onChange={setRemember}
                title={t("bank.remember")}
                value={remember}
              />
            </View>
          ) : null}
          {others.length ? (
            <View style={[bankStyles.card, bankStyles.safety]}>
              <Text style={bankStyles.text}>
                {t("bank.othersWillSee", {
                  count: others.length,
                  names: joinNames(others.map(nameOf), i18n.language),
                })}
              </Text>
            </View>
          ) : null}
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          {messages}
          <ActionButton
            disabled={isSaving}
            label={isSaving ? t("common.saving") : t("bank.confirm")}
            onPress={confirm}
          />
          <Pressable
            accessibilityRole="button"
            disabled={isSaving}
            onPress={() => onAnswer({ action: "IGNORE" })}
            style={[styles.secondaryAction, bankStyles.ignore]}
          >
            <Text style={styles.secondaryActionText}>
              {t("bank.answer.ignore")}
            </Text>
          </Pressable>
        </>
      )}
    </>
  );
}

/** A recurring one: all there is to say is whether it is the same. */
function CountedAlready({
  isSaving,
  onAnswer,
  transaction,
}: {
  isSaving: boolean;
  onAnswer: (answer: BankAnswer) => void;
  transaction: BankTransaction;
}) {
  const { t, i18n } = useTranslation();
  const { replies } = askAbout(transaction, t, i18n.language, today());
  return (
    <View style={bankStyles.card}>
      <Text style={bankStyles.text}>{readyDescription(transaction, t)}</Text>
      {transaction.suggestion.match_title ? (
        <Text style={bankStyles.rowTitle}>
          {transaction.suggestion.match_title}
        </Text>
      ) : null}
      <View style={bankStyles.replies}>
        {replies.map(({ answer, isMain, label }) =>
          answer ? (
            <ReplyButton
              key={label}
              disabled={isSaving}
              isMain={isMain}
              label={label}
              onPress={() => onAnswer(answer)}
            />
          ) : null,
        )}
      </View>
    </View>
  );
}

function joinNames(names: string[], language: string) {
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} ${language.startsWith("pt") ? "e" : "and"} ${names.at(-1)}`;
}
