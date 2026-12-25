import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { InvitationShare } from "@/features/invitations/InvitationShare";
import { modeColors } from "@/features/modes/mode-colors";
import type { TripDetail, TripExpense } from "./trip-api";
import { useTripCopy } from "./trip-copy";
import { units } from "./trip-money";
import { useTripMoney } from "./trip-money-format";
import { TripBudgetLink } from "./TripBudgetLink";
import { TripButton, TripField, tripStyles as s } from "./TripUi";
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
  const [confirm, setConfirm] = useState<{
    action: "transfer" | "removeMember";
    id: string;
  } | null>(null);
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
              {m.name} · {m.role === "OWNER" ? c.owner : c.member}
            </Text>
            {trip.role === "OWNER" && m.active && m.id !== trip.myMemberId && (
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
          <TripButton disabled={busy} onPress={() => void run("invite")}>
            {c.invite}
          </TripButton>
        )}
        {!!inviteUrl && (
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
      <TripBudgetLink token={token} trip={trip} busy={busy} run={run} />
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
  const { busy } = trips;
  return (
    <>
      <View style={s.row}>
        <TripButton selected onPress={onAdd}>
          {c.add}
        </TripButton>
      </View>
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
            {(trip.role === "OWNER" || e.authorId === trip.myMemberId) && (
              <TripButton onPress={() => onEdit(e)}>{c.edit}</TripButton>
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
    const n = units(amount);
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

export function TripStatistics({ trip }: { trip: TripDetail }) {
  const { c, money } = useTripText(trip);
  return (
    <View style={s.card}>
      <Text style={s.heading}>{c.byCategory}</Text>
      {!trip.statistics.categories.length && (
        <Text style={s.muted}>{c.noData}</Text>
      )}
      {trip.statistics.categories.map((x) => (
        <View key={x.name} style={s.line}>
          <Text style={s.text}>
            {x.name} · {money(x.amount)}
          </Text>
          <View style={s.track}>
            <View
              style={[
                s.bar,
                {
                  width: `${trip.statistics.total ? Math.min(100, (x.amount / trip.statistics.total) * 100) : 0}%`,
                },
              ]}
            />
          </View>
        </View>
      ))}
      <Text style={s.heading}>{c.byDay}</Text>
      {trip.statistics.days.map((x) => (
        <Text key={x.date} style={s.text}>
          {x.date} · {money(x.amount)}
        </Text>
      ))}
    </View>
  );
}
