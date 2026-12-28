import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { supabase } from "@/lib/supabase";
import { createAccountCopy, downloadAccountCopy } from "./account-copy";

type Status = "idle" | "working" | "done" | "error";

export function AccountCopyCard() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Status>("idle");

  if (Platform.OS !== "web") return null;

  async function download() {
    if (!supabase) return;
    setStatus("working");
    try {
      downloadAccountCopy(await createAccountCopy(supabase));
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {t("account.copy.title")}
      </Text>
      <Text style={styles.description}>{t("account.copy.description")}</Text>
      <Pressable
        accessibilityRole="button"
        disabled={status === "working"}
        onPress={download}
        style={[styles.action, status === "working" && styles.disabled]}
      >
        <Text style={styles.actionText}>
          {status === "working"
            ? t("account.copy.working")
            : t("account.copy.button")}
        </Text>
      </Pressable>
      {status === "done" || status === "error" ? (
        <Text
          accessibilityRole="alert"
          style={status === "error" ? styles.error : styles.notice}
        >
          {t(`account.copy.${status}`)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 18,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderColor: "#dbe4dc",
    borderWidth: 1,
    gap: 8,
  },
  title: { color: "#18291f", fontSize: 20, fontWeight: "700" },
  description: { color: "#4c5d52", fontSize: 15, lineHeight: 22 },
  action: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#285c3c",
    borderRadius: 10,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  actionText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.5 },
  notice: { color: "#285c3c", fontSize: 14, lineHeight: 20 },
  error: { color: "#a33024", fontSize: 14, lineHeight: 20 },
});
