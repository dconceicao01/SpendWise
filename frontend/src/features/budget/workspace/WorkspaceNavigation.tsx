import { Text, View } from "react-native";
import type { TFunction } from "i18next";
import { modeColors } from "@/features/modes/mode-colors";
import { DesktopTabBar, MobileTabBar, type MobileTabItem } from "./TabBars";
import { Choice } from "./WorkspaceUi";
import { styles } from "./styles";
import type {
  MobileDestination,
  MovementTab,
  WorkspaceSection,
  WorkspaceView,
} from "./types";

export function MobileNavigation({
  canAddExpense,
  current,
  onSelect,
  t,
}: {
  canAddExpense: boolean;
  current: MobileDestination;
  onSelect: (destination: MobileDestination) => void;
  t: TFunction;
}) {
  const destinations: MobileTabItem<MobileDestination>[] = [
    { key: "dashboard", label: t("mobileNav.home"), icon: "home" },
    { key: "movement", label: t("mobileNav.movements"), icon: "activity" },
    ...(canAddExpense
      ? [
          {
            key: "newExpense" as const,
            label: t("mobileNav.add"),
            accessibilityLabel: t("mobileNav.addExpense"),
            icon: "add" as const,
            isAdd: true,
          },
        ]
      : []),
    { key: "statistics", label: t("mobileNav.statistics"), icon: "statistics" },
    { key: "budgets", label: t("mobileNav.budgets"), icon: "budgets" },
  ];

  return (
    <MobileTabBar
      colors={modeColors.budget}
      current={current}
      onSelect={onSelect}
      tabs={destinations}
    />
  );
}

export function DesktopNavigation({
  current,
  onSelect,
  t,
}: {
  current: MobileDestination;
  onSelect: (destination: MobileDestination) => void;
  t: TFunction;
}) {
  const destinations: {
    key: MobileDestination;
    label: string;
  }[] = [
    { key: "budgets", label: t("mobileNav.budgets") },
    { key: "movement", label: t("mobileNav.movements") },
    { key: "dashboard", label: t("mobileNav.home") },
    { key: "statistics", label: t("mobileNav.statistics") },
    { key: "profile", label: t("mobileNav.profile") },
  ];

  return (
    <DesktopTabBar
      colors={modeColors.budget}
      current={current}
      onSelect={onSelect}
      tabs={destinations}
    />
  );
}

export function SectionNavigation({
  view,
  selectedMovement,
  showSettlement = false,
  onSelect,
  t,
}: {
  view: WorkspaceView;
  selectedMovement: MovementTab;
  showSettlement?: boolean;
  onSelect: (section: WorkspaceSection) => void;
  t: TFunction;
}) {
  const sections: { key: WorkspaceSection; label: string }[] =
    view === "budgets" || view === "savings"
      ? [
          { key: "budgets", label: t("workspaceSections.budgets") },
          { key: "savings", label: t("workspaceSections.savings") },
        ]
      : view === "movement" || view === "invoices" || view === "settlement"
        ? [
            { key: "income", label: t("workspaceSections.income") },
            { key: "expense", label: t("workspaceSections.expenses") },
            { key: "adjustment", label: t("workspaceSections.adjustments") },
            { key: "invoices", label: t("workspaceSections.invoices") },
            ...(showSettlement
              ? [
                  {
                    key: "settlement" as const,
                    label: t("workspaceSections.settlement"),
                  },
                ]
              : []),
          ]
        : [];

  if (!sections.length) return null;

  return (
    <View style={styles.workspaceSectionNavigation}>
      <Text style={styles.workspaceSectionLabel}>
        {view === "budgets" || view === "savings"
          ? t("mobileNav.budgets")
          : t("mobileNav.movements")}
      </Text>
      <View style={styles.rowWrap}>
        {sections.map((section) => (
          <Choice
            key={section.key}
            label={section.label}
            selected={
              section.key === "budgets"
                ? view === "budgets"
                : section.key === "savings"
                  ? view === "savings"
                  : section.key === "invoices" || section.key === "settlement"
                    ? view === section.key
                    : view === "movement" && section.key === selectedMovement
            }
            onPress={() => onSelect(section.key)}
          />
        ))}
      </View>
    </View>
  );
}
