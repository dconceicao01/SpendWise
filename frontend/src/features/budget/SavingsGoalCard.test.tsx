import { fireEvent, render } from "@testing-library/react-native";
import { SavingsGoalCard } from "./SavingsGoalCard";
import type { SavingsGoal } from "@/lib/spendwise-api";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "pt-PT" },
  }),
}));

const goal: SavingsGoal = {
  id: "goal",
  budget_id: "budget",
  name: "Férias",
  target_amount: 1000,
  target_date: null,
  automatic_percentage: 5,
  archived_at: null,
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
};
const currency = new Intl.NumberFormat("pt-PT", {
  style: "currency",
  currency: "EUR",
});

it("shows confirmed progress and opens the goal", async () => {
  const onPress = jest.fn();
  const screen = await render(
    <SavingsGoalCard
      goal={goal}
      confirmed={250}
      estimate={30}
      periodEnd="2026-12-31"
      formatAmount={currency}
      onPress={onPress}
    />,
  );
  expect(screen.getByText("savings.confirmedTarget")).toBeTruthy();
  expect(screen.getByText("savings.periodEstimate")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("shows an open goal without a target progress bar", async () => {
  const screen = await render(
    <SavingsGoalCard
      goal={{ ...goal, target_amount: null }}
      confirmed={250}
      estimate={null}
      formatAmount={currency}
    />,
  );
  expect(screen.queryByText("savings.confirmedTarget")).toBeNull();
  // Without an estimate, the percentage is still written.
  expect(screen.getByText("savings.automaticPercentage")).toBeTruthy();
  expect(screen.getByText("savings.confirmedOpen")).toBeTruthy();
});

it("explains pending changes and hides the current-period estimate", async () => {
  const screen = await render(
    <SavingsGoalCard
      goal={{ ...goal, configuration_effective_on: "2999-01-01" }}
      confirmed={250}
      estimate={30}
      formatAmount={currency}
    />,
  );
  expect(screen.getByText("savings.configurationPending")).toBeTruthy();
  expect(screen.queryByText("savings.periodEstimate")).toBeNull();
});
