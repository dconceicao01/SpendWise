import { useEffect, useState } from "react";
import {
  tripOperation,
  type TripDetail,
  type TripStatisticsData,
} from "./trip-api";

/** Loads the statistics again whenever the trip was read again. */
export function useTripStatistics(token: string, trip: TripDetail) {
  const [data, setData] = useState<TripStatisticsData | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    tripOperation<TripStatisticsData>(token, "statistics", { tripId: trip.id })
      .then((next) => {
        if (!isCurrent) return;
        setData(next);
        setHasFailed(false);
      })
      .catch(() => {
        if (isCurrent) setHasFailed(true);
      });
    return () => {
      isCurrent = false;
    };
  }, [attempt, token, trip]);

  return {
    data,
    hasFailed,
    retry: () => {
      setHasFailed(false);
      setAttempt((current) => current + 1);
    },
  };
}
