import { useCallback, useEffect, useRef, useState } from "react";
import { readLastTrip, rememberLastTrip } from "@/features/modes/app-mode";
import {
  tripFailure,
  tripOperation,
  type TripAction,
  type TripDetail,
  type TripFailure,
  type TripSummary,
} from "./trip-api";

/** The trips of the person and the one that is open. */
export function useTrips(token: string, startingTripId?: string) {
  const [list, setList] = useState<TripSummary[]>([]);
  const [tripId, setTripId] = useState("");
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [inviteUrl, setInviteUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failure, setFailure] = useState<TripFailure | null>(null);
  const openId = useRef("");
  const hasStarted = useRef(false);

  const refreshList = useCallback(async () => {
    setList(await tripOperation<TripSummary[]>(token, "list"));
  }, [token]);
  const refreshTrip = useCallback(
    async (id: string) => {
      const next = await tripOperation<TripDetail>(token, "get", {
        tripId: id,
      });
      // Another trip may have been opened while this one was loading.
      if (openId.current === id) setTrip(next);
    },
    [token],
  );

  const openTrip = useCallback(
    async (id: string) => {
      openId.current = id;
      rememberLastTrip(id);
      setTripId(id);
      setTrip(null);
      setInviteUrl("");
      setFailure(null);
      setBusy(true);
      try {
        await refreshTrip(id);
      } catch (error) {
        if (openId.current === id) setFailure(tripFailure(error));
      } finally {
        setBusy(false);
      }
    },
    [refreshTrip],
  );

  /**
   * Starts in the given trip, or in the list when it is empty. By default, in
   * the trip that was open last or in the only one there is.
   */
  const load = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      try {
        const [trips, lastTrip] = await Promise.all([
          tripOperation<TripSummary[]>(token, "list"),
          readLastTrip(),
        ]);
        if (!isCurrent()) return;
        setList(trips);
        setLoaded(true);
        const active = trips.filter((item) => !item.archivedAt);
        const first =
          startingTripId === undefined
            ? (active.find((item) => item.id === lastTrip) ??
              (active.length === 1 ? active[0] : undefined))
            : trips.find((item) => item.id === startingTripId);
        if (!hasStarted.current && first) void openTrip(first.id);
        hasStarted.current = true;
      } catch (error) {
        if (isCurrent()) setFailure(tripFailure(error));
      }
    },
    [openTrip, startingTripId, token],
  );
  useEffect(() => {
    let isCurrent = true;
    void Promise.resolve().then(() => load(() => isCurrent));
    return () => {
      isCurrent = false;
    };
  }, [load]);

  function closeTrip() {
    openId.current = "";
    setTripId("");
    setTrip(null);
    setInviteUrl("");
    setFailure(null);
    void refreshList().catch((error) => setFailure(tripFailure(error)));
  }

  async function run(
    action: TripAction,
    payload: Record<string, unknown> = {},
  ) {
    setBusy(true);
    setFailure(null);
    try {
      const result = await tripOperation<{ id?: string; url?: string }>(
        token,
        action,
        { tripId, ...payload },
      );
      if (result.url) setInviteUrl(result.url);
      if (action === "delete" || action === "leave" || action === "archive") {
        if (action !== "archive")
          setList((current) => current.filter((item) => item.id !== tripId));
        rememberLastTrip("");
        closeTrip();
      } else if (action === "create" && result.id) {
        await refreshList();
        await openTrip(result.id);
      } else {
        await Promise.all([refreshTrip(tripId), refreshList()]);
      }
      return true;
    } catch (error) {
      setFailure(tripFailure(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function loadMoreExpenses() {
    if (!trip) return;
    setBusy(true);
    setFailure(null);
    try {
      const next = await tripOperation<TripDetail>(token, "get", {
        tripId,
        offset: trip.expenses.length,
      });
      if (openId.current !== tripId) return;
      setTrip((current) =>
        current
          ? { ...next, expenses: [...current.expenses, ...next.expenses] }
          : next,
      );
    } catch (error) {
      setFailure(tripFailure(error));
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setFailure(null);
    if (tripId) void openTrip(tripId);
    else void load();
  }

  return {
    busy,
    closeTrip,
    failure,
    inviteUrl,
    list,
    loaded,
    loadMoreExpenses,
    openTrip,
    retry,
    run,
    trip,
    tripId,
  };
}

export type Trips = ReturnType<typeof useTrips>;
