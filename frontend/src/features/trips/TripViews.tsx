import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { InvitationShare } from "@/features/invitations/InvitationShare";
import { MbWayPayment } from "@/features/mbway/MbWayPayment";
import { transfersOf } from "@/features/mbway/mbway-transfers";
import { modeColors } from "@/features/modes/mode-colors";
import { amountUnits } from "@/lib/money";
import type { TripDetail, TripExpense } from "./trip-api";
import { useTripCopy } from "./trip-copy";
import { useTripMoney } from "./trip-money-format";
import { TripBudgetLink } from "./TripBudgetLink";
import { TripRemoval } from "./TripRemoval";
import { TripButton, TripConfirm, TripField, tripStyles as s } from "./TripUi";
import type { Trips } from "./useTrips";

type Props = { token: string; trip: TripDetail; trips: Trips };

function useTripText(trip: TripDetail) {
  const c = useTripCopy();
  const format = useTripMoney();
  return {
    c,
    money: (amount: number) => format(amount, trip.currency),
    memberName: (id: string) =>
      trip.members.find((member) => member.id === id)?.name ?? c.member,
  };
}

export function TripOverview({ token, trip, trips }: Props) {
  const { c, memberName, money } = useTripText(trip);
  const { busy, inviteUrl, run } = trips;
  const [isManaging, setIsManaging] = useState(false);
  const [confirm, setConfirm] = useState<{
    action: "transfer" | "removeMember";
    id: string;
  } | null>(null);
  const canManage = (member: TripDetail["members"][number]) =>
    trip.role === "OWNER" && member.active && member.id !== trip.myMemberId;
  const balance =
    trip.statistics.participants.find(
      (participant) => participant.memberId === trip.myMemberId,
    )?.balance ?? 0;
  const myBalance =
    balance === 0
      ? c.allSettled
      : `${balance > 0 ? c.owedToYou : c.youOwe}: ${money(Math.abs(balance))}`;
  return (
    <>
      {trip.archivedAt ? (
        <View style={s.card}>
          <Text style={s.heading}>{c.archivedTrip}</Text>
          <Text style={s.text}>{c.archivedHint}</Text>
          {trip.role === "OWNER" ? (
            <TripButton
              selected
              disabled={busy}
              onPress={() => void run("restore")}
            >
              {c.restore}
            </TripButton>
          ) : null}
        </View>
      ) : null}
      <View style={[s.card, s.highlight]}>
        <Text style={s.text}>{c.total}</Text>
        <Text style={s.total}>{money(trip.statistics.total)}</Text>
        <Text style={s.text}>{myBalance}</Text>
      </View>
      <View style={s.card}>
        <Text style={s.heading}>{c.members}</Text>
        {trip.members.map((m) => (
          <View key={m.id} style={s.line}>
            <Text style={s.text}>
              {m.name}
              {m.role === "OWNER" ? ` · ${c.owner}` : ""}
              {m.active ? "" : ` · ${c.leftTrip}`}
            </Text>
            {isManaging && canManage(m) && (
              <View style={s.row}>
                <TripButton
                  onPress={() => setConfirm({ action: "transfer", id: m.id })}
                >
                  {c.transfer}
                </TripButton>
                <TripButton
                  onPress={() =>
                    setConfirm({ action: "removeMember", id: m.id })
                  }
                >
                  {c.remove}
                </TripButton>
              </View>
            )}
          </View>
        ))}
        {confirm && (
          <View style={s.row}>
            <Text style={s.text}>
              {c.confirm} · {memberName(confirm.id)}
            </Text>
            <TripButton
              selected
              disabled={busy}
              onPress={() =>
                void run(confirm.action, {
                  memberId: confirm.id,
                }).then((ok) => {
                  if (ok) setConfirm(null);
                })
              }
            >
              {c.confirm}
            </TripButton>
            <TripButton onPress={() => setConfirm(null)}>{c.cancel}</TripButton>
          </View>
        )}
        {trip.role === "OWNER" && (
          <View style={s.row}>
            {!trip.archivedAt && (
              <TripButton disabled={busy} onPress={() => void run("invite")}>
                {c.invite}
              </TripButton>
            )}
            {trip.members.some(canManage) && (
              <TripButton
                onPress={() => {
                  setConfirm(null);
                  setIsManaging((current) => !current);
                }}
              >
                {isManaging ? c.close : c.manageMembers}
              </TripButton>
            )}
          </View>
        )}
        {!!inviteUrl && !trip.archivedAt && (
          <>
            <Text style={s.muted}>{c.linkHint}</Text>
            <InvitationShare
              key={inviteUrl}
              colors={modeColors.trips}
              link={inviteUrl}
            />
          </>
        )}
      </View>
      {!trip.archivedAt && (
        <TripBudgetLink token={token} trip={trip} busy={busy} run={run} />
      )}
      <TripRemoval key={trip.id} trip={trip} trips={trips} />
    </>
  );
}

