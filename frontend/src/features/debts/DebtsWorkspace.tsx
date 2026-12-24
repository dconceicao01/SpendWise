import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth/auth-context";
import { useAndroidBack } from "@/lib/use-android-back";
import {
  ActionButton,
  InlineLoadFailure,
  SecondaryActionButton,
} from "@/features/budget/workspace/WorkspaceUi";
import { styles } from "@/features/budget/workspace/styles";
import { useWorkspaceLayout } from "@/features/budget/workspace/useWorkspaceLayout";
import {
  spendwiseApi,
  type Debt,
  type DebtDirection,
} from "@/lib/spendwise-api";
import { DebtCard, type OpenPanel } from "./DebtCard";
import { DebtForm } from "./DebtForm";
import { formatMoney, totalsByCurrency } from "./debt-rules";
import { useDebts, type Debts } from "./useDebts";

const pageSize = 20;

export function DebtsWorkspace() {
  const { t } = useTranslation();
  const { session, isLoading } = useAuth();
  const { isCompact } = useWorkspaceLayout();
  const goHome = () =>
    router.canGoBack() ? router.back() : router.replace("/");

  return (
    <SafeAreaView style={styles.mobileWorkspaceShell}>
      <ScrollView
        contentContainerStyle={[styles.page, isCompact && styles.pageCompact]}
        keyboardShouldPersistTaps="handled"
      >
        <SecondaryActionButton label={t("debts.back")} onPress={goHome} />
        <View style={styles.detailHeader}>
          <Text accessibilityRole="header" style={styles.brand}>
            {t("debts.title")}
          </Text>
          <Text style={styles.muted}>{t("debts.intro")}</Text>
        </View>
        {isLoading ? (
          <ActivityIndicator color="#285c3c" />
        ) : session ? (
          <DebtsContent
            key={session.user.id}
            accessToken={session.access_token}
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

function DebtsContent({ accessToken }: { accessToken: string }) {
  const { t } = useTranslation();
  const debts = useDebts(accessToken);
  const [isAdding, setIsAdding] = useState(false);
  const [open, setOpen] = useState<OpenPanel>(null);
  const [showPaid, setShowPaid] = useState(false);

  // Closes an open form first; otherwise the system goes back to Home.
  useAndroidBack(() => {
    if (!isAdding && !open) return false;
    setIsAdding(false);
    setOpen(null);
    debts.clearError();
    return true;
  });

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

  const unpaid = debts.list.debts.filter((debt) => debt.remaining > 0);
  const paid = debts.list.debts.filter((debt) => debt.remaining <= 0);
  const openPanel = (panel: OpenPanel) => {
    debts.clearError();
    setIsAdding(false);
    setOpen(panel);
  };
  return (
    <>
      <View style={styles.summaryCards}>
        <Total debts={unpaid} direction="OWED_TO_ME" />
        <Total debts={unpaid} direction="I_OWE" />
      </View>
      {isAdding ? (
        <DebtForm
          defaultCurrency={debts.currency}
          error={debts.error}
          isSaving={debts.isSaving}
          onCancel={() => openPanel(null)}
          onSave={(input) =>
            void debts
              .change((token) => spendwiseApi.createDebt(token, input))
              .then((saved) => saved && setIsAdding(false))
          }
        />
      ) : (
        <ActionButton
          label={t("debts.add")}
          onPress={() => {
            openPanel(null);
            setIsAdding(true);
          }}
        />
      )}
      {!isAdding && !open && debts.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {debts.error}
        </Text>
      ) : null}
      {unpaid.length ? (
        <DebtCards
          debts={debts}
          items={unpaid}
          open={open}
          onOpen={openPanel}
        />
      ) : (
        <Text style={styles.muted}>{t("debts.empty")}</Text>
      )}
      {paid.length ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showPaid }}
            onPress={() => setShowPaid((current) => !current)}
            style={styles.disclaimerToggle}
          >
            <Text style={styles.sectionTitle}>
              {t("debts.paidTitle", { total: paid.length })}
            </Text>
            <Text style={styles.link}>
              {t(showPaid ? "debts.hide" : "debts.show")}
            </Text>
          </Pressable>
          {showPaid ? (
            <DebtCards
              debts={debts}
              items={paid}
              open={open}
              onOpen={openPanel}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}

function DebtCards({
  debts,
  items,
  open,
  onOpen,
}: {
  debts: Debts;
  items: Debt[];
  open: OpenPanel;
  onOpen: (panel: OpenPanel) => void;
}) {
  const { t } = useTranslation();
  const [limit, setLimit] = useState(pageSize);
  return (
    <>
      {items.slice(0, limit).map((debt) => (
        <DebtCard
          key={debt.id}
          debt={debt}
          debts={debts}
          open={open}
          onOpen={onOpen}
        />
      ))}
      {items.length > limit ? (
        <SecondaryActionButton
          label={t("common.loadMore")}
          onPress={() => setLimit((current) => current + pageSize)}
        />
      ) : null}
    </>
  );
}

function Total({
  debts,
  direction,
}: {
  debts: Debt[];
  direction: DebtDirection;
}) {
  const { t, i18n } = useTranslation();
  const { isCompact } = useWorkspaceLayout();
  const totals = totalsByCurrency(debts, direction);
  return (
    <View style={[styles.summaryItem, isCompact && styles.summaryItemCompact]}>
      <Text style={styles.muted}>
        {t(direction === "OWED_TO_ME" ? "debts.owedToMe" : "debts.iOwe")}
      </Text>
      {totals.length ? (
        totals.map(({ currency, amount }) => (
          <Text key={currency} style={styles.summaryValue}>
            {formatMoney(amount, currency, i18n.language)}
          </Text>
        ))
      ) : (
        <Text style={styles.summaryValue}>—</Text>
      )}
    </View>
  );
}
