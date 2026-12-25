import type { ExpensePayment, ExpensePaymentInput } from "@/lib/spendwise-api";

// Integer ten-thousandths match the database's numeric(19,4) scale.
const scale = 10_000;
const toUnits = (amount: number) => Math.round(amount * scale);

export type ExpenseSplit = {
  /** Empty when the expense was paid from the shared pot. */
  payerId: string;
  participantIds: string[];
  /** What was typed for each member, or null to split equally. */
  customAmounts: Record<string, string> | null;
};
export type SplitError = "participants" | "sum";

/** The smallest amount of a currency, in ten-thousandths. */
function smallestUnit(currency: string) {
  const { maximumFractionDigits = 2 } = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions();
  return Math.max(1, scale / 10 ** maximumFractionDigits);
}

/** Splits to the cent. The payer is the first to take a cent that is left over. */
export function splitEqually(
  amount: number,
  participantIds: string[],
  payerId: string,
  currency: string,
) {
  const total = toUnits(amount);
  const unit = total % smallestUnit(currency) ? 1 : smallestUnit(currency);
  const parts = total / unit;
  const base = Math.floor(parts / participantIds.length);
  const leftOver = parts % participantIds.length;
  return [...participantIds]
    .sort((left, right) => Number(right === payerId) - Number(left === payerId))
    .map((memberId, index) => ({
      member_id: memberId,
      amount: ((base + (index < leftOver ? 1 : 0)) * unit) / scale,
    }))
    .filter((share) => share.amount > 0);
}

function shareUnits(value: string | undefined) {
  const normalized = (value ?? "").trim().replace(",", ".");
  if (!normalized) return 0;
  return /^\d{1,10}(\.\d{1,4})?$/.test(normalized)
    ? toUnits(Number(normalized))
    : null;
}

/** What to send to the API, null for the shared pot, or why it is not valid. */
export function toPayment(
  split: ExpenseSplit,
  amount: number,
  currency: string,
): { payment: ExpensePaymentInput | null } | { error: SplitError } {
  const { payerId, participantIds, customAmounts } = split;
  if (!payerId) return { payment: null };
  if (!participantIds.length) return { error: "participants" };
  if (!customAmounts) {
    const shares = splitEqually(amount, participantIds, payerId, currency);
    return { payment: { paid_by_member_id: payerId, shares } };
  }
  const values = participantIds.map((memberId) => ({
    memberId,
    units: shareUnits(customAmounts[memberId]),
  }));
  const total = values.reduce(
    (sum, value) => sum + (value.units ?? Number.NaN),
    0,
  );
  if (total !== toUnits(amount)) return { error: "sum" };
  return {
    payment: {
      paid_by_member_id: payerId,
      shares: values.flatMap(({ memberId, units }) =>
        units ? [{ member_id: memberId, amount: units / scale }] : [],
      ),
    },
  };
}

/** The form for an expense that was already split. */
export function fromPayment(
  payment: ExpensePayment,
  currency: string,
): ExpenseSplit {
  const participantIds = payment.shares.map((share) => share.member_id);
  const total =
    payment.shares.reduce((sum, share) => sum + toUnits(share.amount), 0) /
    scale;
  const equal = new Map(
    splitEqually(
      total,
      participantIds,
      payment.paid_by_member_id,
      currency,
    ).map((share) => [share.member_id, share.amount]),
  );
  const isEqual = payment.shares.every(
    (share) => equal.get(share.member_id) === share.amount,
  );
  return {
    payerId: payment.paid_by_member_id,
    participantIds,
    customAmounts: isEqual
      ? null
      : Object.fromEntries(
          payment.shares.map((share) => [
            share.member_id,
            String(share.amount),
          ]),
        ),
  };
}
