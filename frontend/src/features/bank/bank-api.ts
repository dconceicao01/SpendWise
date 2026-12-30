import { Platform } from "react-native";
import { request } from "@/lib/spendwise-api";
import type {
  BankAnswer,
  BankNotice,
  BankNotices,
  BankOverview,
} from "./bank-types";

const send = (method: "POST" | "PUT", body?: unknown): RequestInit => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

/** Every change answers with the updated connections and waiting list. */
export const bankApi = {
  overview: (token: string) => request<BankOverview>(token, "/bank"),
  refresh: (token: string) =>
    request<BankOverview>(token, "/bank/refresh", send("POST")),
  banks: (token: string) => request<string[]>(token, "/bank/banks"),
  /** Where the person signs in at the bank. */
  connect: (token: string, bankName: string, language: string) =>
    request<{ url: string }>(
      token,
      "/bank/connections",
      send("POST", {
        bank_name: bankName,
        client: Platform.OS === "web" ? "WEB" : "APP",
        language: language.slice(0, 2),
      }),
    ),
  complete: (token: string, state: string, code: string) =>
    request<BankOverview & { connection_id: string }>(
      token,
      "/bank/connections/complete",
      send("POST", { state, code }),
    ),
  saveAccounts: (
    token: string,
    connectionId: string,
    accounts: {
      id: string;
      enabled: boolean;
      budget_id: string | null;
      paid_by_me: boolean;
    }[],
    includePast: boolean,
  ) =>
    request<BankOverview>(
      token,
      `/bank/connections/${connectionId}/accounts`,
      send("PUT", { accounts, include_past: includePast }),
    ),
  disconnect: (token: string, connectionId: string) =>
    request<BankOverview>(token, `/bank/connections/${connectionId}`, {
      method: "DELETE",
    }),
  saveNotices: (token: string, notices: BankNotices) =>
    request<BankOverview>(token, "/bank/notices", send("PUT", notices)),
  takeNotice: (token: string) =>
    request<BankNotice>(token, "/bank/notices/take", send("POST")),
  answer: (token: string, transactionId: string, answer: BankAnswer) =>
    request<BankOverview>(
      token,
      `/bank/transactions/${transactionId}/answer`,
      send("POST", answer),
    ),
  confirm: (token: string, ids: string[]) =>
    request<BankOverview>(
      token,
      "/bank/transactions/confirm",
      send("POST", { ids }),
    ),
};
