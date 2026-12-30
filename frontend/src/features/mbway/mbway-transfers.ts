/** MB WAY only takes euros and whole cents. Never more than what is owed. */
export function mbWayAmount(amount: number, currency: string) {
  if (currency !== "EUR") return 0;
  return Math.max(0, Math.floor(Math.round(amount * 10_000) / 100) / 100);
}

/** The amount as it is typed, without the currency or thousands separators. */
export function typedAmount(amount: number, language: string) {
  const text = amount.toFixed(2);
  return language.startsWith("pt") ? text.replace(".", ",") : text;
}

/**
 * What one person has to pay or receive for everybody's balance to reach zero:
 * whoever owes the most pays whoever is owed the most.
 */
export function transfersOf(
  memberId: string,
  balances: { memberId: string; balance: number }[],
) {
  const inUnits = balances.map((item) => ({
    memberId: item.memberId,
    left: Math.round(item.balance * 10_000),
  }));
  const bySize = (
    a: { memberId: string; left: number },
    b: { memberId: string; left: number },
  ) =>
    Math.abs(b.left) - Math.abs(a.left) || (a.memberId < b.memberId ? -1 : 1);
  const debtors = inUnits.filter((item) => item.left < 0).sort(bySize);
  const creditors = inUnits.filter((item) => item.left > 0).sort(bySize);
  const transfers: { from: string; to: string; amount: number }[] = [];
  for (const debtor of debtors) {
    for (const creditor of creditors) {
      const units = Math.min(-debtor.left, creditor.left);
      if (units <= 0) continue;
      debtor.left += units;
      creditor.left -= units;
      if ([debtor.memberId, creditor.memberId].includes(memberId))
        transfers.push({
          from: debtor.memberId,
          to: creditor.memberId,
          amount: units / 10_000,
        });
    }
  }
  return transfers;
}
