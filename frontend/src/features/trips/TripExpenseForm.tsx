import { useState } from "react";
import { Text, View } from "react-native";
import { DateInput } from "@/components/DateInput";
import { splitEqually } from "@/features/budget/expense-split";
import { ExpenseDestination } from "@/features/modes/ExpenseDestination";
import { useTripCopy } from "./trip-copy";
import { TripButton, TripField, tripStyles as s } from "./TripUi";
import type { TripExpense, TripMember } from "./trip-api";
import { units } from "./trip-money";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function equalShares(
  members: TripMember[],
  amount: string,
  payer: string,
  currency: string,
) {
  const total = units(amount);
  const parts = total
    ? splitEqually(
        total / 10000,
        members.map((m) => m.id),
        payer,
        currency,
      )
    : [];
  return Object.fromEntries(
    members.map((m) => [
      m.id,
      total ? String(parts.find((x) => x.member_id === m.id)?.amount ?? 0) : "",
    ]),
  );
}
export function TripExpenseForm({
  tripName,
  currency,
  members,
  initial,
  busy,
  onCancel,
  onSave,
}: {
  tripName: string;
  currency: string;
  members: TripMember[];
  initial?: TripExpense;
  busy: boolean;
  onCancel: () => void;
  onSave: (payload: Record<string, unknown>) => void;
}) {
  const c = useTripCopy();
  const active = members.filter((m) => m.active);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [date, setDate] = useState(initial?.date ?? today());
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [payer, setPayer] = useState(initial?.paidBy ?? active[0]?.id ?? "");
  const [typedShares, setTypedShares] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      active.map((m) => [
        m.id,
        String(initial?.shares.find((x) => x.memberId === m.id)?.amount ?? ""),
      ]),
    ),
  );
  // While true, the shares follow the amount and the payer.
  const [equal, setEqual] = useState(() => {
    if (!initial) return false;
    const parts = equalShares(
      active,
      String(initial.amount),
      initial.paidBy,
      currency,
    );
    return active.every(
      (m) => units(parts[m.id]) === units(typedShares[m.id] || "0"),
    );
  });
  const shares = equal
    ? equalShares(active, amount, payer, currency)
    : typedShares;
  const [invalid, setInvalid] = useState(false);
  function submit() {
    const total = units(amount);
    const values = active.map((m) => ({
      memberId: m.id,
      amount: units(shares[m.id] ?? "") ?? (shares[m.id]?.trim() ? null : 0),
    }));
    if (
      !description.trim() ||
      !category.trim() ||
      !payer ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      total === null ||
      total <= 0 ||
      values.some((v) => v.amount === null) ||
      values.reduce((sum, v) => sum + (v.amount ?? 0), 0) !== total
    ) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onSave({
      ...(initial ? { expenseId: initial.id } : {}),
      description: description.trim(),
      category: category.trim(),
      date,
      paidBy: payer,
      amount: String(total / 10000),
      shares: values.map((v) => ({
        memberId: v.memberId,
        amount: String((v.amount ?? 0) / 10000),
      })),
    });
  }
  return (
    <View style={s.card}>
      <Text style={s.heading}>{initial ? c.edit : c.add}</Text>
      <ExpenseDestination mode="trips" name={tripName} />
      <TripField
        label={c.description}
        value={description}
        onChange={setDescription}
      />
      <TripField label={c.category} value={category} onChange={setCategory} />
      <Text style={s.muted}>{c.date}</Text>
      <DateInput
        accessibilityLabel={c.date}
        value={date}
        onChangeText={setDate}
        style={{
          minHeight: 46,
          borderWidth: 1,
          borderColor: "#a9b8c6",
          borderRadius: 10,
          paddingHorizontal: 12,
          color: "#182e23",
        }}
      />
      <TripField label={c.amount} value={amount} onChange={setAmount} numeric />
      <Text style={s.text}>{c.paidBy}</Text>
      <View style={s.row}>
        {active.map((m) => (
          <TripButton
            key={m.id}
            selected={payer === m.id}
            onPress={() => setPayer(m.id)}
          >
            {m.name}
          </TripButton>
        ))}
      </View>
      <Text style={s.text}>{c.shares}</Text>
      <TripButton selected={equal} onPress={() => setEqual(true)}>
        {c.splitEqually}
      </TripButton>
      {equal ? <Text style={s.muted}>{c.splitEquallyHint}</Text> : null}
      {active.map((m) => (
        <TripField
          key={m.id}
          label={m.name}
          value={shares[m.id] ?? ""}
          numeric
          onChange={(v) => {
            setTypedShares({ ...shares, [m.id]: v });
            setEqual(false);
          }}
        />
      ))}
      {invalid && (
        <Text accessibilityRole="alert" style={s.error}>
          {c.invalid}
        </Text>
      )}
      <View style={s.row}>
        <TripButton selected disabled={busy} onPress={submit}>
          {c.save}
        </TripButton>
        <TripButton disabled={busy} onPress={onCancel}>
          {c.cancel}
        </TripButton>
      </View>
    </View>
  );
}
