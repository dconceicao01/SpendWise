import { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  DesktopTabBar,
  MobileTabBar,
  type MobileTabItem,
} from "@/features/budget/workspace/TabBars";
import { useWorkspaceLayout } from "@/features/budget/workspace/useWorkspaceLayout";
import { styles as budgetStyles } from "@/features/budget/workspace/styles";
import { ModeHeader } from "@/features/modes/ModeHeader";
import { modeColors } from "@/features/modes/mode-colors";
import { AccountSettings } from "@/features/profile/AccountSettings";
import { useAndroidBack } from "@/lib/use-android-back";
import type { TripExpense } from "./trip-api";
import { useTripCopy } from "./trip-copy";
import { useTripMoney } from "./trip-money-format";
import { TripExpenseForm } from "./TripExpenseForm";
import { TripList } from "./TripList";
import { TripButton, tripStyles as s } from "./TripUi";
import {
  TripBalances,
  TripExpenses,
  TripOverview,
  TripStatistics,
} from "./TripViews";
import { useTrips } from "./useTrips";

type Tab = "overview" | "expenses" | "balances" | "stats";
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
  const { t } = useTranslation();
  const c = useTripCopy();
  const money = useTripMoney();
  const { hasBottomMenu, isCompact } = useWorkspaceLayout();
  const trips = useTrips(accessToken);
  const { busy, failure, loaded, trip, tripId } = trips;
  const [tab, setTab] = useState<Tab>("overview");
  const [editing, setEditing] = useState<TripExpense | "new" | null>(null);
  const [creating, setCreating] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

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
  useAndroidBack(() => {
    if (showProfile) closeProfile();
    else if (editing) setEditing(null);
    else if (tripId && tab !== "overview") setTab("overview");
    else if (tripId) backToList();
    else if (creating) setCreating(false);
    else return false;
    return true;
  });

  const tabs: MobileTabItem<Tab | "add">[] = [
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
    />
  );
  // Wide screens go back to the list of trips from here, as they do to budgets.
  const desktopNavigation = hasBottomMenu ? null : (
    <DesktopTabBar<Tab | "add" | "trips" | "profile">
      colors={colors}
      current={showProfile ? "profile" : tripId ? tab : "trips"}
      onSelect={(next) => {
        if (next === "profile") {
          setShowProfile(true);
        } else {
          if (showProfile) closeProfile();
          if (next !== "trips") selectTab(next);
          else if (tripId) backToList();
        }
      }}
      tabs={[
        { key: "trips", label: c.tripsTab },
        // The button to add is in the expenses.
        ...(trip ? tabs.filter((item) => !item.isAdd) : []),
        { key: "profile", label: t("mobileNav.profile") },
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
          profile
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
          create={
            trips.list.length > 0 && !tripId && !creating
              ? { label: c.create, onPress: () => setCreating(true) }
              : undefined
          }
          isForm={Boolean(editing) || creating}
          showNotice={!editing}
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
          <TripStatistics trip={trip} />
        ) : null}
      </ScrollView>
      {trip && hasBottomMenu ? (
        <MobileTabBar
          colors={colors}
          current={currentTab}
          onSelect={selectTab}
          tabs={tabs}
        />
      ) : null}
    </View>
  );
}
