import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SvgXml } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";

type Enrollment = { id: string; secret: string; qrCode: string };

export function MfaChallenge({
  factorIds,
  onSignOut,
}: {
  factorIds: string[];
  onSignOut: () => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const [factorId, setFactorId] = useState(factorIds[0]);
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  async function verify() {
    if (!supabase || !factorId || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setError(false);
    try {
      const result = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code,
      });
      if (result.error) throw result.error;
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.center}>
        <Text accessibilityRole="header" style={styles.title}>
          {t("mfa.challengeTitle")}
        </Text>
        <Text style={styles.text}>{t("mfa.challengeDescription")}</Text>
        {factorIds.length > 1 &&
          factorIds.map((id, index) => (
            <Button
              key={id}
              label={
                t("mfa.factor", { number: index + 1 }) +
                (id === factorId ? " ✓" : "")
              }
              onPress={() => setFactorId(id)}
            />
          ))}
        <CodeInput value={code} onChange={setCode} />
        {error && (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {t("mfa.verifyError")}
          </Text>
        )}
        <Button
          label={t("mfa.verify")}
          disabled={busy || code.length !== 6}
          onPress={verify}
        />
        <Button label={t("common.signOut")} onPress={onSignOut} secondary />
        <Text style={styles.text}>{t("mfa.recovery")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export function MfaSettings() {
  const { t } = useTranslation();
  const [removalId, setRemovalId] = useState<string | null>(null);
  const [factors, setFactors] = useState<
    { id: string; friendly_name?: string }[] | null
  >(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!supabase) return;
    setError(false);
    setBusy(true);
    try {
      const result = await supabase.auth.mfa.listFactors();
      if (result.error) throw result.error;
      setFactors(
        result.data.totp.filter((factor) => factor.status === "verified"),
      );
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function enroll() {
    if (!supabase) return;
    setBusy(true);
    setError(false);
    try {
      const result = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `SpendWise ${Date.now()}`,
      });
      if (result.error) throw result.error;
      setEnrollment({
        id: result.data.id,
        secret: result.data.totp.secret,
        qrCode: result.data.totp.qr_code.replace(
          /^data:image\/svg\+xml;utf-8,/,
          "",
        ),
      });
      setCode("");
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    if (!supabase || !enrollment || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setError(false);
    try {
      const result = await supabase.auth.mfa.challengeAndVerify({
        factorId: enrollment.id,
        code,
      });
      if (result.error) throw result.error;
      setEnrollment(null);
      setCode("");
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    if (!supabase) return;
    setBusy(true);
    setError(false);
    try {
      const result = await supabase.auth.mfa.unenroll({ factorId: id });
      if (result.error) throw result.error;
      setEnrollment(null);
      setCode("");
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {t("mfa.title")}
      </Text>
      <Text style={styles.text}>{t("mfa.description")}</Text>
      {error && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {t("mfa.operationError")}
        </Text>
      )}
      {factors === null && !enrollment && (
        <Button label={t("mfa.load")} disabled={busy} onPress={load} />
      )}
      {factors !== null && !enrollment && (
        <>
          <Text style={styles.text}>
            {factors.length ? t("mfa.enabled") : t("mfa.disabled")}
          </Text>
          {factors.map((factor, index) => (
            <View key={factor.id}>
              <Button
                secondary
                disabled={busy}
                label={t("mfa.removeFactor", { number: index + 1 })}
                onPress={() => setRemovalId(factor.id)}
              />
              {removalId === factor.id && (
                <>
                  <Text style={styles.text}>{t("mfa.removeConfirm")}</Text>
                  <Button
                    label={t("mfa.removeConfirmButton")}
                    disabled={busy}
                    onPress={async () => {
                      await remove(factor.id);
                      setRemovalId(null);
                    }}
                  />
                  <Button
                    secondary
                    label={t("common.cancel")}
                    onPress={() => setRemovalId(null)}
                  />
                </>
              )}
            </View>
          ))}
          <Button
            label={factors.length ? t("mfa.addBackup") : t("mfa.enable")}
            disabled={busy}
            onPress={enroll}
          />
          <Text style={styles.text}>{t("mfa.recovery")}</Text>
        </>
      )}
      {enrollment && (
        <>
          <Text style={styles.text}>{t("mfa.enrollDescription")}</Text>
          <View style={styles.qr}>
            <SvgXml xml={enrollment.qrCode} width={180} height={180} />
          </View>
          <Text selectable style={styles.secret}>
            {enrollment.secret}
          </Text>
          <CodeInput value={code} onChange={setCode} />
          <Button
            label={t("mfa.verify")}
            disabled={busy || code.length !== 6}
            onPress={verify}
          />
          <Button
            label={t("common.cancel")}
            secondary
            disabled={busy}
            onPress={() => remove(enrollment.id)}
          />
        </>
      )}
    </View>
  );
}

function CodeInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextInput
      accessibilityLabel={t("mfa.code")}
      placeholder={t("mfa.code")}
      value={value}
      onChangeText={(text) => onChange(text.replace(/\D/g, "").slice(0, 6))}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      maxLength={6}
      style={styles.input}
    />
  );
}

function Button({
  label,
  onPress,
  disabled,
  secondary,
}: {
  label: string;
  onPress: () => void | Promise<void>;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        secondary && styles.secondary,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f5f7f2" },
  center: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
    gap: 12,
    maxWidth: 520,
    width: "100%",
    alignSelf: "center",
  },
  card: {
    padding: 18,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderColor: "#dbe4dc",
    borderWidth: 1,
    gap: 10,
  },
  title: { color: "#18291f", fontSize: 22, fontWeight: "700" },
  text: { color: "#4c5d52", fontSize: 15, lineHeight: 22 },
  error: { color: "#a33024", fontSize: 14 },
  input: {
    minHeight: 48,
    borderColor: "#bdcbbf",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    color: "#18291f",
    fontSize: 16,
    backgroundColor: "#fff",
  },
  button: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#285c3c",
    borderRadius: 10,
    paddingHorizontal: 14,
  },
  secondary: {
    backgroundColor: "#fff",
    borderColor: "#bdcbbf",
    borderWidth: 1,
  },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  secondaryText: { color: "#285c3c" },
  disabled: { opacity: 0.55 },
  qr: { alignSelf: "flex-start", backgroundColor: "#fff", padding: 8 },
  secret: { color: "#18291f", fontSize: 15 },
});
