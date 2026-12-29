import { createInstance } from "i18next";
import en from "@/i18n/locales/en.json";
import pt from "@/i18n/locales/pt.json";
import { classifySpokenExpense } from "./voice-classification";
import { draftFromTemplate } from "./workspace/category-templates";

/** The budget a person gets from the "family" starting point. */
function familyBudget(language: "pt" | "en") {
  const i18n = createInstance();
  void i18n.init({
    lng: language,
    resources: { pt: { translation: pt }, en: { translation: en } },
    initAsync: false,
  });
  const drafts = draftFromTemplate("family", i18n.t);
  const categories = drafts.map(({ name }) => ({ id: name, name }));
  const labels = Object.fromEntries(
    drafts.map(({ name, expenseTypes }) => [
      name,
      (expenseTypes ?? []).map((type) => label(name, type)),
    ]),
  );
  return { categories, labels };
}
const label = (categoryId: string, name: string, isSystem = false) => ({
  id: name,
  budget_id: "home",
  category_id: categoryId,
  name,
  is_system: isSystem,
  created_at: "2026-12-01",
});

it.each([
  ["Almoço", "Restaurantes"],
  ["Pequeno-almoço", "Restaurantes"],
  ["Almoço no Continente", "Restaurantes"],
  ["Compras no Pingo Doce", "Supermercado"],
  ["Gasolina", "Combustível"],
  ["Uber Eats", "Restaurantes"],
  ["Uber", "Transportes públicos"],
  ["Conta da luz", "Água, luz e internet"],
  ["Renda", "Renda ou prestação"],
  ["Dentista", "Consultas"],
  ["Netflix", "Subscrições"],
  ["Cinema", "Saídas"],
  ["Compras", "Compras"],
  ["Prenda para a Ana", null],
])("finds the Portuguese type for %s", (said, expected) => {
  const { categories, labels } = familyBudget("pt");
  const found = classifySpokenExpense(said, categories, labels, []);
  expect(found?.labelId ?? null).toBe(expected);
});

it.each([
  ["Lunch", "Restaurants"],
  ["Bread and milk", "Groceries"],
  ["Petrol", "Fuel"],
  ["Train to Porto", "Public transport"],
  ["Water bill", "Bills"],
  ["Rent", "Rent or mortgage"],
  ["Pharmacy", "Pharmacy"],
  ["Shoes", "Shopping"],
  ["Present for Ana", null],
])("finds the English type for %s", (said, expected) => {
  const { categories, labels } = familyBudget("en");
  const found = classifySpokenExpense(said, categories, labels, []);
  expect(found?.labelId ?? null).toBe(expected);
});

it("follows the last choice, and leaves the type open when it is unclear", () => {
  const categories = [
    { id: "food", name: "Food" },
    { id: "trips", name: "Trips" },
  ];
  const unclassified = { food: [label("food", "Unclassified", true)] };
  expect(classifySpokenExpense("Lunch", categories, unclassified, [])).toEqual({
    categoryId: "food",
    labelId: "",
  });
  const repeated = {
    food: [label("food", "Restaurants")],
    trips: [{ ...label("trips", "Restaurants"), id: "away" }],
  };
  expect(classifySpokenExpense("Lunch", categories, repeated, [])).toBeNull();
  const past = {
    category_id: "trips",
    label_id: "away",
    label: { name: "Restaurants", is_system: false },
    description: "lunch",
    spent_on: "2026-12-01",
  };
  expect(classifySpokenExpense("Lunch", categories, repeated, [past])).toEqual({
    categoryId: "trips",
    labelId: "away",
  });
});
