import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Svg, { Circle, Path } from "react-native-svg";
import { styles } from "@/features/budget/workspace/styles";
import { useWorkspaceLayout } from "@/features/budget/workspace/useWorkspaceLayout";
import type { AppMode } from "./app-mode";
import { AppModeSwitch } from "./AppModeSwitch";
import { modeColors } from "./mode-colors";

/** The top of every main screen, the same in both modes except for the color. */
export function ModeHeader({
  mode,
  title,
  isForm,
  showProfile,
  onChangeMode,
  onOpenProfile,
  onSignOut,
  userEmail,
}: {
  mode: AppMode;
  /** Text, or what replaces it where the title can be pressed. */
  title: ReactNode;
  /** In forms, changing mode would lose what was typed. */
  isForm: boolean;
  showProfile: boolean;
  onChangeMode: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  userEmail?: string;
}) {
  const { t } = useTranslation();
  const { isCompact, hasBottomMenu } = useWorkspaceLayout();
  const { strong, soft } = modeColors[mode];
  const link = [styles.link, { color: strong }];

  return (
    <>
      {!isForm ? (
        <AppModeSwitch current={mode} onChange={onChangeMode} />
      ) : null}
      <View style={[styles.header, isCompact && styles.headerCompact]}>
        <View style={styles.headerTitle}>
          {!hasBottomMenu ? (
            <Text style={[styles.eyebrow, { color: strong }]}>SPENDWISE</Text>
          ) : null}
          {typeof title === "string" ? (
            <Text
              accessibilityRole="header"
              style={[styles.brand, isCompact && styles.brandCompact]}
            >
              {title}
            </Text>
          ) : (
            title
          )}
        </View>
        <View
          style={[
            styles.headerActions,
            isCompact && styles.headerActionsCompact,
          ]}
        >
          {showProfile ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("mobileNav.profile")}
              onPress={onOpenProfile}
              style={[styles.headerProfileButton, { backgroundColor: soft }]}
            >
              <Svg width={22} height={22} viewBox="0 0 24 24">
                <Circle cx={12} cy={8} r={4} fill={strong} />
                <Path d="M4 20c0-4 3.6-6 8-6s8 2 8 6z" fill={strong} />
              </Svg>
            </Pressable>
          ) : null}
          {!hasBottomMenu ? (
            <Pressable
              onPress={onSignOut}
              accessibilityRole="button"
              accessibilityLabel={t("common.signOut")}
            >
              <Text style={link}>{t("common.signOut")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {userEmail && !hasBottomMenu ? (
        <Text style={styles.muted}>{userEmail}</Text>
      ) : null}
    </>
  );
}
