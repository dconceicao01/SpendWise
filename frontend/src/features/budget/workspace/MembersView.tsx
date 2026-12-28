import { BudgetInvitations } from "@/features/budget/BudgetInvitations";
import { BudgetMembers } from "@/features/budget/BudgetMembers";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";

export function MembersView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { accessToken } = workspace;
  const { selectedBudget } = workspace.data;
  if (selectedBudget?.budget_type !== "SHARED") return null;
  return (
    <>
      <BudgetMembers
        key={selectedBudget.id}
        accessToken={accessToken}
        budgetId={selectedBudget.id}
        budgetName={selectedBudget.name}
        isOwner={selectedBudget.current_user_role === "OWNER"}
      />
      <BudgetInvitations
        accessToken={accessToken}
        budgetId={selectedBudget.id}
      />
    </>
  );
}
