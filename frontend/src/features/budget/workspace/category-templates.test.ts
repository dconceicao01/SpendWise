import { categoryTemplateKeys, categoryTemplates } from "./category-templates";

it.each(categoryTemplateKeys)("splits the whole income in %s", (template) => {
  const percentages: number[] = Object.values(categoryTemplates[template]);
  expect(percentages.reduce((total, value) => total + value, 0)).toBe(100);
});
