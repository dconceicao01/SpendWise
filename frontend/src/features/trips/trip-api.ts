import { getRuntimeConfig } from "@/lib/runtime-config";

export type TripAction =
  | "list"
  | "get"
  | "create"
  | "invite"
  | "accept"
  | "saveExpense"
  | "link"
  | "sync"
  | "unlink"
  | "settle"
  | "setDates"
  | "statistics"
  | "archive"
  | "restore"
  | "delete"
  | "leave"
  | "deleteExpense"
  | "transfer"
  | "removeMember";

export type TripSummary = {
  id: string;
  name: string;
  currency: string;
  role: "OWNER" | "MEMBER";
  total: number;
  memberCount: number;
  /** Missing while the database can't archive trips yet. */
  archivedAt?: string | null;
};
export type TripMember = {
  id: string;
  name: string;
  role: "OWNER" | "MEMBER";
  active: boolean;
};
export type TripExpense = {
  id: string;
  authorId: string;
  paidBy: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  shares: { memberId: string; amount: number }[];
};
export type TripDetail = Omit<TripSummary, "total" | "memberCount"> & {
  myMemberId: string;
  /** Only the owner, when nobody else has records in the trip. */
  canDelete?: boolean;
  /** Both or neither. Missing while the database has no trip dates yet. */
  startsOn?: string | null;
  endsOn?: string | null;
  syncMode: "PERSONAL" | "SHARED" | null;
  members: TripMember[];
  expenses: TripExpense[];
  hasMore: boolean;
  statistics: {
    total: number;
    categories: { name: string; amount: number }[];
    days: { date: string; amount: number }[];
    participants: {
      memberId: string;
      paid: number;
      share: number;
      balance: number;
    }[];
  };
  settlements: { id: string; from: string; to: string; amount: number }[];
  links: {
    id: string;
    budgetId: string;
    categoryId: string;
    labelId: string;
    active: boolean;
    pending: number;
  }[];
};

export type TripStatisticsExpense = {
  id: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  /** The share of the person who is signed in. */
  mine: number;
};
/** Without dates of its own, a trip goes from its first to its last expense. */
export type OtherTrip = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  mine: number;
  mineDuring: number;
  lastSpentOn: string | null;
};
export type TripStatisticsData = {
  /** All of them, unlike the ones in the trip, which come in pages. */
  expenses: TripStatisticsExpense[];
  /** The latest ones in the same currency. */
  otherTrips: OtherTrip[];
};

export class TripRequestError extends Error {
  constructor(
    readonly action: TripAction,
    readonly status: number,
  ) {
    super(`Trip request failed (${status})`);
  }
}

/** Why a request failed, as far as the person can do something about it. */
export type TripFailure = "account" | "forbidden" | "invalid" | "unavailable";

export function tripFailure(error: unknown): TripFailure {
  if (!(error instanceof TripRequestError)) return "unavailable";
  // Anyone signed in may list their trips, unless their profile is missing.
  if (error.status === 403)
    return error.action === "list" ? "account" : "forbidden";
  return error.status === 400 || error.status === 409
    ? "invalid"
    : "unavailable";
}

export async function tripOperation<T>(
  token: string,
  action: TripAction,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const base = getRuntimeConfig().apiUrl;
  if (!base) throw new Error("API unavailable");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(
      `${base.replace(/\/$/, "")}/api/v1/trips/operations`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action, payload }),
        signal: controller.signal,
      },
    );
    if (!response.ok) throw new TripRequestError(action, response.status);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}
