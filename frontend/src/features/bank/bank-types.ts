export type BankAccount = {
  id: string;
  name: string;
  last_four: string | null;
  currency_code: string;
  /** Null until its owner chooses whether to connect it. */
  enabled: boolean | null;
  budget_id: string | null;
  paid_by_me: boolean;
};

export type BankConnection = {
  id: string;
  bank_name: string;
  bank_country: string;
  valid_until: string;
  last_synced_at: string | null;
  accounts: BankAccount[];
};

/** What a waiting transaction most likely is. */
export type BankSuggestion = {
  kind:
    | "OWN_TRANSFER"
    | "CASH"
    | "RECURRING"
    | "DUPLICATE"
    | "OTHER_MEMBER"
    | "REFUND"
    | "DEBT"
    | "SETTLEMENT"
    | "INCOME"
    | "EXPENSE";
  /** Sure enough to be confirmed together with others. */
  ready: boolean;
  budget_id?: string;
  budget_name?: string;
  is_shared?: boolean;
  paid_by_member_id?: string | null;
  category_id?: string;
  category_name?: string;
  label_id?: string;
  label_name?: string;
  options?: {
    category_id: string;
    category_name: string;
    /** Only when the category has a single expense type. */
    label_id: string | null;
  }[];
  link_kind?: string;
  link_id?: string;
  match_title?: string | null;
  match_on?: string;
  match_amount?: number;
  member_name?: string | null;
  member_id?: string;
  person_id?: string;
  expense_id?: string;
};

export type BankTransaction = {
  id: string;
  direction: "IN" | "OUT";
  amount: number;
  currency_code: string;
  occurred_on: string;
  counterparty: string;
  account_name: string;
  suggestion: BankSuggestion;
};

export type BankNotices = {
  frequency: "EACH" | "DAILY" | "NEVER";
  hide_amounts: boolean;
};

export type BankOverview =
  | { available: false }
  | {
      available: true;
      has_access: boolean;
      connections: BankConnection[];
      notices: BankNotices;
      transactions: BankTransaction[];
    };

export type BankAnswer = {
  action:
    | "EXPENSE"
    | "INCOME"
    | "TRIP"
    | "LINK"
    | "REFUND"
    | "DEBT"
    | "SETTLEMENT"
    | "IGNORE"
    | "NOT_THE_SAME";
  details?: Partial<
    Pick<
      BankSuggestion,
      | "budget_id"
      | "category_id"
      | "label_id"
      | "paid_by_member_id"
      | "link_kind"
      | "link_id"
      | "expense_id"
      | "person_id"
      | "member_id"
    >
  > & { remember?: boolean; trip_id?: string; category?: string };
};

/** What the phone announces. Empty when there is nothing new. */
export type BankNotice = {
  count?: number;
  /** Already seen but unanswered: a reminder, at most once a day. */
  waiting?: number;
  hide_amounts?: boolean;
  currency_code?: string;
  money_out?: number;
  money_in?: number;
  permission_ends_on?: string;
};
