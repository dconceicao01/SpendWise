import { MovementEntryForm } from "./MovementEntryForm";
import { MovementHistory } from "./MovementHistory";
import { ExpenseSchedules, IncomeSchedules } from "./RecurringSchedules";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

export function MovementView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { tab } = workspace.navigation;

  return (
    <>
      {tab === "income" ? <IncomeSchedules workspace={workspace} /> : null}
      {tab === "expense" ? <ExpenseSchedules workspace={workspace} /> : null}
      <MovementEntryForm workspace={workspace} />
      <MovementHistory workspace={workspace} />
    </>
  );
}
