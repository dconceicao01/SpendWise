import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { BankSettings } from "@/features/bank/BankSettings";
import { MfaSettings } from "@/features/mfa/MfaPanel";
import {
  spendwiseApi,
  type AccountDeletionOption,
  type UserProfile,
} from "@/lib/spendwise-api";
import { AccountCopyCard } from "./AccountCopyCard";

type Props = {
  accessToken: string;
  onBack: () => void;
  onSignOut: () => void | Promise<void>;
  backLabel?: string;
  languageColor?: string;
  showBack?: boolean;
};

export function AccountSettings({
  accessToken,
  onBack,
  onSignOut,
  backLabel,
  languageColor,
  showBack = true,
}: Props) {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [options, setOptions] = useState<AccountDeletionOption[]>([]);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [selectedTargets, setSelectedTargets] = useState<
    Record<string, string>
  >({});
  const [acknowledged, setAcknowledged] = useState(false);
  const [showDeleteSection, setShowDeleteSection] = useState(false);
  const [expandedFaqItem, setExpandedFaqItem] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [notice, setNotice] = useState("");
  const [isError, setIsError] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    Promise.all([
      spendwiseApi.getProfile(accessToken),
      spendwiseApi.getAccountDeletionOptions(accessToken),
    ])
      .then(([nextProfile, nextOptions]) => {
        if (!active) return;
        setProfile(nextProfile);
        setFullName(nextProfile.full_name);
        setPhone(nextProfile.phone_e164 ?? "");
        setCurrency(nextProfile.default_currency);
        setOptions(nextOptions);
        setSelectedTargets({});
      })
      .catch(() => {
        if (active) {
          setIsError(true);
          setNotice(t("account.loadError"));
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, t]);

  async function saveProfile() {
    setNotice("");
    setIsError(false);
    const errors: Record<string, string> = {};
    const normalizedCurrency = currency.trim().toUpperCase();
    const normalizedPhone = phone.trim();
    if (!fullName.trim() || fullName.trim().length > 120) {
      errors.fullName = t("account.fullNameInvalid");
    }
    if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
      errors.currency = t("account.currencyInvalid");
    }
    if (normalizedPhone && !/^\+[1-9][0-9]{7,14}$/.test(normalizedPhone)) {
      errors.phone = t("account.phoneInvalid");
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setIsSaving(true);
    try {
      const updated = await spendwiseApi.updateProfile(accessToken, {
        fullName: fullName.trim(),
        phoneE164: normalizedPhone || null,
        defaultCurrency: normalizedCurrency,
      });
      setProfile(updated);
      setNotice(t("account.profileSaved"));
    } catch {
      setIsError(true);
      setNotice(t("account.profileSaveError"));
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteAccount() {
    if (!canDelete) return;
    setIsDeleting(true);
    setNotice("");
    setIsError(false);
    try {
      await spendwiseApi.deleteAccount(
        accessToken,
        options.map((option) => ({
          budgetId: option.budgetId,
          targetMemberId: selectedTargets[option.budgetId],
        })),
      );
      await onSignOut();
    } catch {
      setIsError(true);
      setNotice(t("account.deleteError"));
    } finally {
      setIsDeleting(false);
    }
  }

  const transfersComplete = options.every(
    (option) =>
      option.transferTargets.length > 0 &&
      Boolean(selectedTargets[option.budgetId]),
  );
  const canDelete =
    acknowledged && transfersComplete && !isDeleting && !isLoading;

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#285c3c" />
        <Text style={styles.muted}>{t("common.loading")}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scrollView}
      contentContainerStyle={[
        styles.page,
        !showBack && styles.pageWithBottomNavigation,
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          <Text style={styles.eyebrow}>SPENDWISE</Text>
          <Text accessibilityRole="header" style={styles.brand}>
            {t("account.title")}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <LanguageSwitcher color={languageColor} />
          {showBack ? (
            <Pressable accessibilityRole="button" onPress={onBack} hitSlop={8}>
              <Text style={styles.link}>{backLabel ?? t("account.back")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {notice ? (
        <Text
          accessibilityRole="alert"
          style={isError ? styles.error : styles.notice}
        >
          {notice}
        </Text>
      ) : null}

      <BankSettings accessToken={accessToken} />

      {profile ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("account.profileTitle")}</Text>
          <Text style={styles.description}>
            {t("account.profileDescription")}
          </Text>
          <Text style={styles.label}>{t("account.email")}</Text>
          <Text accessibilityLabel={t("account.email")} style={styles.readOnly}>
            {profile.email ?? "—"}
          </Text>
          <Text style={styles.label}>{t("account.fullName")}</Text>
          <TextInput
            accessibilityLabel={t("account.fullName")}
            autoComplete="name"
            maxLength={120}
            onChangeText={(value) => {
              setFullName(value);
              setFieldErrors((current) => ({ ...current, fullName: "" }));
            }}
            style={[styles.input, fieldErrors.fullName && styles.inputInvalid]}
            value={fullName}
          />
          <FieldError message={fieldErrors.fullName} />
          <Text style={styles.label}>{t("account.phone")}</Text>
          <TextInput
            accessibilityLabel={t("account.phone")}
            autoComplete="tel"
            keyboardType="phone-pad"
            onChangeText={(value) => {
              setPhone(value);
              setFieldErrors((current) => ({ ...current, phone: "" }));
            }}
            placeholder={t("account.phonePlaceholder")}
            style={[styles.input, fieldErrors.phone && styles.inputInvalid]}
            value={phone}
          />
          <FieldError message={fieldErrors.phone} />
          <Text style={styles.label}>{t("account.currency")}</Text>
          <TextInput
            accessibilityLabel={t("account.currency")}
            autoCapitalize="characters"
            maxLength={3}
            onChangeText={(value) => {
              setCurrency(value);
              setFieldErrors((current) => ({ ...current, currency: "" }));
            }}
            style={[styles.input, fieldErrors.currency && styles.inputInvalid]}
            value={currency}
          />
          <FieldError message={fieldErrors.currency} />
          <ActionButton
            disabled={isSaving}
            label={isSaving ? t("common.saving") : t("common.save")}
            onPress={saveProfile}
          />
          <Pressable
            accessibilityRole="button"
            onPress={onSignOut}
            style={styles.signOutButton}
          >
            <Text style={styles.signOutText}>{t("common.signOut")}</Text>
          </Pressable>
        </View>
      ) : null}

      <MfaSettings />

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {t("budget.virtualTitle")}
        </Text>
        <Text style={styles.description}>{t("budget.virtualNotice")}</Text>
      </View>

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {t("account.faq.title")}
        </Text>
        <Text style={styles.description}>{t("account.faq.description")}</Text>
        <FaqGroup
          title={t("account.faq.groups.budget")}
          expandedFaqItem={expandedFaqItem}
          onToggle={setExpandedFaqItem}
          items={[
            {
              id: "budgetBasics",
              question: t("account.faq.questions.budgetBasics"),
              answer: t("account.faq.answers.budgetBasics"),
            },
            {
              id: "allocations",
              question: t("account.faq.questions.allocations"),
              answer: t("account.faq.answers.allocations"),
            },
            {
              id: "allocationChanges",
              question: t("account.faq.questions.allocationChanges"),
              answer: t("account.faq.answers.allocationChanges"),
            },
            {
              id: "periods",
              question: t("account.faq.questions.periods"),
              answer: t("account.faq.answers.periods"),
            },
          ]}
        />
        <FaqGroup
          title={t("account.faq.groups.movements")}
          expandedFaqItem={expandedFaqItem}
          onToggle={setExpandedFaqItem}
          items={[
            {
              id: "adjustments",
              question: t("account.faq.questions.adjustments"),
              answer: t("account.faq.answers.adjustments"),
            },
            {
              id: "expenseTypes",
              question: t("account.faq.questions.expenseTypes"),
              answer: t("account.faq.answers.expenseTypes"),
            },
            {
              id: "recurringIncome",
              question: t("account.faq.questions.recurringIncome"),
              answer: t("account.faq.answers.recurringIncome"),
            },
            {
              id: "recurringExpenses",
              question: t("account.faq.questions.recurringExpenses"),
              answer: t("account.faq.answers.recurringExpenses"),
            },
          ]}
        />
        <FaqGroup
          title={t("account.faq.groups.statistics")}
          expandedFaqItem={expandedFaqItem}
          onToggle={setExpandedFaqItem}
          items={[
            {
              id: "statistics",
              question: t("account.faq.questions.statistics"),
              answer: t("account.faq.answers.statistics"),
            },
            {
              id: "goals",
              question: t("account.faq.questions.goals"),
              answer: t("account.faq.answers.goals"),
            },
          ]}
        />
        <FaqGroup
          title={t("account.faq.groups.invoices")}
          expandedFaqItem={expandedFaqItem}
          onToggle={setExpandedFaqItem}
          items={[
            {
              id: "invoices",
              question: t("account.faq.questions.invoices"),
              answer: t("account.faq.answers.invoices"),
            },
          ]}
        />
      </View>

      <AccountCopyCard />

      <View style={[styles.card, styles.dangerCard]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showDeleteSection }}
          onPress={() => setShowDeleteSection((current) => !current)}
          style={styles.deleteSectionHeader}
        >
          <Text style={styles.dangerTitle}>{t("account.deleteTitle")}</Text>
          <Text style={styles.deleteSectionToggle}>
            {showDeleteSection ? t("schedule.collapse") : t("schedule.expand")}
          </Text>
        </Pressable>
        {showDeleteSection ? (
          <>
            <Text style={styles.description}>
              {t("account.deleteDescription")}
            </Text>
            {options.map((option) => (
              <View key={option.budgetId} style={styles.transfer}>
                <Text style={styles.label}>
                  {t("account.transferBudget", { name: option.budgetName })}
                </Text>
                {option.transferTargets.length ? (
                  <View style={styles.targets}>
                    {option.transferTargets.map((target) => (
                      <Choice
                        key={target.memberId}
                        label={target.displayName || t("account.unnamedMember")}
                        selected={
                          selectedTargets[option.budgetId] === target.memberId
                        }
                        onPress={() =>
                          setSelectedTargets((current) => ({
                            ...current,
                            [option.budgetId]: target.memberId,
                          }))
                        }
                      />
                    ))}
                  </View>
                ) : (
                  <Text style={styles.error}>
                    {t("account.noTransferTargets")}
                  </Text>
                )}
              </View>
            ))}

            <View style={styles.acknowledgement}>
              <Switch
                accessibilityLabel={t("account.acknowledge")}
                onValueChange={setAcknowledged}
                value={acknowledged}
                trackColor={{ false: "#bdcbbf", true: "#7c9b82" }}
                thumbColor={acknowledged ? "#285c3c" : undefined}
              />
              <Text style={styles.description}>{t("account.acknowledge")}</Text>
            </View>
            <ActionButton
              danger
              disabled={!canDelete}
              label={
                isDeleting ? t("account.deleting") : t("account.deleteButton")
              }
              onPress={deleteAccount}
            />
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

type FaqGroupProps = {
  title: string;
  expandedFaqItem: string | null;
  onToggle: (id: string | null) => void;
  items: { id: string; question: string; answer: string }[];
};

function FaqGroup({ title, expandedFaqItem, onToggle, items }: FaqGroupProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={styles.faqGroup}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((current) => !current)}
        style={styles.faqGroupToggle}
      >
        <Text style={styles.faqGroupTitle}>{title}</Text>
        <Text style={styles.faqToggle}>{expanded ? "−" : "+"}</Text>
      </Pressable>
      {expanded
        ? items.map(({ id, question, answer }) => {
            const answerExpanded = expandedFaqItem === id;
            return (
              <View key={id} style={styles.faqItem}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: answerExpanded }}
                  onPress={() => onToggle(answerExpanded ? null : id)}
                  style={styles.faqQuestion}
                >
                  <Text style={styles.faqQuestionText}>{question}</Text>
                  <Text style={styles.faqToggle}>
                    {answerExpanded ? "−" : "+"}
                  </Text>
                </Pressable>
                {answerExpanded ? (
                  <Text style={styles.faqAnswer}>{answer}</Text>
                ) : null}
              </View>
            );
          })
        : null}
    </View>
  );
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

function ActionButton({
  label,
  disabled,
  danger,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.action,
        danger && styles.dangerAction,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={styles.error}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  scrollView: { flex: 1 },
  pageWithBottomNavigation: { paddingBottom: 112 },
  page: {
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 56,
    maxWidth: 760,
    width: "100%",
    alignSelf: "center",
    gap: 18,
    backgroundColor: "#f5f7f2",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 14,
  },
  headerTitle: { flexShrink: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 14 },
  eyebrow: {
    color: "#35684b",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.8,
  },
  brand: { color: "#18291f", fontSize: 28, fontWeight: "700", marginTop: 4 },
  card: {
    padding: 18,
    borderRadius: 14,
    backgroundColor: "#fff",
    borderColor: "#dbe4dc",
    borderWidth: 1,
    gap: 8,
  },
  dangerCard: { borderColor: "#e5c7c3" },
  deleteSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  deleteSectionToggle: {
    color: "#8d2c23",
    fontWeight: "700",
    textDecorationLine: "underline",
  },
  sectionTitle: { color: "#18291f", fontSize: 20, fontWeight: "700" },
  faqGroup: { gap: 4, paddingTop: 10 },
  faqGroupToggle: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderTopColor: "#edf1ed",
    borderTopWidth: 1,
    paddingVertical: 8,
  },
  faqGroupTitle: {
    flex: 1,
    color: "#35684b",
    fontSize: 15,
    fontWeight: "700",
  },
  faqItem: { borderTopColor: "#edf1ed", borderTopWidth: 1 },
  faqQuestion: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 10,
  },
  faqQuestionText: {
    flex: 1,
    color: "#26382d",
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 21,
  },
  faqToggle: { color: "#285c3c", fontSize: 21, fontWeight: "600" },
  faqAnswer: {
    color: "#4c5d52",
    fontSize: 14,
    lineHeight: 21,
    paddingBottom: 12,
    paddingRight: 22,
  },
  dangerTitle: { color: "#8d2c23", fontSize: 20, fontWeight: "700" },
  description: { color: "#4c5d52", fontSize: 15, lineHeight: 22 },
  muted: { color: "#4c5d52", fontSize: 14 },
  readOnly: { color: "#4c5d52", fontSize: 16, paddingVertical: 10 },
  label: { color: "#26382d", fontSize: 14, fontWeight: "600", marginTop: 6 },
  input: {
    minHeight: 48,
    borderColor: "#bdcbbf",
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: "#fff",
    color: "#18291f",
    paddingHorizontal: 14,
    fontSize: 16,
  },
  inputInvalid: { borderColor: "#a33024" },
  link: { color: "#285c3c", fontSize: 14, fontWeight: "700" },
  notice: { color: "#285c3c", fontSize: 14, lineHeight: 20 },
  error: { color: "#a33024", fontSize: 14, lineHeight: 20 },
  transfer: { paddingTop: 8, gap: 8 },
  targets: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: {
    borderColor: "#bdcbbf",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  choiceSelected: { backgroundColor: "#e6f0e7", borderColor: "#285c3c" },
  choiceText: { color: "#365643", fontSize: 14 },
  choiceTextSelected: { color: "#234b34", fontWeight: "700" },
  acknowledgement: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 10,
  },
  action: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#285c3c",
    borderRadius: 10,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  dangerAction: { backgroundColor: "#a33024" },
  actionText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  signOutButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderColor: "#bdcbbf",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 16,
    marginTop: 8,
    backgroundColor: "#fff",
  },
  signOutText: { color: "#285c3c", fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.5 },
});
