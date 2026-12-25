import { useEffect, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "@/auth/auth-context";
import {
  forgetInvitation,
  rememberInvitation,
} from "@/features/invitations/pending-invitation";
import { useInvitationToken } from "@/features/invitations/useInvitationToken";
import { rememberLastTrip } from "@/features/modes/app-mode";
import { tripOperation } from "@/features/trips/trip-api";
import { useTripCopy } from "@/features/trips/trip-copy";
import { TripButton, tripStyles as s } from "@/features/trips/TripUi";

export default function AcceptTripInvitationScreen() {
  const token = useInvitationToken();
  // A second link opened on this screen starts over instead of keeping the
  // result of the first one.
  return <AcceptTripInvitation key={token} token={token} />;
}

function AcceptTripInvitation({ token }: { token: string | null }) {
  const c = useTripCopy();
  const { session, isLoading } = useAuth();
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (session && token) forgetInvitation();
  }, [session, token]);

  function signIn() {
    if (token) rememberInvitation("/trips/accept", token);
    router.replace("/");
  }

  async function accept() {
    if (!session || !token) return;
    setBusy(true);
    setFailed(false);
    try {
      const { id } = await tripOperation<{ id?: string }>(
        session.access_token,
        "accept",
        { token },
      );
      // The trips open in the one that was just joined.
      if (id) rememberLastTrip(id);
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
            <TripButton onPress={signIn}>{c.signIn}</TripButton>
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
