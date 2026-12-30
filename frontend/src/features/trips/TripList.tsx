import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { TabIcon } from "@/features/budget/workspace/TabIcon";
import { modeColors } from "@/features/modes/mode-colors";
import type { TripSummary } from "./trip-api";
import { useTripCopy } from "./trip-copy";
import type { useTripMoney } from "./trip-money-format";
import { TripButton, TripField, tripStyles as s } from "./TripUi";
import type { Trips } from "./useTrips";

export function TripList({
  creating,
  money,
  onCreatingChange,
  trips,
}: {
  creating: boolean;
  money: ReturnType<typeof useTripMoney>;
  onCreatingChange: (creating: boolean) => void;
  trips: Trips;
}) {
  const c = useTripCopy();
  const { busy, list, openTrip } = trips;
  const [showArchived, setShowArchived] = useState(false);
  if (creating)
    return (
      <TripCreateForm trips={trips} onClose={() => onCreatingChange(false)} />
    );
  const active = list.filter((trip) => !trip.archivedAt);
  const archived = list.filter((trip) => trip.archivedAt);
  const renderTrip = (trip: TripSummary) => (
    <Pressable
      key={trip.id}
      accessibilityRole="button"
      disabled={busy}
      onPress={() => void openTrip(trip.id)}
      style={s.tripItem}
    >
      <View style={s.tripItemText}>
        <Text style={s.heading}>{trip.name}</Text>
        <Text style={s.muted}>
          {trip.memberCount} {trip.memberCount === 1 ? c.person : c.people}
        </Text>
      </View>
      <Text style={s.heading}>{money(trip.total, trip.currency)}</Text>
    </Pressable>
  );
  return (
    <>
      {active.length ? (
        <>
          {active.map(renderTrip)}
          <View style={s.row}>
            <TripButton selected onPress={() => onCreatingChange(true)}>
              {c.create}
            </TripButton>
          </View>
        </>
      ) : (
        <View style={[s.card, { alignItems: "flex-start", padding: 24 }]}>
          <View style={s.emptyIcon}>
            <TabIcon name="trip" color={modeColors.trips.strong} size={28} />
          </View>
          <Text style={s.heading}>{c.empty}</Text>
          <Text style={s.text}>{c.emptyHint}</Text>
          <TripButton selected onPress={() => onCreatingChange(true)}>
            {c.create}
          </TripButton>
        </View>
      )}
      {archived.length ? (
        <>
          <View style={s.row}>
            <TripButton onPress={() => setShowArchived((shown) => !shown)}>
              {showArchived
                ? c.hideArchived
                : `${c.archivedTrips} (${archived.length})`}
            </TripButton>
          </View>
          {showArchived ? archived.map(renderTrip) : null}
        </>
      ) : null}
    </>
  );
}

function TripCreateForm({
  onClose,
  trips,
}: {
  onClose: () => void;
  trips: Trips;
}) {
  const c = useTripCopy();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [invalid, setInvalid] = useState(false);

  async function create() {
    const code = currency.trim().toUpperCase();
    if (!name.trim() || !/^[A-Z]{3}$/.test(code)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (await trips.run("create", { name: name.trim(), currency: code }))
      onClose();
  }

  return (
    <View style={s.card}>
      <Text style={s.heading}>{c.create}</Text>
      <TripField label={c.name} value={name} onChange={setName} />
      <TripField label={c.currency} value={currency} onChange={setCurrency} />
      {invalid ? <Text style={s.error}>{c.error}</Text> : null}
      <View style={s.row}>
        <TripButton
          selected
          disabled={trips.busy}
          onPress={() => void create()}
        >
          {c.save}
        </TripButton>
        <TripButton onPress={onClose}>{c.cancel}</TripButton>
      </View>
    </View>
  );
}
