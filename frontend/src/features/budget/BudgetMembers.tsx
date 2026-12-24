import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  spendwiseApi,
  type BudgetInvitationRole,
  type BudgetMember,
} from "@/lib/spendwise-api";
import {
  ArchiveActionButton,
  CancelActionButton,
  Choice,
  InlineLoadFailure,
} from "./workspace/WorkspaceUi";
import { styles } from "./workspace/styles";

const roles: BudgetInvitationRole[] = ["CONTRIBUTOR", "VIEWER"];

/** Who is in a shared budget. Only the owner can change or remove people. */
export function BudgetMembers({
  accessToken,
  budgetId,
  budgetName,
  isOwner,
}: {
  accessToken: string;
  budgetId: string;
  budgetName: string;
  isOwner: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [members, setMembers] = useState<BudgetMember[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    message: string;
    isError: boolean;
  } | null>(null);

  const load = useCallback(
    (isCurrent: () => boolean = () => true) =>
      spendwiseApi.listBudgetMembers(accessToken, budgetId).then(
        (rows) => {
          if (!isCurrent()) return;
          setMembers(rows.filter((member) => !member.removed_at));
          setLoadFailed(false);
        },
        () => {
          if (isCurrent()) setLoadFailed(true);
        },
      ),
    [accessToken, budgetId],
  );

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  const memberName = (member: BudgetMember) =>
    member.display_name?.trim() || t("members.unnamed");

  async function changeRole(member: BudgetMember, role: BudgetInvitationRole) {
    if (member.role === role) return;
    setIsSaving(true);
    setNotice(null);
    try {
      await spendwiseApi.changeBudgetMemberRole(
        accessToken,
        budgetId,
        member.member_id,
        role,
      );
      setMembers(
        (current) =>
          current?.map((item) =>
            item.member_id === member.member_id ? { ...item, role } : item,
          ) ?? null,
      );
      setNotice({
        message: t("members.roleChanged", { name: memberName(member) }),
        isError: false,
      });
    } catch {
      setNotice({ message: t("members.roleError"), isError: true });
    } finally {
      setIsSaving(false);
    }
  }

  async function remove(member: BudgetMember) {
    setIsSaving(true);
    setNotice(null);
    try {
      await spendwiseApi.removeBudgetMember(
        accessToken,
        budgetId,
        member.member_id,
      );
      setMembers(
        (current) =>
          current?.filter((item) => item.member_id !== member.member_id) ??
          null,
      );
      setRemovingId(null);
      setNotice({
        message: t("members.removed", { name: memberName(member) }),
        isError: false,
      });
    } catch {
      setNotice({ message: t("members.removeError"), isError: true });
    } finally {
      setIsSaving(false);
    }
  }

  const joinedOn = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
  });

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>{t("members.title")}</Text>
      <Text style={styles.muted}>
        {t("members.description", { budget: budgetName })}
      </Text>
      {notice ? (
        <Text
          accessibilityLiveRegion="polite"
          accessibilityRole={notice.isError ? "alert" : undefined}
          style={notice.isError ? styles.error : styles.notice}
        >
          {notice.message}
        </Text>
      ) : null}
      {loadFailed ? (
        <InlineLoadFailure
          message={t("members.loadError")}
          retryLabel={t("common.retry")}
          onRetry={() => void load()}
        />
      ) : !members ? (
        <ActivityIndicator color="#285c3c" />
      ) : (
        members.map((member) => {
          const name = memberName(member);
          const canManage = isOwner && member.role !== "OWNER";
          return (
            <View key={member.member_id} style={styles.memberRow}>
              <Text style={styles.entryTitle}>{name}</Text>
              <Text style={styles.muted}>
                {t(`members.roles.${member.role}`)} ·{" "}
                {t("members.joined", {
                  date: joinedOn.format(new Date(member.joined_at)),
                })}
              </Text>
              {!canManage ? null : removingId === member.member_id ? (
                <View style={styles.archiveConfirmation}>
                  <Text style={styles.muted}>
                    {t("members.removeConfirm", { name })}
                  </Text>
                  <View style={styles.budgetManageActions}>
                    <CancelActionButton
                      label={t("common.cancel")}
                      onPress={() => setRemovingId(null)}
                    />
                    <ArchiveActionButton
                      disabled={isSaving}
                      label={t("members.confirmRemove")}
                      onPress={() => void remove(member)}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.rowWrap}>
                  {roles.map((role) => (
                    <Choice
                      key={role}
                      disabled={isSaving}
                      label={t(`members.roles.${role}`)}
                      selected={member.role === role}
                      onPress={() => void changeRole(member, role)}
                    />
                  ))}
                  <ArchiveActionButton
                    disabled={isSaving}
                    label={t("members.remove")}
                    onPress={() => {
                      setNotice(null);
                      setRemovingId(member.member_id);
                    }}
                  />
                </View>
              )}
            </View>
          );
        })
      )}
    </View>
  );
}