export function TripExpenses({
  trip,
  trips,
  onAdd,
  onEdit,
}: Omit<Props, "token"> & {
  onAdd: () => void;
  onEdit: (expense: TripExpense) => void;
}) {
  const { t } = useTranslation();
  const { c, memberName, money } = useTripText(trip);
  const { busy, run } = trips;
  const [deletingId, setDeletingId] = useState("");
  const canChange = (expense: TripExpense) =>
    !trip.archivedAt &&
    (trip.role === "OWNER" || expense.authorId === trip.myMemberId);
  // Who left can't see the trip, so what they settled stays as it was.
  const hasFormerMember = (expense: TripExpense) =>
    trip.archivedAt !== undefined &&
    trip.members.some(
      (member) =>
        !member.active &&
        (expense.paidBy === member.id ||
          expense.shares.some(
            (share) => share.memberId === member.id && share.amount > 0,
          )),
    );
  return (
    <>
      {!trip.archivedAt && (
        <View style={s.row}>
          <TripButton selected onPress={onAdd}>
            {c.add}
          </TripButton>
        </View>
      )}
      <View style={s.card}>
        <Text style={s.heading}>{c.expenses}</Text>
        {!trip.expenses.length && <Text style={s.muted}>{c.noData}</Text>}
        {trip.expenses.map((e) => (
          <View key={e.id} style={s.line}>
            <Text style={s.text}>
              {e.description} · {money(e.amount)}
            </Text>
            <Text style={s.muted}>
              {e.date} · {e.category} · {c.paidBy}: {memberName(e.paidBy)}
            </Text>
            {!canChange(e) ? null : hasFormerMember(e) ? (
              <Text style={s.muted}>{c.formerMemberExpense}</Text>
            ) : deletingId === e.id ? (
              <TripConfirm
                busy={busy}
                confirmLabel={c.deleteExpense}
                danger
                onCancel={() => setDeletingId("")}
                onConfirm={() =>
                  void run("deleteExpense", { expenseId: e.id }).then(
                    (ok) => ok && setDeletingId(""),
                  )
                }
                text={
                  trip.syncMode
                    ? `${c.deleteExpenseConfirm} ${c.budgetCopiesStay}`
                    : c.deleteExpenseConfirm
                }
              />
            ) : (
              <View style={s.row}>
                <TripButton onPress={() => onEdit(e)}>{c.edit}</TripButton>
                {trip.archivedAt !== undefined && (
                  <TripButton
                    danger
                    disabled={busy}
                    onPress={() => setDeletingId(e.id)}
                  >
                    {c.delete}
                  </TripButton>
                )}
              </View>
            )}
          </View>
        ))}
        {trip.hasMore && (
          <TripButton
            disabled={busy}
            onPress={() => void trips.loadMoreExpenses()}
          >
            {t("common.loadMore")}
          </TripButton>
        )}
      </View>
    </>
  );
}

export function TripBalances({ trip, trips }: Omit<Props, "token">) {
  const { c, memberName, money } = useTripText(trip);
  const { busy, run } = trips;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState(false);

  async function settle() {
    const n = amountUnits(amount, trip.currency);
    if (!from || !to || from === to || n === null || n <= 0) {
      setFormError(true);
      return;
    }
    setFormError(false);
    if (await run("settle", { from, to, amount: String(n / 10000) })) {
      setFrom("");
      setTo("");
      setAmount("");
    }
  }
  return (
    <View style={s.card}>
      <Text style={s.heading}>{c.balances}</Text>
      {trip.statistics.participants.map((p) => (
        <View key={p.memberId} style={s.line}>
          <Text style={s.text}>
            {memberName(p.memberId)} · {c.balance}: {money(p.balance)}
          </Text>
          <Text style={s.muted}>
            {c.paid}: {money(p.paid)} · {c.owed}: {money(p.share)}
          </Text>
        </View>
      ))}
      {transfersOf(trip.myMemberId, trip.statistics.participants).map(
        (transfer) => (
          <View key={`${transfer.from}-${transfer.to}`} style={s.line}>
            <Text style={s.text}>
              {memberName(transfer.from)} → {memberName(transfer.to)} ·{" "}
              {money(transfer.amount)}
            </Text>
            <MbWayPayment
              key={transfer.amount}
              amount={transfer.amount}
              colors={modeColors.trips}
              currency={trip.currency}
              disabled={busy}
              isRequest={transfer.to === trip.myMemberId}
              name={memberName(
                transfer.to === trip.myMemberId ? transfer.from : transfer.to,
              )}
              onPaid={(paid) =>
                void run("settle", {
                  from: transfer.from,
                  to: transfer.to,
                  amount: String(paid),
                })
              }
            />
          </View>
        ),
      )}
      <Text style={s.heading}>{c.settle}</Text>
      <Text style={s.text}>{c.from}</Text>
      <View style={s.row}>
        {trip.statistics.participants
          .filter((p) => p.balance < 0)
          .map((p) => (
            <TripButton
              key={p.memberId}
              selected={from === p.memberId}
              onPress={() => setFrom(p.memberId)}
            >
              {memberName(p.memberId)}
            </TripButton>
          ))}
      </View>
      <Text style={s.text}>{c.to}</Text>
      <View style={s.row}>
        {trip.statistics.participants
          .filter((p) => p.balance > 0)
          .map((p) => (
            <TripButton
              key={p.memberId}
              selected={to === p.memberId}
              onPress={() => setTo(p.memberId)}
            >
              {memberName(p.memberId)}
            </TripButton>
          ))}
      </View>
      <TripField label={c.amount} value={amount} onChange={setAmount} numeric />
      {formError && <Text style={s.error}>{c.error}</Text>}
      <TripButton selected disabled={busy} onPress={() => void settle()}>
        {c.settle}
      </TripButton>
      <Text style={s.heading}>{c.settlements}</Text>
      {!trip.settlements.length && <Text style={s.muted}>{c.noData}</Text>}
      {trip.settlements.map((x) => (
        <Text key={x.id} style={s.text}>
          {memberName(x.from)} → {memberName(x.to)} · {money(x.amount)}
        </Text>
      ))}
    </View>
  );
}
