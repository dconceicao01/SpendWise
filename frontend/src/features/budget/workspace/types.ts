export type DraftCategory = {
  categoryId?: string;
  name: string;
  percentage: string;
  /** Expense types to create with the category, from a ready-made set. */
  expenseTypes?: string[];
};
export type MovementTab = "income" | "expense" | "adjustment";
export type WorkspaceView =
  | "budgets"
  | "dashboard"
  | "movement"
  | "newExpense"
  | "statistics"
  | "invoices"
  | "savings"
  | "settlement";
export type MobileDestination = WorkspaceView | "profile";
export type BudgetAllocationSummary = {
  items: { categoryId: string; name: string; percentage: number }[];
  loading: boolean;
  failed: boolean;
};
export type WorkspaceSection =
  "budgets" | "savings" | MovementTab | "invoices" | "settlement";
