import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { DateInput } from "@/components/DateInput";
import { useTripCopy } from "./trip-copy";
import { areTripDatesValid } from "./trip-dates";
import { TripButton, tripStyles as s } from "./TripUi";
import type { Trips } from "./useTrips";

export function TripDatesForm({
  endsOn,
  hasDates,
  onClose,
  startsOn,
  trips,
}: {
  endsOn: string;
  hasDates: boolean;
  onClose: () => void;
  startsOn: string;
  trips: Pick<Trips, "busy" | "run">;
}) {
  const c = useTripCopy();
  const [first, setFirst] = useState(startsOn);
  const [last, setLast] = useState(endsOn);
  const [invalid, setInvalid] = useState(false);

  async function save(dates: {
    startsOn: string | null;
    endsOn: string | null;
  }) {
    if (await trips.run("setDates", dates)) onClose();
  }
  function submit() {
    const isValid = areTripDatesValid(first, last);
    setInvalid(!isValid);
    if (isValid) void save({ startsOn: first, endsOn: last });
  }
  return (
    <View style={styles.form}>
      <Text style={s.text}>{c.firstDay}</Text>
      <DateInput
        accessibilityLabel={c.firstDay}
        onChangeText={setFirst}
        style={styles.input}
        value={first}
      />
      <Text style={s.text}>{c.lastDay}</Text>
      <DateInput
        accessibilityLabel={c.lastDay}
        onChangeText={setLast}
        style={styles.input}
        value={last}
      />
      {invalid ? (
        <Text accessibilityRole="alert" style={s.error}>
          {c.invalidDates}
        </Text>
      ) : null}
      <View style={s.row}>
        <TripButton selected disabled={trips.busy} onPress={submit}>
          {c.save}
        </TripButton>
        {hasDates ? (
          <TripButton
            disabled={trips.busy}
            onPress={() => void save({ startsOn: null, endsOn: null })}
          >
            {c.clearDates}
          </TripButton>
        ) : null}
        <TripButton onPress={onClose}>{c.cancel}</TripButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 8 },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: "#a9b8c6",
    borderRadius: 10,
    paddingHorizontal: 12,
    color: "#182e23",
    backgroundColor: "#fff",
  },
});
