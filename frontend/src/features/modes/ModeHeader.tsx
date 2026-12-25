import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Svg, { Circle, Path } from "react-native-svg";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { styles } from "@/features/budget/workspace/styles";
import { useWorkspaceLayout } from "@/features/budget/workspace/useWorkspaceLayout";
import type { AppMode } from "./app-mode";
import { AppModeSwitch } from "./AppModeSwitch";
import { modeColors } from "./mode-colors";

/** The top of every main screen, the same in both modes except for the color. */
export function ModeHeader({
  mode,
  title,
  create,
  isForm,
  showNotice,
  showProfile,
  onChangeMode,
  onOpenProfile,
  onSignOut,
  userEmail,
}: {
  mode: AppMode;
  title: string;
  /** Shown on wide screens. */
  create?: { label: string; onPress: () => void };
  /** In forms, changing mode would lose what was typed. */
  isForm: boolean;
  showNotice: boolean;
  /** Only where there is a bottom menu; wide screens have a profile tab. */
  showProfile: boolean;
  onChangeMode: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  userEmail?: string;
}) {
  const { t } = useTranslation();
  const { isCompact, hasBottomMenu } = useWorkspaceLayout();
  const [isNoticeOpen, setIsNoticeOpen] = useState(false);
  const { strong, soft, border } = modeColors[mode];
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
          <Text
            accessibilityRole="header"
            style={[styles.brand, isCompact && styles.brandCompact]}
          >
            {title}
          </Text>
        </View>
        <View
          style={[
            styles.headerActions,
            isCompact && styles.headerActionsCompact,
          ]}
        >
          <LanguageSwitcher color={strong} />
          {!hasBottomMenu && create ? (
            <Pressable
              accessibilityRole="button"
              onPress={create.onPress}
              style={styles.headerCreateButton}
            >
              <Text style={link}>{create.label}</Text>
            </Pressable>
          ) : null}
          {hasBottomMenu && showProfile ? (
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
      {showNotice ? (
        <View
          style={[
            styles.disclaimer,
            hasBottomMenu && styles.disclaimerCompact,
            { backgroundColor: soft, borderColor: border },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: isNoticeOpen }}
            onPress={() => setIsNoticeOpen((current) => !current)}
            style={styles.disclaimerToggle}
          >
            <Text style={[styles.disclaimerTitle, { color: strong }]}>
              {t("budget.virtualTitle")}
            </Text>
            <Text style={link}>
              {isNoticeOpen ? t("schedule.collapse") : t("schedule.expand")}
            </Text>
          </Pressable>
          {isNoticeOpen ? (
            <Text style={styles.disclaimerText}>
              {t("budget.virtualNotice")}
            </Text>
          ) : null}
        </View>
      ) : null}
    </>
  );
}
