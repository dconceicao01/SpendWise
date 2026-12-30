import { useTranslation } from "react-i18next";
import { modeColors } from "@/features/modes/mode-colors";
import { DesktopTabBar, MobileTabBar, type TabItem } from "./TabBars";
import type { Destination } from "./types";
import { useWorkspaceLayout } from "./useWorkspaceLayout";

const mainViews: Destination[] = ["dashboard", "movement", "add", "statistics"];

/** The same menu everywhere: at the bottom on phones, at the top on computers. */
export function WorkspaceNavigation({
  canAdd,
  current,
  onSelect,
}: {
  canAdd: boolean;
  current: Destination;
  onSelect: (destination: Destination) => void;
}) {
  const { t } = useTranslation();
  const { hasBottomMenu } = useWorkspaceLayout();
  const tabs: TabItem<Destination>[] = [
    { key: "dashboard", label: t("mobileNav.home"), icon: "home" },
    { key: "movement", label: t("mobileNav.movements"), icon: "activity" },
    ...(canAdd
      ? [
          {
            key: "add" as const,
            label: t("mobileNav.add"),
            accessibilityLabel: t("mobileNav.addMovement"),
            icon: "add" as const,
            isAdd: true,
          },
        ]
      : []),
    { key: "statistics", label: t("mobileNav.statistics"), icon: "statistics" },
    { key: "more", label: t("mobileNav.more"), icon: "more" },
  ];
  const TabBar = hasBottomMenu ? MobileTabBar : DesktopTabBar;
  return (
    <TabBar
      colors={modeColors.budget}
      current={
        current === "profile" || mainViews.includes(current)
          ? current
          : // Opened from "Home". Every other screen is opened from "More".
            current === "bank"
            ? "dashboard"
            : "more"
      }
      onSelect={onSelect}
      tabs={tabs}
    />
  );
}
