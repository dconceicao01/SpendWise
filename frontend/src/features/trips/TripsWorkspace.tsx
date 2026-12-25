import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import Svg, { Circle, Path } from "react-native-svg";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import {
  DesktopTabBar,
  MobileTabBar,
  type MobileTabItem,
} from "@/features/budget/workspace/TabBars";
import { useWorkspaceLayout } from "@/features/budget/workspace/useWorkspaceLayout";
import { AppModeSwitch } from "@/features/modes/AppModeSwitch";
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
}: {
  accessToken: string;
  onOpenBudgets: () => void;
  onSignOut: () => void;
}) {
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

  if (showProfile)
    return (
      <View style={s.profilePage}>
        <AccountSettings
          accessToken={accessToken}
          backLabel={c.back}
          onBack={closeProfile}
          onSignOut={onSignOut}
        />
      </View>
    );

  return (
    <View style={s.page}>
      <ScrollView
        key={`${tripId}-${currentTab}`}
        contentContainerStyle={[s.content, isCompact && s.contentCompact]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Hidden in forms, where changing mode would lose what was typed. */}
        {!editing && !creating ? (
          <AppModeSwitch current="trips" onChange={onOpenBudgets} />
        ) : null}
        <View style={s.header}>
          <View style={s.headerTitle}>
            <Text accessibilityRole="header" style={s.title}>
              {trip?.name ?? c.list}
            </Text>
            <Text style={s.muted}>{c.virtual}</Text>
          </View>
          <LanguageSwitcher />
          {!editing && !creating ? (
            <ProfileButton onPress={() => setShowProfile(true)} />
          ) : null}
        </View>
        {tripId && !editing ? (
          <View style={s.row}>
            <TripButton onPress={backToList}>{c.allTrips}</TripButton>
          </View>
        ) : null}
        {trip && !hasBottomMenu ? (
          <DesktopTabBar
            colors={colors}
            current={tab}
            onSelect={selectTab}
            // On wide screens the button to add is in the expenses.
            tabs={tabs.filter((item) => !item.isAdd)}
          />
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

function ProfileButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("mobileNav.profile")}
      onPress={onPress}
      style={s.profileButton}
    >
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Circle cx={12} cy={8} r={4} fill={colors.strong} />
        <Path d="M4 20c0-4 3.6-6 8-6s8 2 8 6z" fill={colors.strong} />
      </Svg>
    </Pressable>
  );
}
