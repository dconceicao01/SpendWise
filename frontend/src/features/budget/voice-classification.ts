import type { ExpenseEntry, ExpenseLabel } from "@/lib/spendwise-api";

type Category = { id: string; name: string };
type PastExpense = Pick<
  ExpenseEntry,
  "category_id" | "label_id" | "label" | "description" | "spent_on"
>;
/** An empty `labelId` means that only the category is known. */
export type SpokenClassification = { categoryId: string; labelId: string };

/**
 * What people say, and the names a budget may use for it, from the most to the
 * least specific. Accents, capitals and plurals do not matter.
 */
const themes: { said: string; names: string }[] = [
  {
    said: "almoço, jantar, pequeno almoço, lanche, café, restaurante, pizza, hambúrguer, sushi, pastel, uber eats, glovo, bolt food, lunch, dinner, breakfast, brunch, coffee, restaurant, takeaway, snack, burger",
    names:
      "restaurante, refeição, café, restaurant, eating out, meal, alimentação, comida, food",
  },
  {
    said: "supermercado, mercado, mercearia, continente, pingo doce, lidl, auchan, mercadona, minipreço, intermarché, aldi, tesco, pão, padaria, fruta, legumes, carne, peixe, leite, talho, groceries, supermarket, bread, bakery, fruit, vegetables, meat, fish, milk, butcher",
    names:
      "supermercado, mercearia, groceries, supermarket, alimentação, comida, food",
  },
  {
    said: "gasolina, gasóleo, combustível, galp, repsol, diesel, petrol, fuel",
    names:
      "combustível, gasolina, fuel, petrol, carro, car, transporte, transport",
  },
  {
    said: "estacionamento, portagem, via verde, parking, toll",
    names:
      "estacionamento, portagem, parking, carro, car, transporte, transport",
  },
  {
    said: "metro, autocarro, comboio, táxi, uber, bolt, passe, navegante, bus, train, tube, tram, cab",
    names: "transporte público, public transport, transporte, transport",
  },
  {
    said: "farmácia, medicamento, remédio, pharmacy, medicine, pills",
    names: "farmácia, medicamento, pharmacy, medicine, saúde, health",
  },
  {
    said: "consulta, médico, médica, dentista, hospital, doctor, dentist, appointment",
    names: "consulta, médico, appointment, doctor, saúde, health",
  },
  {
    said: "renda, prestação da casa, rent, mortgage",
    names: "renda, rent, mortgage, habitação, housing, casa, home",
  },
  {
    said: "luz, água, eletricidade, gás, edp, electricity, water bill, power bill, gas bill",
    names:
      "água, luz, eletricidade, power, water, electricity, bills, utilities, habitação, housing, casa, home",
  },
  {
    said: "internet, telemóvel, meo, vodafone, phone bill, wifi",
    names: "internet, telemóvel, phone, bills, utilities, casa, home",
  },
  {
    said: "escola, creche, propina, explicação, school, nursery, tuition",
    names: "escola, educação, school, education, filho, children",
  },
  {
    said: "netflix, spotify, hbo, disney, subscrição, assinatura, subscription",
    names: "subscrição, assinatura, subscription, lazer, leisure",
  },
  {
    said: "cinema, teatro, concerto, bar, cerveja, copos, museu, movie, theatre, concert, pub, beer, drinks, museum",
    names:
      "cinema, cultura, culture, saída, going out, lazer, leisure, entertainment",
  },
  {
    said: "roupa, sapatos, camisola, calças, zara, primark, clothes, shoes, shirt",
    names: "roupa, vestuário, clothes, clothing, compras, shopping",
  },
  {
    said: "detergente, limpeza, detergent, cleaning",
    names: "limpeza, cleaning",
  },
];

// Too broad to decide on their own when they are only part of a name.
const genericWords = new Set(
  "compra shopping casa home outro other conta bill produto product artigo item pagamento payment atividade activity para for the and com"
    .split(" ")
    .map(normalizeWord),
);

function normalizeWord(word: string) {
  return word
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/oes$/, "ao")
    .replace(/(?<=..)ies$/, "y")
    .replace(/(?<=...)s$/, "");
}

const normalize = (text: string) =>
  (text.match(/[\p{L}\d]+/gu) ?? []).map(normalizeWord);

/** Where a phrase starts in a list of words, or -1. */
function positionOf(text: string[], phrase: string[]) {
  if (!phrase.length) return -1;
  return text.findIndex((_, start) =>
    phrase.every((word, offset) => text[start + offset] === word),
  );
}

const normalizedThemes = themes.map(({ said, names }) => ({
  said: said.split(",").map(normalize),
  names: names.split(",").map(normalize),
}));

/** The theme said first; "Uber Eats" wins over "Uber". */
function findTheme(words: string[]) {
  let best: { names: string[][]; position: number; length: number } | null =
    null;
  for (const { said, names } of normalizedThemes) {
    for (const phrase of said) {
      const position = positionOf(words, phrase);
      if (position < 0) continue;
      if (
        !best ||
        position < best.position ||
        (position === best.position && phrase.length > best.length)
      )
        best = { names, position, length: phrase.length };
    }
  }
  return best?.names ?? [];
}

/**
 * Picks a category and type for what was said, only among those the budget
 * already has. Returns null when none or more than one would fit.
 */
export function classifySpokenExpense(
  description: string,
  categories: Category[],
  labelsByCategory: Record<string, ExpenseLabel[]>,
  pastExpenses: PastExpense[],
): SpokenClassification | null {
  const words = normalize(description);
  if (!words.length) return null;

  const labels = categories.flatMap((category) =>
    (labelsByCategory[category.id] ?? [])
      .filter((label) => !label.is_system)
      .map((label) => ({
        words: normalize(label.name),
        result: { categoryId: category.id, labelId: label.id },
      })),
  );
  const groups = categories.map((category) => ({
    words: normalize(category.name),
    result: { categoryId: category.id, labelId: "" },
  }));

  // What the person chose the last time they wrote the same thing.
  const latest = pastExpenses
    .filter(
      (expense) =>
        categories.some((category) => category.id === expense.category_id) &&
        normalize(expense.description ?? "").join(" ") === words.join(" "),
    )
    .sort((left, right) => right.spent_on.localeCompare(left.spent_on))[0];
  if (latest)
    return {
      categoryId: latest.category_id,
      labelId: latest.label.is_system ? "" : latest.label_id,
    };

  const single = (options: typeof labels) =>
    options.length === 1 ? options[0].result : null;
  const isGeneric = (word: string) => genericWords.has(word);
  const named = (options: typeof labels) =>
    options.filter((option) => positionOf(words, option.words) >= 0);
  const partlyNamed = (options: typeof labels) =>
    options.filter((option) =>
      option.words.some(
        (word) => word.length > 2 && !isGeneric(word) && words.includes(word),
      ),
    );

  const exact = named(labels).filter((label) => !label.words.every(isGeneric));
  if (exact.length) return single(exact);
  for (const name of findTheme(words)) {
    for (const options of [labels, groups]) {
      const fitting = options.filter(
        (option) => positionOf(option.words, name) >= 0,
      );
      if (fitting.length) return single(fitting);
    }
  }
  for (const fitting of [
    partlyNamed(labels),
    named(labels),
    named(groups),
    partlyNamed(groups),
  ])
    if (fitting.length) return single(fitting);
  return null;
}
