import type { TFunction } from "i18next";
import type { DraftCategory } from "./types";

/** Starting points for a new budget. Every set of percentages adds up to 100. */
export const categoryTemplates = {
  single: {
    housing: 35,
    food: 25,
    transport: 10,
    health: 5,
    leisure: 10,
    other: 15,
  },
  couple: {
    housing: 35,
    food: 25,
    transport: 12,
    health: 5,
    leisure: 13,
    other: 10,
  },
  family: {
    housing: 35,
    food: 25,
    children: 12,
    transport: 10,
    health: 6,
    leisure: 6,
    other: 6,
  },
  // Only what the flat pays for together, not each person's own expenses.
  sharedFlat: {
    rent: 55,
    sharedFood: 20,
    utilities: 15,
    household: 5,
    reserve: 5,
  },
} as const;

export type CategoryTemplate = keyof typeof categoryTemplates;
type CategoryKey =
  | keyof (typeof categoryTemplates)["family"]
  | keyof (typeof categoryTemplates)["sharedFlat"];

export const categoryTemplateKeys = Object.keys(
  categoryTemplates,
) as CategoryTemplate[];

/** Fills in the names, percentages and expense types in the app's language. */
export function draftFromTemplate(
  template: CategoryTemplate,
  t: TFunction,
): DraftCategory[] {
  const entries = Object.entries(categoryTemplates[template]) as [
    CategoryKey,
    number,
  ][];
  return entries.map(([key, percentage]) => ({
    name: t(`budget.templates.categories.${key}.name`),
    percentage: String(percentage),
    expenseTypes: [
      t(`budget.templates.categories.${key}.typeOne`),
      t(`budget.templates.categories.${key}.typeTwo`),
    ],
  }));
}
