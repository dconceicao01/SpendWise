import { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { useAuth } from "@/auth/auth-context";
import { tripOperation } from "@/features/trips/trip-api";
import { useTripCopy } from "@/features/trips/trip-copy";
import { TripButton, tripStyles as s } from "@/features/trips/TripUi";

export default function AcceptTripInvitation() {
  const c = useTripCopy();
  const { session, isLoading } = useAuth();
  const url = Linking.useURL();
  const token = new URLSearchParams(url?.split("#")[1] ?? "").get("token");
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [failed, setFailed] = useState(false);
  async function accept() {
    if (!session || !token) return;
    setBusy(true);
    setFailed(false);
    try {
      await tripOperation(session.access_token, "accept", { token });
      setAccepted(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={s.page}>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.card}>
          <Text style={s.title}>{c.title}</Text>
          {isLoading && <Text style={s.muted}>{c.loading}</Text>}
          {!isLoading && !session && (
            <TripButton onPress={() => router.replace("/")}>
              {c.signIn}
            </TripButton>
          )}
          {!isLoading && session && token && !accepted && (
            <TripButton selected disabled={busy} onPress={() => void accept()}>
              {c.accept}
            </TripButton>
          )}
          {!token && !isLoading && <Text style={s.error}>{c.missing}</Text>}
          {failed && (
            <Text accessibilityRole="alert" style={s.error}>
              {c.error}
            </Text>
          )}
          {accepted && (
            <>
              <Text style={s.text}>{c.accepted}</Text>
              <TripButton onPress={() => router.replace("/trips")}>
                {c.open}
              </TripButton>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
