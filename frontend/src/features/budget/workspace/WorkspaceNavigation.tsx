import { Pressable, ScrollView, Text, View } from "react-native";
import type { TFunction } from "i18next";
import { Choice } from "./WorkspaceUi";
import { styles } from "./styles";
import type {
  MobileDestination,
  MovementTab,
  WorkspaceSection,
  WorkspaceView,
} from "./types";

function MobileTab({
  icon,
  label,
  accessibilityLabel = label,
  isAdd = false,
  selected,
  onPress,
}: {
  icon: string;
  label: string;
  accessibilityLabel?: string;
  isAdd?: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.mobileTab, selected && styles.mobileTabSelected]}
    >
      {isAdd ? (
        <View style={styles.mobileTabAdd}>
          <Text style={styles.mobileTabAddIcon}>{icon}</Text>
        </View>
      ) : (
        <Text
          style={[
            styles.mobileTabIcon,
            selected && styles.mobileTabIconSelected,
          ]}
        >
          {icon}
        </Text>
      )}
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[styles.mobileTabText, selected && styles.mobileTabTextSelected]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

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
  const destinations: {
    key: MobileDestination;
    label: string;
    accessibilityLabel?: string;
    icon: string;
  }[] = [
    { key: "budgets", label: t("mobileNav.budgets"), icon: "▤" },
    { key: "movement", label: t("mobileNav.movements"), icon: "↔" },
    { key: "dashboard", label: t("mobileNav.home"), icon: "⌂" },
    ...(canAddExpense
      ? [
          {
            key: "newExpense" as const,
            label: t("mobileNav.add"),
            accessibilityLabel: t("mobileNav.addExpense"),
            icon: "+",
          },
        ]
      : []),
    { key: "statistics", label: t("mobileNav.statistics"), icon: "▥" },
    { key: "profile", label: t("mobileNav.profile"), icon: "◉" },
  ];

  return (
    <View style={styles.mobileTabBar} accessibilityRole="tablist">
      {destinations.map((destination) => (
        <MobileTab
          key={destination.key}
          icon={destination.icon}
          label={destination.label}
          accessibilityLabel={destination.accessibilityLabel}
          isAdd={destination.key === "newExpense"}
          selected={current === destination.key}
          onPress={() => onSelect(destination.key)}
        />
      ))}
    </View>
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
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.desktopNavigation} accessibilityRole="tablist">
        {destinations.map((destination) => (
          <Pressable
            key={destination.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: current === destination.key }}
            onPress={() => onSelect(destination.key)}
            style={[
              styles.desktopNavigationItem,
              current === destination.key &&
                styles.desktopNavigationItemSelected,
            ]}
          >
            <Text
              style={[
                styles.desktopNavigationText,
                current === destination.key &&
                  styles.desktopNavigationTextSelected,
              ]}
            >
              {destination.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

export function SectionNavigation({
  view,
  selectedMovement,
  onSelect,
  t,
}: {
  view: WorkspaceView;
  selectedMovement: MovementTab;
  onSelect: (section: WorkspaceSection) => void;
  t: TFunction;
}) {
  const sections: { key: WorkspaceSection; label: string }[] =
    view === "budgets" || view === "savings"
      ? [
          { key: "budgets", label: t("workspaceSections.budgets") },
          { key: "savings", label: t("workspaceSections.savings") },
        ]
      : view === "movement" || view === "invoices"
        ? [
            { key: "income", label: t("workspaceSections.income") },
            { key: "expense", label: t("workspaceSections.expenses") },
            { key: "adjustment", label: t("workspaceSections.adjustments") },
            { key: "invoices", label: t("workspaceSections.invoices") },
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
                  : section.key === "invoices"
                    ? view === "invoices"
                    : view === "movement" && section.key === selectedMovement
            }
            onPress={() => onSelect(section.key)}
          />
        ))}
      </View>
    </View>
  );
}
