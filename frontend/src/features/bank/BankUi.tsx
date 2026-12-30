import type { ReactNode } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { styles } from "@/features/budget/workspace/styles";
import { bankStyles } from "./bank-styles";

/** A page of the connection, with the way back to the one before. */
export function BankPage({
  back,
  children,
  title,
  badge,
}: {
  back?: { title: string; onPress: () => void };
  children: ReactNode;
  title: string;
  badge?: string;
}) {
  const { t } = useTranslation();
  return (
    <SafeAreaView style={bankStyles.safeArea}>
      <ScrollView
        contentContainerStyle={bankStyles.page}
        keyboardShouldPersistTaps="handled"
      >
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("more.backTo", { title: back.title })}
            hitSlop={8}
            onPress={back.onPress}
            style={styles.backLink}
          >
            <Text style={styles.link}>‹ {back.title}</Text>
          </Pressable>
        ) : null}
        <View style={bankStyles.heading}>
          <Text accessibilityRole="header" style={bankStyles.title}>
            {title}
          </Text>
          {badge ? <Text style={bankStyles.badge}>{badge}</Text> : null}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function SwitchRow({
  title,
  hint,
  isFirst,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  isFirst?: boolean;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={[bankStyles.row, isFirst && bankStyles.rowFirst]}>
      <View style={bankStyles.rowText}>
        <Text style={bankStyles.rowTitle}>{title}</Text>
        {hint ? <Text style={styles.muted}>{hint}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={title}
        onValueChange={onChange}
        thumbColor="#fff"
        trackColor={{ false: "#bdcbbf", true: "#285c3c" }}
        value={value}
        // The website colours it on its own when it is on.
        {...(Platform.OS === "web" ? { activeThumbColor: "#fff" } : {})}
      />
    </View>
  );
}

export function ReplyButton({
  label,
  isMain,
  disabled,
  onPress,
}: {
  label: string;
  isMain?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        bankStyles.reply,
        isMain && bankStyles.replyMain,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[bankStyles.replyText, isMain && bankStyles.replyMainText]}>
        {label}
      </Text>
    </Pressable>
  );
}
