import { useState } from "react";
import { Text, View } from "react-native";
import {
  spendwiseApi,
  type Budget,
  type BudgetCategory,
  type ExpenseLabel,
} from "@/lib/spendwise-api";
import { useTripCopy } from "./trip-copy";
import { TripButton, tripStyles as s } from "./TripUi";
import type { TripAction, TripDetail } from "./trip-api";

export function TripBudgetLink({
  token,
  trip,
  busy,
  run,
}: {
  token: string;
  trip: TripDetail;
  busy: boolean;
  run: (
    action: TripAction,
    payload: Record<string, unknown>,
  ) => Promise<boolean>;
}) {
  const c = useTripCopy();
  const [choosing, setChoosing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [labels, setLabels] = useState<ExpenseLabel[]>([]);
  const [budgetId, setBudgetId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [labelId, setLabelId] = useState("");
  async function start() {
    setChoosing(true);
    setLoading(true);
    setFailed(false);
    try {
      const all = await spendwiseApi.listBudgets(token);
      setBudgets(
        all.filter(
          (b) =>
            !b.archived_at &&
            b.currency_code === trip.currency &&
            b.current_user_role !== "VIEWER" &&
            (!trip.syncMode || b.budget_type === trip.syncMode),
        ),
      );
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  async function selectBudget(id: string) {
    setBudgetId(id);
    setCategoryId("");
    setLabelId("");
    setLabels([]);
    setCategories([]);
    setLoading(true);
    setFailed(false);
    try {
      setCategories(
        (await spendwiseApi.listCategories(token, id)).filter(
          (x) => !x.archived_at,
        ),
      );
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  async function selectCategory(id: string) {
    setCategoryId(id);
    setLabelId("");
    setLabels([]);
    setLoading(true);
    setFailed(false);
    try {
      setLabels(
        (await spendwiseApi.listExpenseLabels(token, budgetId, id)).filter(
          (x) => !x.is_system,
        ),
      );
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  async function connect() {
    if (await run("link", { budgetId, categoryId, labelId })) {
      setChoosing(false);
      setBudgetId("");
      setCategoryId("");
      setLabelId("");
    }
  }
  return (
    <View style={s.card}>
      <Text style={s.heading}>{c.budget}</Text>
      {trip.links.map((link) => (
        <View key={link.id} style={s.line}>
          <Text style={s.text}>
            {link.budgetId.slice(0, 8)} · {c.pending}: {link.pending}
          </Text>
          <View style={s.row}>
            <TripButton
              disabled={busy}
              onPress={() => void run("sync", { linkId: link.id })}
            >
              {c.sync}
            </TripButton>
            {link.active && (
              <TripButton
                disabled={busy}
                onPress={() => void run("unlink", { linkId: link.id })}
              >
                {c.unlink}
              </TripButton>
            )}
          </View>
        </View>
      ))}
      {!choosing && (
        <TripButton onPress={() => void start()}>{c.connect}</TripButton>
      )}
      {choosing && (
        <>
          <Text style={s.muted}>{c.connectHint}</Text>
          {loading && <Text style={s.muted}>{c.loading}</Text>}
          {failed && (
            <Text accessibilityRole="alert" style={s.error}>
              {c.error}
            </Text>
          )}
          <Text style={s.text}>{c.chooseBudget}</Text>
          <View style={s.row}>
            {budgets.map((b) => (
              <TripButton
                key={b.id}
                selected={budgetId === b.id}
                onPress={() => void selectBudget(b.id)}
              >
                {b.name}
              </TripButton>
            ))}
          </View>
          {!!budgetId && (
            <>
              <Text style={s.text}>{c.chooseCategory}</Text>
              <View style={s.row}>
                {categories.map((x) => (
                  <TripButton
                    key={x.id}
                    selected={categoryId === x.id}
                    onPress={() => void selectCategory(x.id)}
                  >
                    {x.name}
                  </TripButton>
                ))}
              </View>
            </>
          )}
          {!!categoryId && (
            <>
              <Text style={s.text}>{c.chooseLabel}</Text>
              <View style={s.row}>
                {labels.map((x) => (
                  <TripButton
                    key={x.id}
                    selected={labelId === x.id}
                    onPress={() => setLabelId(x.id)}
                  >
                    {x.name}
                  </TripButton>
                ))}
              </View>
            </>
          )}
          <View style={s.row}>
            <TripButton
              selected
              disabled={busy || loading || !labelId}
              onPress={() => void connect()}
            >
              {c.save}
            </TripButton>
            <TripButton onPress={() => setChoosing(false)}>
              {c.cancel}
            </TripButton>
          </View>
        </>
      )}
    </View>
  );
}
