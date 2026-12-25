import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { TabIcon } from "@/features/budget/workspace/TabIcon";
import { modeColors } from "@/features/modes/mode-colors";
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
  if (creating)
    return (
      <TripCreateForm trips={trips} onClose={() => onCreatingChange(false)} />
    );
  if (!list.length)
    return (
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
    );
  return (
    <>
      {list.map((trip) => (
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
      ))}
      <View style={s.row}>
        <TripButton selected onPress={() => onCreatingChange(true)}>
          {c.create}
        </TripButton>
      </View>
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
