import { useState } from "react";
import { Text, View } from "react-native";
import { currencyDecimals } from "@/lib/money";
import type { TripDetail } from "./trip-api";
import { useTripCopy } from "./trip-copy";
import { TripButton, TripConfirm, tripStyles as s } from "./TripUi";
import type { Trips } from "./useTrips";

/** The ways out of a trip: archive it, delete it or leave it. */
export function TripRemoval({
  trip,
  trips,
}: {
  trip: TripDetail;
  trips: Trips;
}) {
  const c = useTripCopy();
  const { busy, run } = trips;
  const [confirm, setConfirm] = useState<"archive" | "delete" | "leave" | null>(
    null,
  );
  // The database can't do any of this yet.
  if (trip.archivedAt === undefined) return null;

  const isOwner = trip.role === "OWNER";
  const hasOthers = trip.members.some(
    (member) => member.active && member.id !== trip.myMemberId,
  );
  const balance =
    trip.statistics.participants.find(
      (participant) => participant.memberId === trip.myMemberId,
    )?.balance ?? 0;
  // Less than the smallest coin can't be settled.
  const isSettled = Math.abs(balance) < 10 ** -currencyDecimals(trip.currency);
  const question = {
    archive: hasOthers ? c.archiveConfirmGroup : c.archiveConfirm,
    delete: trip.syncMode
      ? `${c.deleteTripConfirm} ${c.budgetCopiesStay}`
      : c.deleteTripConfirm,
    leave: c.leaveConfirm,
  };
  const label = {
    archive: c.archive,
    delete: c.deleteTrip,
    leave: c.leave,
  };

  if (confirm)
    return (
      <View style={s.card}>
        <TripConfirm
          busy={busy}
          confirmLabel={label[confirm]}
          danger={confirm !== "archive"}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void run(confirm)}
          text={question[confirm]}
        />
      </View>
    );

  const hints = isOwner
    ? [
        !trip.canDelete && c.cannotDelete,
        hasOthers && c.transferToLeave,
      ].filter(Boolean)
    : isSettled
      ? []
      : [c.settleToLeave];
  return (
    <View style={s.card}>
      <View style={s.row}>
        {isOwner && !trip.archivedAt ? (
          <TripButton disabled={busy} onPress={() => setConfirm("archive")}>
            {c.archive}
          </TripButton>
        ) : null}
        {isOwner && trip.canDelete ? (
          <TripButton
            danger
            disabled={busy}
            onPress={() => setConfirm("delete")}
          >
            {c.deleteTrip}
          </TripButton>
        ) : null}
        {!isOwner ? (
          <TripButton
            danger
            disabled={busy || !isSettled}
            onPress={() => setConfirm("leave")}
          >
            {c.leave}
          </TripButton>
        ) : null}
      </View>
      {hints.length ? <Text style={s.muted}>{hints.join(" ")}</Text> : null}
    </View>
  );
}
