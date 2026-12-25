import { useCallback, useEffect, useRef, useState } from "react";
import { readLastTrip, rememberLastTrip } from "@/features/modes/app-mode";
import {
  tripOperation,
  type TripAction,
  type TripDetail,
  type TripSummary,
} from "./trip-api";

/** The trips of the person and the one that is open. */
export function useTrips(token: string) {
  const [list, setList] = useState<TripSummary[]>([]);
  const [tripId, setTripId] = useState("");
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [inviteUrl, setInviteUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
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
      setFailed(false);
      setBusy(true);
      try {
        await refreshTrip(id);
      } catch {
        if (openId.current === id) setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [refreshTrip],
  );

  /** Starts in the trip that was open last, or in the only one there is. */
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
        const first =
          trips.find((item) => item.id === lastTrip) ??
          (trips.length === 1 ? trips[0] : undefined);
        if (!hasStarted.current && first) void openTrip(first.id);
        hasStarted.current = true;
      } catch {
        if (isCurrent()) setFailed(true);
      }
    },
    [openTrip, token],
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
    setFailed(false);
    void refreshList().catch(() => setFailed(true));
  }

  async function run(
    action: TripAction,
    payload: Record<string, unknown> = {},
  ) {
    setBusy(true);
    setFailed(false);
    try {
      const result = await tripOperation<{ id?: string; url?: string }>(
        token,
        action,
        { tripId, ...payload },
      );
      if (result.url) setInviteUrl(result.url);
      if (action === "create" && result.id) {
        await refreshList();
        await openTrip(result.id);
      } else {
        await Promise.all([refreshTrip(tripId), refreshList()]);
      }
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function loadMoreExpenses() {
    if (!trip) return;
    setBusy(true);
    setFailed(false);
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
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setFailed(false);
    if (tripId) void openTrip(tripId);
    else void load();
  }

  return {
    busy,
    closeTrip,
    failed,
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
