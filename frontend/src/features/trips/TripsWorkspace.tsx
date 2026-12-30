import { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import {
  DesktopTabBar,
  MobileTabBar,
  type TabItem,
} from "@/features/budget/workspace/TabBars";
import { useWorkspaceLayout } from "@/features/budget/workspace/useWorkspaceLayout";
import { styles as budgetStyles } from "@/features/budget/workspace/styles";
import { setAppMode } from "@/features/modes/app-mode";
import { ModeHeader } from "@/features/modes/ModeHeader";
import { modeColors } from "@/features/modes/mode-colors";
import { AccountSettings } from "@/features/profile/AccountSettings";
import { getStartingPlace, startAt } from "@/lib/app-place";
import { useAndroidBack } from "@/lib/use-android-back";
import { useBrowserHistory } from "@/lib/use-browser-history";
import type { TripExpense } from "./trip-api";
import { useTripCopy } from "./trip-copy";
import { useTripMoney } from "./trip-money-format";
import { TripExpenseForm } from "./TripExpenseForm";
import { TripList } from "./TripList";
import { TripButton, tripStyles as s } from "./TripUi";
import { TripStatistics } from "./TripStatistics";
import { TripBalances, TripExpenses, TripOverview } from "./TripViews";
import { useTrips } from "./useTrips";

type Tab = "overview" | "expenses" | "balances" | "stats";
/** What identifies a screen, to be able to go back to it. */
type TripPlace = {
  tab: Tab;
  tripId: string;
  profile: boolean;
  isForm: boolean;
};
const colors = modeColors.trips;

export function TripsWorkspace({
  accessToken,
  onOpenBudgets,
  onSignOut,
  userEmail,
}: {
  accessToken: string;
  onOpenBudgets: () => void;
  onSignOut: () => void;
  userEmail?: string;
}) {
  const c = useTripCopy();
  const money = useTripMoney();
  const { hasBottomMenu, isCompact } = useWorkspaceLayout();
  const [start] = useState(
    () => getStartingPlace("trips")?.place as Partial<TripPlace> | undefined,
  );
  const trips = useTrips(accessToken, start?.tripId);
  const { busy, failure, loaded, trip, tripId } = trips;
  const [tab, setTab] = useState<Tab>(start?.tab ?? "overview");
  const [editing, setEditing] = useState<TripExpense | "new" | null>(null);
  const [creating, setCreating] = useState(false);
  const [showProfile, setShowProfile] = useState(start?.profile ?? false);

  function selectTab(next: Tab | "add") {
    setShowProfile(false);
    setEditing(next === "add" ? "new" : null);
    setTab(next === "add" ? "expenses" : next);
  }
  function closeProfile() {
    setShowProfile(false);
    // Saving the profile may be what was missing.
    if (failure === "account") trips.retry();
  }
  function backToList() {
    setTab("overview");
    setEditing(null);
    trips.closeTrip();
  }
  const place: TripPlace = {
    tab,
    tripId,
    profile: showProfile,
    isForm: Boolean(editing) || creating,
  };
  useBrowserHistory(loaded ? { mode: "trips", place } : null, (saved) => {
    if (saved.mode !== "trips") {
      startAt(saved);
      setAppMode("budget");
      return;
    }
    const next = saved.place as TripPlace;
    setEditing(null);
    setCreating(false);
    setShowProfile(next.profile);
    setTab(next.tab);
    if (next.tripId === tripId) return;
    if (next.tripId) void trips.openTrip(next.tripId);
    else trips.closeTrip();
  });
  useAndroidBack(() => {
    if (showProfile) closeProfile();
    else if (editing) setEditing(null);
    else if (tripId && tab !== "overview") setTab("overview");
    else if (tripId) backToList();
    else if (creating) setCreating(false);
    else return false;
    return true;
  });

  const allTabs: TabItem<Tab | "add">[] = [
    { key: "overview", label: c.overview, icon: "trip" },
    { key: "expenses", label: c.expenses, icon: "receipt" },
    {
      key: "add",
      label: c.addShort,
      accessibilityLabel: c.addTripExpense,
      icon: "add",
      isAdd: true,
    },
    { key: "balances", label: c.balances, icon: "activity" },
    { key: "stats", label: c.stats, icon: "statistics" },
  ];
  const tabs = trip?.archivedAt
    ? allTabs.filter((item) => item.key !== "add")
    : allTabs;
  const failureText = {
    account: c.accountError,
    forbidden: c.forbiddenError,
    invalid: c.error,
    unavailable: c.unavailableError,
  };
  const currentTab = editing === "new" ? "add" : tab;

  const profile = (
    <AccountSettings
      accessToken={accessToken}
      backLabel={c.back}
      languageColor={colors.strong}
      onBack={closeProfile}
      onSignOut={onSignOut}
      showBack={!hasBottomMenu || !trip}
    />
  );
  const mobileNavigation =
    trip && hasBottomMenu ? (
      <MobileTabBar<Tab | "add" | "profile">
        colors={colors}
        current={showProfile ? "profile" : currentTab}
        onSelect={(next) => {
          if (next !== "profile") selectTab(next);
        }}
        tabs={tabs}
      />
    ) : null;
  // Wide screens go back to the list of trips from here, as they do to budgets.
  const desktopNavigation = hasBottomMenu ? null : (
    <DesktopTabBar<Tab | "add" | "trips" | "profile">
      colors={colors}
      current={showProfile ? "profile" : tripId ? currentTab : "trips"}
      onSelect={(next) => {
        if (next === "profile") return;
        if (showProfile) closeProfile();
        if (next !== "trips") selectTab(next);
        else if (tripId) backToList();
      }}
      tabs={[
        { key: "trips", label: c.tripsTab, icon: "trip" },
        ...(trip ? tabs : []),
      ]}
    />
  );

  if (showProfile)
    return (
      <View style={budgetStyles.mobileWorkspaceShell}>
        {desktopNavigation ? (
          <ScrollView
            contentContainerStyle={budgetStyles.page}
            keyboardShouldPersistTaps="handled"
          >
            {desktopNavigation}
            {profile}
          </ScrollView>
        ) : (
          <>
            {profile}
            {mobileNavigation}
          </>
        )}
      </View>
    );

  return (
    <View style={s.page}>
      <ScrollView
        key={`${tripId}-${currentTab}`}
        contentContainerStyle={[s.content, isCompact && s.contentCompact]}
        keyboardShouldPersistTaps="handled"
      >
        <ModeHeader
          mode="trips"
          title={trip?.name ?? c.list}
          isForm={Boolean(editing) || creating}
          showProfile={!editing && !creating}
          onChangeMode={onOpenBudgets}
          onOpenProfile={() => setShowProfile(true)}
          onSignOut={onSignOut}
          userEmail={userEmail}
        />
        {!creating ? desktopNavigation : null}
        {tripId && !editing && hasBottomMenu ? (
          <View style={s.row}>
            <TripButton onPress={backToList}>{c.allTrips}</TripButton>
          </View>
        ) : null}
        {(!loaded && !failure) || busy ? (
          <ActivityIndicator color={colors.strong} />
        ) : null}
        {failure ? (
          <View style={s.card}>
            <Text accessibilityRole="alert" style={s.error}>
              {failureText[failure]}
            </Text>
            <View style={s.row}>
              {failure === "account" ? (
                <TripButton selected onPress={() => setShowProfile(true)}>
                  {c.openProfile}
                </TripButton>
              ) : null}
              <TripButton onPress={trips.retry}>{c.retry}</TripButton>
            </View>
          </View>
        ) : null}
        {loaded && !tripId ? (
          <TripList
            creating={creating}
            money={money}
            onCreatingChange={setCreating}
            trips={trips}
          />
        ) : null}
        {trip && editing ? (
          <TripExpenseForm
            key={editing === "new" ? "new" : editing.id}
            tripName={trip.name}
            currency={trip.currency}
            members={trip.members}
            initial={editing === "new" ? undefined : editing}
            busy={busy}
            onCancel={() => setEditing(null)}
            onSave={(payload) =>
              void trips
                .run("saveExpense", payload)
                .then((saved) => saved && setEditing(null))
            }
          />
        ) : null}
        {trip && !editing && tab === "overview" ? (
          <TripOverview token={accessToken} trip={trip} trips={trips} />
        ) : null}
        {trip && !editing && tab === "expenses" ? (
          <TripExpenses
            trip={trip}
            trips={trips}
            onAdd={() => selectTab("add")}
            onEdit={setEditing}
          />
        ) : null}
        {trip && !editing && tab === "balances" ? (
          <TripBalances trip={trip} trips={trips} />
        ) : null}
        {trip && !editing && tab === "stats" ? (
          <TripStatistics token={accessToken} trip={trip} trips={trips} />
        ) : null}
      </ScrollView>
      {mobileNavigation}
    </View>
  );
}
