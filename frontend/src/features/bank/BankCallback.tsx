import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Text } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth/auth-context";
import { styles } from "@/features/budget/workspace/styles";
import {
  ActionButton,
  SecondaryActionButton,
} from "@/features/budget/workspace/WorkspaceUi";
import { bankApi } from "./bank-api";
import { changeBank } from "./bank-store";
import { BankPage } from "./BankUi";

/** The page can open twice for the same answer, which only works once. */
const completions = new Map<string, Promise<string>>();

function complete(token: string, state: string, code: string) {
  const known = completions.get(state);
  if (known) return known;
  const completion = changeBank(() =>
    bankApi.complete(token, state, code),
  ).then((overview) => overview.connection_id);
  completions.set(state, completion);
  return completion;
}

/** Where the bank sends the person back to. */
export function BankCallback() {
  const { t } = useTranslation();
  const { isLoading, session } = useAuth();
  const { code, state } = useLocalSearchParams<{
    code?: string;
    state?: string;
  }>();
  const [hasFailed, setHasFailed] = useState(false);
  const token = session?.access_token ?? "";
  // Started in the phone's app: this page only hands the answer over to it.
  const isForTheApp =
    Platform.OS === "web" && Boolean(state?.startsWith("app."));

  function openApp() {
    window.location.assign(
      `spendwise://bank/callback${window.location.search}`,
    );
  }

  useEffect(() => {
    if (isForTheApp) {
      window.location.assign(
        `spendwise://bank/callback${window.location.search}`,
      );
      return;
    }
    if (!token || !code || !state) return;
    let isCurrent = true;
    complete(token, state, code)
      .then((connection) => {
        if (isCurrent)
          router.replace({
            pathname: "/bank/accounts",
            params: { connection },
          });
      })
      .catch(() => isCurrent && setHasFailed(true));
    return () => {
      isCurrent = false;
    };
  }, [code, isForTheApp, state, token]);

  if (isForTheApp)
    return (
      <BankPage title="SpendWise">
        <ActionButton label={t("bank.openApp")} onPress={openApp} />
      </BankPage>
    );
  if (!isLoading && !session) return <Redirect href="/" />;
  if (hasFailed || !code || !state)
    return (
      <BankPage title={t("bank.connectTitle")}>
        <Text accessibilityRole="alert" style={styles.error}>
          {t(hasFailed ? "bank.failed" : "bank.cancelled")}
        </Text>
        <ActionButton
          label={t("bank.tryAgain")}
          onPress={() => router.replace("/bank/connect")}
        />
        <SecondaryActionButton
          label={t("bank.openApp")}
          onPress={() => router.replace("/")}
        />
      </BankPage>
    );
  return (
    <BankPage title={t("bank.returning")}>
      <ActivityIndicator color="#285c3c" />
    </BankPage>
  );
}
