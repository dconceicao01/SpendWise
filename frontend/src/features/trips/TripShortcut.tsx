import { router } from "expo-router";
import { Text, View } from "react-native";
import { useTripCopy } from "./trip-copy";
import { TripButton, tripStyles as s } from "./TripUi";

export function TripShortcut() {
  const c = useTripCopy();
  return (
    <View style={s.card}>
      <Text style={s.heading}>{c.title}</Text>
      <Text style={s.muted}>{c.intro}</Text>
      <TripButton onPress={() => router.push("/trips")}>{c.open}</TripButton>
    </View>
  );
}
