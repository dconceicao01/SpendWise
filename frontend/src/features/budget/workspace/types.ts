export type DraftCategory = {
  categoryId?: string;
  name: string;
  percentage: string;
  /** Expense types to create with the category, from a ready-made set. */
  expenseTypes?: string[];
};
export type MovementTab = "income" | "expense" | "adjustment";
export type WorkspaceView =
  | "dashboard"
  | "movement"
  | "add"
  | "statistics"
  | "more"
  // Opened from "Home".
  | "bank"
  // Opened from "More".
  | "settlement"
  | "debts"
  | "members"
  | "savings"
  | "recurring"
  | "invoices"
  | "adjustments"
  | "budgets";
export type Destination = WorkspaceView | "profile";
export type BudgetAllocationSummary = {
  items: { categoryId: string; name: string; percentage: number }[];
  loading: boolean;
  failed: boolean;
};
