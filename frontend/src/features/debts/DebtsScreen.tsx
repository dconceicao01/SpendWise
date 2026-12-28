import type { ReactNode } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth/auth-context";
import {
  ActionButton,
  InlineLoadFailure,
  SecondaryActionButton,
} from "@/features/budget/workspace/WorkspaceUi";
import { styles } from "@/features/budget/workspace/styles";
import { useWorkspaceLayout } from "@/features/budget/workspace/useWorkspaceLayout";
import type { DebtList } from "@/lib/spendwise-api";
import { useDebts, type Debts } from "./useDebts";

type Content = (list: DebtList, debts: Debts) => ReactNode;

/** Frame shared by the list of people and the page of each person. */
export function DebtsScreen({
  backLabel,
  header,
  onBack,
  children,
}: {
  backLabel: string;
  header?: ReactNode;
  onBack: () => void;
  /** Called once the debts are loaded. */
  children: Content;
}) {
  const { t } = useTranslation();
  const { session, isLoading } = useAuth();
  const { isCompact } = useWorkspaceLayout();

  return (
    <SafeAreaView style={styles.mobileWorkspaceShell}>
      <ScrollView
        contentContainerStyle={[styles.page, isCompact && styles.pageCompact]}
        keyboardShouldPersistTaps="handled"
      >
        <SecondaryActionButton label={backLabel} onPress={onBack} />
        {header}
        {isLoading ? (
          <ActivityIndicator color="#285c3c" />
        ) : session ? (
          <LoadedDebts
            key={session.user.id}
            accessToken={session.access_token}
            content={children}
          />
        ) : (
          <ActionButton
            label={t("debts.signIn")}
            onPress={() => router.replace("/")}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function LoadedDebts({
  accessToken,
  content,
}: {
  accessToken: string;
  content: Content;
}) {
  const { t } = useTranslation();
  const debts = useDebts(accessToken);

  if (debts.hasFailed)
    return (
      <InlineLoadFailure
        message={t("debts.loadError")}
        retryLabel={t("common.retry")}
        onRetry={() => void debts.load()}
      />
    );
  if (!debts.list)
    return <Text style={styles.muted}>{t("common.loading")}</Text>;
  if (!debts.list.available)
    return (
      <View style={styles.card}>
        <Text style={styles.muted}>{t("debts.unavailable")}</Text>
      </View>
    );
  return content(debts.list, debts);
}
