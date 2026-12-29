import { parseSpokenExpense } from "./voice-expense";

// A Tuesday.
const today = "2026-12-29";
type Phrase = [
  said: string,
  amount: string | null,
  date: string | null,
  description: string,
];

const portuguese: Phrase[] = [
  ["doze euros e meio, almoço, ontem", "12.50", "2026-12-28", "Almoço"],
  ["12,50 € almoço ontem", "12.50", "2026-12-28", "Almoço"],
  ["almoço 12 e 50", "12.50", null, "Almoço"],
  ["doze e cinquenta almoço hoje", "12.50", "2026-12-29", "Almoço"],
  ["gastei vinte e cinco euros no supermercado", "25.00", null, "Supermercado"],
  [
    "paguei 40 euros de gasolina ontem à noite",
    "40.00",
    "2026-12-28",
    "Gasolina",
  ],
  ["café oitenta cêntimos", "0.80", null, "Café"],
  ["um café, um euro e vinte", "1.20", null, "Café"],
  ["dois cafés 3 euros e 5 cêntimos", "3.05", null, "Dois cafés"],
  ["renda mil e duzentos euros dia 1", "1200.00", "2026-12-01", "Renda"],
  ["renda 1.250,00 € no dia um de dezembro", "1250.00", "2026-12-01", "Renda"],
  [
    "dois mil trezentos e quarenta e cinco euros computador",
    "2345.00",
    null,
    "Computador",
  ],
  [
    "jantar no Pingo Doce por trinta e dois euros na sexta",
    "32.00",
    "2026-12-25",
    "Jantar no Pingo Doce",
  ],
  [
    "farmácia sete vírgula cinco euros anteontem",
    "7.50",
    "2026-12-27",
    "Farmácia",
  ],
  ["comprei pão por meio euro", "0.50", null, "Pão"],
  ["cinema 15 euros sábado passado", "15.00", "2026-12-26", "Cinema"],
  [
    "cento e vinte e cinco euros e trinta, dentista, segunda-feira",
    "125.30",
    "2026-12-28",
    "Dentista",
  ],
  [
    "dia vinte e quatro cinquenta euros prenda",
    "50.00",
    "2026-12-24",
    "Prenda",
  ],
  ["livro em segunda mão 8 euros", "8.00", null, "Livro em segunda mão"],
  ["táxi há três dias 9,80", "9.80", "2026-12-26", "Táxi"],
  ["água 25/11 18 euros", "18.00", "2026-11-25", "Água"],
  [
    "almoço com a Ana em 30 de dezembro, 20 euros",
    "20.00",
    "2025-12-30",
    "Almoço com a Ana",
  ],
  ["almoço 12:50", "12.50", null, "Almoço"],
  ["fruta 12 50", "12.50", null, "Fruta"],
  ["almoço ontem", null, "2026-12-28", "Almoço"],
  [
    "12 euros almoço e 3 euros café",
    null,
    null,
    "12 euros almoço e 3 euros café",
  ],
  ["", null, null, ""],
  // Written after the rules, to check phrases they were not made for.
  [
    "Fui ao cinema ontem e gastei 14 euros",
    "14.00",
    "2026-12-28",
    "Fui ao cinema",
  ],
  ["ginásio trinta e nove e noventa", "39.90", null, "Ginásio"],
  ["almoço de sexta 11 euros", "11.00", "2026-12-25", "Almoço"],
  ["almoço para 4 pessoas 52 euros", "52.00", null, "Almoço para 4 pessoas"],
  ["30 paus gasolina", "30.00", null, "Gasolina"],
];

const english: Phrase[] = [
  ["twelve fifty, lunch, yesterday", "12.50", "2026-12-28", "Lunch"],
  ["£12.50 lunch yesterday", "12.50", "2026-12-28", "Lunch"],
  ["lunch twelve euros and fifty cents", "12.50", null, "Lunch"],
  ["I spent twenty-five euros on groceries", "25.00", null, "Groceries"],
  ["twenty five fifty groceries today", "25.50", "2026-12-29", "Groceries"],
  ["coffee eighty cents", "0.80", null, "Coffee"],
  ["one coffee, one euro twenty", "1.20", null, "One coffee"],
  [
    "rent one thousand two hundred euros on the first",
    "1200.00",
    "2026-12-01",
    "Rent",
  ],
  ["rent 1,250 euros on December 1st", "1250.00", "2026-12-01", "Rent"],
  [
    "a hundred and twenty euros dentist last Friday",
    "120.00",
    "2026-12-25",
    "Dentist",
  ],
  ["paid forty pounds for petrol last night", "40.00", "2026-12-28", "Petrol"],
  [
    "seven point five euros pharmacy the day before yesterday",
    "7.50",
    "2026-12-27",
    "Pharmacy",
  ],
  ["twelve oh five lunch", "12.05", null, "Lunch"],
  ["bread for half a euro", "0.50", null, "Bread"],
  [
    "twelve and a half euros cinema on Saturday",
    "12.50",
    "2026-12-26",
    "Cinema",
  ],
  ["taxi three days ago nine euros", "9.00", "2026-12-26", "Taxi"],
  ["two coffees three euros", "3.00", null, "Two coffees"],
  [
    "dinner at Lidl on the 24th 18 euros",
    "18.00",
    "2026-12-24",
    "Dinner at Lidl",
  ],
  [
    "the twenty-fourth of December gifts fifty euros",
    "50.00",
    "2026-12-24",
    "Gifts",
  ],
  ["water bill 25/11 18 euros", "18.00", "2026-11-25", "Water bill"],
  ["the second coffee two euros", "2.00", null, "Second coffee"],
  ["lunch 12:50", "12.50", null, "Lunch"],
  ["lunch yesterday", null, "2026-12-28", "Lunch"],
  [
    "lunch 12 euros and coffee 3 euros",
    null,
    null,
    "Lunch 12 euros and coffee 3 euros",
  ],
  // Written after the rules, to check phrases they were not made for.
  ["yesterday I spent fifteen euros at Lidl", "15.00", "2026-12-28", "Lidl"],
  ["gym thirty nine ninety", "39.90", null, "Gym"],
  ["medicine 7 euros 80 two days ago", "7.80", "2026-12-27", "Medicine"],
  [
    "birthday present twenty five euros 20 December",
    "25.00",
    "2026-12-20",
    "Birthday present",
  ],
];

it.each(portuguese)(
  "reads in Portuguese: %s",
  (said, amount, date, description) => {
    expect(parseSpokenExpense(said, "pt", today)).toEqual({
      amount,
      date,
      description,
    });
  },
);

it.each(english)("reads in English: %s", (said, amount, date, description) => {
  expect(parseSpokenExpense(said, "en", today)).toEqual({
    amount,
    date,
    description,
  });
});

it("takes the latest day that has already passed", () => {
  const day = (said: string, on: string) =>
    parseSpokenExpense(said, "pt", on).date;
  expect(day("dia 31", "2026-03-10")).toBe("2026-01-31");
  expect(day("25 de dezembro", "2027-01-02")).toBe("2026-12-25");
  expect(day("29 de fevereiro", "2026-12-29")).toBe("2024-02-29");
  expect(day("terça", today)).toBe("2026-12-22");
  expect(day("31/02/2026", today)).toBeNull();
});
