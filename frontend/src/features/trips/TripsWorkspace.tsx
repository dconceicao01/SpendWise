import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  Share,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth/auth-context";
import { InvitationQrCode } from "@/features/invitations/InvitationQrCode";
import { useAndroidBack } from "@/lib/use-android-back";
import {
  tripOperation,
  type TripAction,
  type TripDetail,
  type TripExpense,
  type TripSummary,
} from "./trip-api";
import { useTripCopy } from "./trip-copy";
import { TripButton, TripField, tripStyles as s } from "./TripUi";
import { TripExpenseForm } from "./TripExpenseForm";
import { units } from "./trip-money";
import { TripBudgetLink } from "./TripBudgetLink";

type Tab = "overview" | "expenses" | "balances" | "stats";
export function TripsWorkspace() {
  const c = useTripCopy();
  const { t } = useTranslation();
  const { session, isLoading } = useAuth();
  const token = session?.access_token ?? "";
  const [list, setList] = useState<TripSummary[]>([]);
  const [tripId, setTripId] = useState("");
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [editing, setEditing] = useState<TripExpense | "new" | null>(null);
  const [inviteUrl, setInviteUrl] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [confirm, setConfirm] = useState<{
    action: "transfer" | "removeMember";
    id: string;
  } | null>(null);
  const [formError, setFormError] = useState(false);
  const money = (n: number) => {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: trip?.currency ?? currency,
      }).format(n);
    } catch {
      return String(n);
    }
  };
  const refreshList = useCallback(async () => {
    if (!token) return;
    const data = await tripOperation<TripSummary[]>(token, "list");
    setList(data);
    setLoaded(true);
  }, [token]);
  const refreshTrip = useCallback(
    async (id: string) => {
      const data = await tripOperation<TripDetail>(token, "get", {
        tripId: id,
      });
      setTrip(data);
    },
    [token],
  );
  useEffect(() => {
    if (!token) return;
    let active = true;
    void tripOperation<TripSummary[]>(token, "list")
      .then((data) => {
        if (active) {
          setList(data);
          setLoaded(true);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) {
          setFailed(true);
          setLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, [token]);
  async function selectTrip(id: string) {
    setTripId(id);
    setTrip(null);
    setTab("overview");
    setEditing(null);
    setInviteUrl("");
    setConfirm(null);
    setFailed(false);
    setBusy(true);
    try {
      await refreshTrip(id);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  async function run(
    action: TripAction,
    payload: Record<string, unknown> = {},
  ) {
    setBusy(true);
    setFailed(false);
    try {
      const result = await tripOperation<{ id?: string; url?: string }>(
        token,
        action,
        { tripId, ...payload },
      );
      if (result.url) setInviteUrl(result.url);
      if (action === "create" && result.id) {
        await refreshList();
        await selectTrip(result.id);
      } else {
        await Promise.all([refreshTrip(tripId), refreshList()]);
      }
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function create() {
    const code = currency.trim().toUpperCase();
    if (!name.trim() || !/^[A-Z]{3}$/.test(code)) {
      setFormError(true);
      return;
    }
    setFormError(false);
    if (await run("create", { name: name.trim(), currency: code })) {
      setCreating(false);
      setName("");
      setCurrency("EUR");
    }
  }
  async function saveExpense(payload: Record<string, unknown>) {
    if (await run("saveExpense", payload)) setEditing(null);
  }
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
  const memberName = (id: string) =>
    trip?.members.find((m) => m.id === id)?.name ?? c.member;
  const active = trip?.members.filter((m) => m.active) ?? [];
  function backToList() {
    setTripId("");
    setTrip(null);
    setEditing(null);
    setInviteUrl("");
    setFailed(false);
    void refreshList().catch(() => setFailed(true));
  }
  useAndroidBack(() => {
    if (editing) setEditing(null);
    else if (tripId) backToList();
    else if (creating) setCreating(false);
    else return false;
    return true;
  });
  function retry() {
    setFailed(false);
    void (tripId ? refreshTrip(tripId) : refreshList()).catch(() =>
      setFailed(true),
    );
  }
  return (
    <SafeAreaView style={s.page}>
      <ScrollView
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.row}>
          <TripButton onPress={() => router.replace("/")}>{c.back}</TripButton>
          {!!tripId && <TripButton onPress={backToList}>{c.list}</TripButton>}
        </View>
        <Text style={s.title}>{trip?.name ?? c.title}</Text>
        <Text style={s.muted}>{c.virtual}</Text>
        {(isLoading || (token && !loaded) || busy) && (
          <ActivityIndicator color="#285c3c" />
        )}
        {!isLoading && !token && (
          <TripButton onPress={() => router.replace("/")}>
            {c.signIn}
          </TripButton>
        )}
        {failed && (
          <View style={s.card}>
            <Text accessibilityRole="alert" style={s.error}>
              {c.error}
            </Text>
            <TripButton onPress={retry}>{c.retry}</TripButton>
          </View>
        )}
        {!!token && !tripId && (
          <>
            <View style={s.card}>
              <Text style={s.heading}>{c.list}</Text>
              {loaded && !list.length && <Text style={s.muted}>{c.empty}</Text>}
              {list.map((t) => (
                <TripButton
                  key={t.id}
                  disabled={busy}
                  onPress={() => void selectTrip(t.id)}
                >
                  {t.name} · {t.currency} · {t.memberCount} {c.members}
                </TripButton>
              ))}
            </View>
            {creating ? (
              <View style={s.card}>
                <Text style={s.heading}>{c.create}</Text>
                <TripField label={c.name} value={name} onChange={setName} />
                <TripField
                  label={c.currency}
                  value={currency}
                  onChange={setCurrency}
                />
                {formError && <Text style={s.error}>{c.error}</Text>}
                <View style={s.row}>
                  <TripButton
                    selected
                    disabled={busy}
                    onPress={() => void create()}
                  >
                    {c.save}
                  </TripButton>
                  <TripButton onPress={() => setCreating(false)}>
                    {c.cancel}
                  </TripButton>
                </View>
              </View>
            ) : (
              <TripButton
                selected
                onPress={() => {
                  setCreating(true);
                  setFormError(false);
                }}
              >
                {c.create}
              </TripButton>
            )}
          </>
        )}
        {!!token && !!tripId && trip && (
          <>
            <View style={s.row}>
              {(["overview", "expenses", "balances", "stats"] as const).map(
                (t) => (
                  <TripButton
                    key={t}
                    selected={tab === t}
                    onPress={() => {
                      setTab(t);
                      setEditing(null);
                      setFormError(false);
                    }}
                  >
                    {c[t]}
                  </TripButton>
                ),
              )}
            </View>
            {tab === "overview" && (
              <>
                <View style={s.card}>
                  <Text style={s.heading}>{c.total}</Text>
                  <Text style={s.title}>{money(trip.statistics.total)}</Text>
                  <Text style={s.heading}>{c.members}</Text>
                  {trip.members.map((m) => (
                    <View key={m.id} style={s.line}>
                      <Text style={s.text}>
                        {m.name} · {m.role === "OWNER" ? c.owner : c.member}
                      </Text>
                      {trip.role === "OWNER" &&
                        m.active &&
                        m.id !== trip.myMemberId && (
                          <View style={s.row}>
                            <TripButton
                              onPress={() =>
                                setConfirm({ action: "transfer", id: m.id })
                              }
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
                      <TripButton onPress={() => setConfirm(null)}>
                        {c.cancel}
                      </TripButton>
                    </View>
                  )}
                  {trip.role === "OWNER" && (
                    <TripButton
                      disabled={busy}
                      onPress={() => void run("invite")}
                    >
                      {c.invite}
                    </TripButton>
                  )}
                  {!!inviteUrl && (
                    <>
                      <Text style={s.muted}>{c.linkHint}</Text>
                      <Text selectable style={s.text}>
                        {inviteUrl}
                      </Text>
                      <TripButton
                        onPress={() =>
                          void Share.share({ message: inviteUrl }).catch(() =>
                            setFailed(true),
                          )
                        }
                      >
                        {c.share}
                      </TripButton>
                      <TripButton
                        onPress={() =>
                          setQrUrl(qrUrl === inviteUrl ? "" : inviteUrl)
                        }
                      >
                        {t(
                          qrUrl === inviteUrl
                            ? "invitation.hideQr"
                            : "invitation.showQr",
                        )}
                      </TripButton>
                      {qrUrl === inviteUrl && (
                        <InvitationQrCode link={inviteUrl} />
                      )}
                    </>
                  )}
                </View>
                <TripBudgetLink
                  token={token}
                  trip={trip}
                  busy={busy}
                  run={run}
                />
              </>
            )}
            {tab === "expenses" && (
              <>
                {editing ? (
                  <TripExpenseForm
                    key={editing === "new" ? "new" : editing.id}
                    members={trip.members}
                    initial={editing === "new" ? undefined : editing}
                    busy={busy}
                    onCancel={() => setEditing(null)}
                    onSave={(p) => void saveExpense(p)}
                  />
                ) : (
                  <TripButton selected onPress={() => setEditing("new")}>
                    {c.add}
                  </TripButton>
                )}
                <View style={s.card}>
                  <Text style={s.heading}>{c.expenses}</Text>
                  {!trip.expenses.length && (
                    <Text style={s.muted}>{c.noData}</Text>
                  )}
                  {trip.expenses.map((e) => (
                    <View key={e.id} style={s.line}>
                      <Text style={s.text}>
                        {e.description} · {money(e.amount)}
                      </Text>
                      <Text style={s.muted}>
                        {e.date} · {e.category} · {c.paidBy}:{" "}
                        {memberName(e.paidBy)}
                      </Text>
                      {(trip.role === "OWNER" ||
                        e.authorId === trip.myMemberId) && (
                        <TripButton onPress={() => setEditing(e)}>
                          {c.edit}
                        </TripButton>
                      )}
                    </View>
                  ))}
                  {trip.hasMore && (
                    <TripButton
                      disabled={busy}
                      onPress={() => {
                        setBusy(true);
                        setFailed(false);
                        void tripOperation<TripDetail>(token, "get", {
                          tripId,
                          offset: trip.expenses.length,
                        })
                          .then((data) =>
                            setTrip((old) =>
                              old
                                ? {
                                    ...data,
                                    expenses: [
                                      ...old.expenses,
                                      ...data.expenses,
                                    ],
                                  }
                                : data,
                            ),
                          )
                          .catch(() => setFailed(true))
                          .finally(() => setBusy(false));
                      }}
                    >
                      {c.record} +
                    </TripButton>
                  )}
                </View>
              </>
            )}
            {tab === "balances" && (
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
                <TripField
                  label={c.amount}
                  value={amount}
                  onChange={setAmount}
                  numeric
                />
                {formError && <Text style={s.error}>{c.error}</Text>}
                <TripButton
                  selected
                  disabled={busy}
                  onPress={() => void settle()}
                >
                  {c.settle}
                </TripButton>
                <Text style={s.heading}>{c.settlements}</Text>
                {!trip.settlements.length && (
                  <Text style={s.muted}>{c.noData}</Text>
                )}
                {trip.settlements.map((x) => (
                  <Text key={x.id} style={s.text}>
                    {memberName(x.from)} → {memberName(x.to)} ·{" "}
                    {money(x.amount)}
                  </Text>
                ))}
              </View>
            )}
            {tab === "stats" && (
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
            )}
            {!active.length && <Text style={s.muted}>{c.noData}</Text>}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
