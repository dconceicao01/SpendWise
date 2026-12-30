import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DateInput } from "@/components/DateInput";
import {
  ActionButton,
  CancelActionButton,
  Choice,
  FieldError,
} from "./WorkspaceUi";
import { categoryTemplateKeys } from "./category-templates";
import { styles } from "./styles";
import type { BudgetWorkspaceState } from "./useBudgetWorkspace";
import { budgetPeriodFrequencies, today } from "./workspace-rules";

export function BudgetFormView({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors, isSaving } = workspace.feedback;
  const {
    budgetName,
    budgetPeriodFrequency,
    closeBudgetForm,
    createBudgetAndSetup,
    editingBudgetId,
    saveBudgetChanges,
    setBudgetName,
  } = workspace.budgetForm;

  return (
    <View style={styles.card}>
      <CancelActionButton
        label={t("common.cancel")}
        onPress={closeBudgetForm}
      />
      <Text style={styles.sectionTitle}>
        {editingBudgetId ? t("budget.editTitle") : t("budget.setupTitle")}
      </Text>
      <Text style={styles.muted}>
        {editingBudgetId
          ? t("budget.editDescription")
          : t("budget.setupDescription")}
      </Text>
      <Text style={styles.label}>{t("budget.name")}</Text>
      <TextInput
        accessibilityLabel={t("budget.name")}
        onChangeText={(value) => {
          setBudgetName(value);
          clearFieldError("budgetName");
        }}
        maxLength={120}
        placeholder={t("budget.namePlaceholder")}
        style={[styles.input, fieldErrors.budgetName && styles.inputInvalid]}
        value={budgetName}
      />
      <FieldError message={fieldErrors.budgetName} />
      {!editingBudgetId ? <NewBudgetFields workspace={workspace} /> : null}
      {editingBudgetId && budgetPeriodFrequency !== "CUSTOM" ? (
        <>
          <Text style={styles.label}>{t("budget.recurrence")}</Text>
          <Text style={styles.muted}>
            {t(`budget.frequencies.${budgetPeriodFrequency}`)}
          </Text>
          <BudgetEndDateField workspace={workspace} />
        </>
      ) : null}
      <CategoryAllocationFields workspace={workspace} />
      <ActionButton
        disabled={isSaving}
        label={
          isSaving
            ? t("common.saving")
            : editingBudgetId
              ? t("budget.saveChanges")
              : t("budget.setup")
        }
        onPress={() =>
          editingBudgetId
            ? void saveBudgetChanges()
            : void createBudgetAndSetup()
        }
      />
    </View>
  );
}

function NewBudgetFields({ workspace }: { workspace: BudgetWorkspaceState }) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors } = workspace.feedback;
  const {
    budgetPeriodFrequency,
    budgetType,
    currency,
    setBudgetPeriodFrequency,
    setBudgetType,
    setCurrency,
    setStartsOn,
    startsOn,
  } = workspace.budgetForm;

  return (
    <>
      <Text style={styles.label}>{t("budget.type")}</Text>
      <View style={styles.rowWrap}>
        <Choice
          label={t("budget.personal")}
          selected={budgetType === "PERSONAL"}
          onPress={() => setBudgetType("PERSONAL")}
        />
        <Choice
          label={t("budget.shared")}
          selected={budgetType === "SHARED"}
          onPress={() => setBudgetType("SHARED")}
        />
      </View>
      <Text style={styles.label}>{t("budget.currency")}</Text>
      <TextInput
        accessibilityLabel={t("budget.currency")}
        autoCapitalize="characters"
        maxLength={3}
        onChangeText={(value) => {
          setCurrency(value);
          clearFieldError("currency");
        }}
        style={[styles.input, fieldErrors.currency && styles.inputInvalid]}
        value={currency}
      />
      <FieldError message={fieldErrors.currency} />
      <Text style={styles.label}>{t("budget.periodStart")}</Text>
      <DateInput
        accessibilityLabel={t("budget.startsOn")}
        onChangeText={(value) => {
          setStartsOn(value);
          clearFieldError("startsOn");
        }}
        style={[styles.input, fieldErrors.startsOn && styles.inputInvalid]}
        value={startsOn}
      />
      <FieldError message={fieldErrors.startsOn} />
      <Text style={styles.label}>{t("budget.recurrence")}</Text>
      <View style={styles.rowWrap}>
        {budgetPeriodFrequencies.map((frequency) => (
          <Choice
            key={frequency}
            label={t(`budget.frequencies.${frequency}`)}
            selected={budgetPeriodFrequency === frequency}
            onPress={() => setBudgetPeriodFrequency(frequency)}
          />
        ))}
      </View>
      <BudgetEndDateField workspace={workspace} />
    </>
  );
}

