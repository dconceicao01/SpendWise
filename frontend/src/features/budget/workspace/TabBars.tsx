import { Pressable, ScrollView, Text, View } from "react-native";
import type { ModeColors } from "@/features/modes/mode-colors";
import { TabIcon, type TabIconName } from "./TabIcon";
import { styles } from "./styles";

export type TabItem<Key extends string> = {
  key: Key;
  label: string;
  accessibilityLabel?: string;
  icon: TabIconName;
  isAdd?: boolean;
};

export function MobileTabBar<Key extends string>({
  colors,
  current,
  onSelect,
  tabs,
}: {
  colors: ModeColors;
  current: Key;
  onSelect: (key: Key) => void;
  tabs: TabItem<Key>[];
}) {
  return (
    <View style={styles.mobileTabBar} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const selected = tab.key === current;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityLabel={tab.accessibilityLabel ?? tab.label}
            aria-selected={selected}
            onPress={() => onSelect(tab.key)}
            style={[
              styles.mobileTab,
              selected && { backgroundColor: colors.soft },
            ]}
          >
            {tab.isAdd ? (
              <View
                style={[
                  styles.mobileTabAdd,
                  { backgroundColor: colors.strong },
                ]}
              >
                <TabIcon
                  name={tab.icon}
                  color="#fff"
                  size={18}
                  strokeWidth={2.5}
                />
              </View>
            ) : (
              <TabIcon
                name={tab.icon}
                color={selected ? colors.strong : "#627168"}
                strokeWidth={selected ? 2.25 : 1.75}
              />
            )}
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[
                styles.mobileTabText,
                selected && styles.tabTextSelected,
                selected && { color: colors.strong },
              ]}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function DesktopTabBar<Key extends string>({
  colors,
  current,
  onSelect,
  tabs,
}: {
  colors: ModeColors;
  current: Key;
  onSelect: (key: Key) => void;
  tabs: TabItem<Key>[];
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.desktopNavigationScroll}
    >
      <View style={styles.desktopNavigation} accessibilityRole="tablist">
        {tabs.map((tab) => {
          const selected = tab.key === current;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityLabel={tab.accessibilityLabel ?? tab.label}
              aria-selected={selected}
              onPress={() => onSelect(tab.key)}
              style={[
                styles.desktopNavigationItem,
                selected && { backgroundColor: colors.soft },
                tab.isAdd && styles.desktopNavigationAdd,
                tab.isAdd && { backgroundColor: colors.strong },
              ]}
            >
              {tab.isAdd ? (
                <View style={styles.desktopNavigationIcon}>
                  <TabIcon
                    name={tab.icon}
                    color="#fff"
                    size={16}
                    strokeWidth={2.5}
                  />
                </View>
              ) : null}
              <Text
                style={[
                  styles.desktopNavigationText,
                  selected && styles.tabTextSelected,
                  selected && { color: colors.strong },
                  tab.isAdd && styles.desktopNavigationAddText,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
