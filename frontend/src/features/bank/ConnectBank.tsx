import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Redirect, router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth/auth-context";
import { styles } from "@/features/budget/workspace/styles";
import { ActionButton } from "@/features/budget/workspace/WorkspaceUi";
import { useAndroidBack } from "@/lib/use-android-back";
import { bankApi } from "./bank-api";
import { bankStyles } from "./bank-styles";
import { BankPage } from "./BankUi";

const callbackAddress = "spendwise://bank/callback";
const points = ["readOnly", "private", "confirmed", "leave"] as const;
const steps = ["terms", "signIn", "back"] as const;

/** What it does, which bank, and what happens there. Nothing is asked before. */
export function ConnectBank() {
  const { t, i18n } = useTranslation();
  const { isLoading, session } = useAuth();
  const [step, setStep] = useState<"intro" | "banks" | "leave">("intro");
  const [banks, setBanks] = useState<string[] | null>(null);
  const [search, setSearch] = useState("");
  const [bank, setBank] = useState("");
  const [isOpening, setIsOpening] = useState(false);
  const [error, setError] = useState("");
  const token = session?.access_token ?? "";

  function goBack() {
    setError("");
    if (step === "leave") setStep("banks");
    else if (step === "banks") setStep("intro");
    else if (router.canGoBack()) router.back();
    else router.replace("/");
    return true;
  }
  useAndroidBack(goBack);

  useEffect(() => {
    if (step !== "banks" || banks || !token) return;
    let isCurrent = true;
    bankApi
      .banks(token)
      .then((names) => isCurrent && setBanks(names))
      .catch(() => isCurrent && setError(t("bank.failed")));
    return () => {
      isCurrent = false;
    };
  }, [banks, step, t, token]);

  async function openBank() {
    setError("");
    setIsOpening(true);
    try {
      const { url } = await bankApi.connect(token, bank, i18n.language);
      if (Platform.OS === "web") {
        window.location.assign(url);
        return;
      }
      // The person's own browser, where they can see that it is the bank.
      const result = await WebBrowser.openAuthSessionAsync(
        url,
        callbackAddress,
      );
      // On Android the address also opens the page that finishes the connection.
      if (result.type === "success" && Platform.OS === "ios")
        router.replace(
          `/bank/callback${new URL(result.url).search}` as "/bank/callback",
        );
    } catch {
      setError(t("bank.failed"));
    }
    setIsOpening(false);
  }

  if (!isLoading && !session) return <Redirect href="/" />;

  if (step === "intro")
    return (
      <BankPage
        back={{ title: t("bank.profile"), onPress: goBack }}
        badge={t("bank.premium")}
        title={t("bank.connectTitle")}
      >
        <Text style={bankStyles.text}>{t("bank.intro")}</Text>
        <View style={bankStyles.card}>
          {points.map((point) => (
            <View key={point} style={bankStyles.point}>
              <Text aria-hidden style={bankStyles.check}>
                ✓
              </Text>
              <Text style={bankStyles.pointText}>
                {t(`bank.points.${point}`)}
              </Text>
            </View>
          ))}
        </View>
        <ActionButton
          label={t("bank.chooseBank")}
          onPress={() => setStep("banks")}
        />
        <Text style={styles.muted}>{t("bank.updates")}</Text>
      </BankPage>
    );

  if (step === "banks") {
    const wanted = search.trim().toLocaleLowerCase(i18n.language);
    const shown = (banks ?? []).filter((name) =>
      name.toLocaleLowerCase(i18n.language).includes(wanted),
    );
    return (
      <BankPage
        back={{ title: t("bank.connectTitle"), onPress: goBack }}
        title={t("bank.whichBank")}
      >
        <TextInput
          accessibilityLabel={t("bank.searchBank")}
          autoCorrect={false}
          onChangeText={setSearch}
          placeholder={t("bank.searchBank")}
          placeholderTextColor="#7d8b82"
          style={styles.input}
          value={search}
        />
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : !banks ? (
          <ActivityIndicator
            accessibilityLabel={t("common.loading")}
            color="#285c3c"
          />
        ) : null}
        {shown.length ? (
          <View style={bankStyles.card}>
            {shown.map((name, index) => (
              <Pressable
                key={name}
                accessibilityRole="button"
                onPress={() => {
                  setBank(name);
                  setStep("leave");
                }}
                style={[bankStyles.row, !index && bankStyles.rowFirst]}
              >
                <Text style={[bankStyles.rowTitle, bankStyles.rowText]}>
                  {name}
                </Text>
                <Text aria-hidden style={bankStyles.arrow}>
                  ›
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {banks ? <Text style={styles.muted}>{t("bank.notListed")}</Text> : null}
      </BankPage>
    );
  }

  return (
    <BankPage
      back={{ title: t("bank.banks"), onPress: goBack }}
      title={t("bank.goTo", { bank })}
    >
      <View style={bankStyles.card}>
        {steps.map((name, index) => (
          <View key={name} style={bankStyles.point}>
            <Text style={bankStyles.stepNumber}>{index + 1}</Text>
            <Text style={bankStyles.pointText}>{t(`bank.steps.${name}`)}</Text>
          </View>
        ))}
      </View>
      <View style={[bankStyles.card, bankStyles.safety]}>
        <Text style={bankStyles.rowTitle}>{t("bank.noCodes")}</Text>
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <ActionButton
        disabled={isOpening}
        label={isOpening ? t("bank.opening") : t("bank.continue")}
        onPress={() => void openBank()}
      />
    </BankPage>
  );
}