function BudgetEndDateField({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const { clearFieldError, fieldErrors } = workspace.feedback;
  const { budgetEndOn, setBudgetEndOn } = workspace.budgetForm;

  return (
    <>
      {budgetEndOn ? (
        <>
          <Text style={styles.label}>{t("budget.budgetEndOptional")}</Text>
          <DateInput
            accessibilityLabel={t("budget.budgetEndOptional")}
            onChangeText={(value) => {
              setBudgetEndOn(value);
              clearFieldError("budgetEndOn");
            }}
            style={[
              styles.input,
              fieldErrors.budgetEndOn && styles.inputInvalid,
            ]}
            value={budgetEndOn}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setBudgetEndOn("");
              clearFieldError("budgetEndOn");
            }}
            style={styles.inlineAction}
          >
            <Text style={styles.link}>{t("budget.noEndDate")}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => setBudgetEndOn(today())}
          style={styles.inlineAction}
        >
          <Text style={styles.link}>{t("budget.selectEndDate")}</Text>
        </Pressable>
      )}
      <FieldError message={fieldErrors.budgetEndOn} />
    </>
  );
}

function CategoryAllocationFields({
  workspace,
}: {
  workspace: BudgetWorkspaceState;
}) {
  const { t } = useTranslation();
  const {
    addCategory,
    allocationTotalError,
    categoryNameErrors,
    categoryTemplate,
    chooseCategoryTemplate,
    editingBudgetId,
    categoryPercentageErrors,
    draftCategories,
    percentageTotal,
    removeCategory,
    setCategoryField,
  } = workspace.budgetForm;

  return (
    <>
      <Text style={styles.sectionTitle}>{t("budget.categories")}</Text>
      {!editingBudgetId ? (
        <>
          <Text style={styles.muted}>{t("budget.templates.description")}</Text>
          <View style={styles.rowWrap}>
            {categoryTemplateKeys.map((template) => (
              <Choice
                key={template}
                label={t(`budget.templates.${template}`)}
                selected={categoryTemplate === template}
                onPress={() => chooseCategoryTemplate(template)}
              />
            ))}
            <Choice
              label={t("budget.templates.empty")}
              selected={!categoryTemplate}
              onPress={() => chooseCategoryTemplate(null)}
            />
          </View>
        </>
      ) : null}
      {draftCategories.map((category, index) => (
        <View key={index} style={styles.categoryItem}>
          <View style={styles.categoryRow}>
            <TextInput
              accessibilityLabel={t("budget.categoryName")}
              accessibilityHint={
                categoryNameErrors.includes(index)
                  ? t("budget.categoryNameRequired")
                  : undefined
              }
              onChangeText={(value) => setCategoryField(index, "name", value)}
              maxLength={80}
              placeholder={t("budget.categoryPlaceholder")}
              style={[
                styles.input,
                styles.categoryName,
                categoryNameErrors.includes(index) && styles.inputInvalid,
              ]}
              value={category.name}
            />
            <TextInput
              accessibilityLabel={t("budget.percentage")}
              keyboardType="decimal-pad"
              onChangeText={(value) =>
                setCategoryField(index, "percentage", value)
              }
              style={[
                styles.input,
                styles.percentage,
                categoryPercentageErrors.includes(index) && styles.inputInvalid,
              ]}
              value={category.percentage}
            />
            <Text style={styles.percent}>%</Text>
            {draftCategories.length > 1 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("budget.removeCategory")}
                onPress={() => removeCategory(index)}
              >
                <Text style={styles.link}>×</Text>
              </Pressable>
            ) : null}
          </View>
          {category.expenseTypes?.length ? (
            <Text style={styles.muted}>{category.expenseTypes.join(", ")}</Text>
          ) : null}
          {categoryNameErrors.includes(index) ? (
            <Text accessibilityLiveRegion="polite" style={styles.fieldError}>
              {t("budget.categoryNameRequired")}
            </Text>
          ) : null}
          {categoryPercentageErrors.includes(index) ? (
            <FieldError message={t("budget.percentageRequired")} />
          ) : null}
        </View>
      ))}
      <Text
        style={allocationTotalError ? styles.fieldError : styles.muted}
        accessibilityLiveRegion={allocationTotalError ? "polite" : undefined}
      >
        {t("budget.total", { percentage: percentageTotal })}
      </Text>
      {allocationTotalError ? (
        <FieldError message={t("budget.invalidTotal")} />
      ) : null}
      <Pressable accessibilityRole="button" onPress={addCategory}>
        <Text style={styles.link}>{t("budget.addCategory")}</Text>
      </Pressable>
    </>
  );
}
