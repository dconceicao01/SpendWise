export type VoiceLanguage = "pt" | "en";
export type SpokenExpense = {
  /** With a dot and two decimals, or null when no single amount was clear. */
  amount: string | null;
  /** YYYY-MM-DD, or null when no day was said. */
  date: string | null;
  /** What is left of the sentence once the amount and the day are taken out. */
  description: string;
};

type Token = {
  /** Lowercase and without accents. */
  text: string;
  start: number;
  end: number;
  used?: boolean;
};
type Read = { value: number; next: number };
type Amount = {
  cents: number;
  next: number;
  start: number;
  hasCurrency: boolean;
  hasCents: boolean;
};

const units: Record<VoiceLanguage, Record<string, number>> = {
  pt: {
    zero: 0,
    um: 1,
    uma: 1,
    dois: 2,
    duas: 2,
    tres: 3,
    quatro: 4,
    cinco: 5,
    seis: 6,
    sete: 7,
    oito: 8,
    nove: 9,
  },
  en: {
    zero: 0,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
  },
};
const teens: Record<VoiceLanguage, Record<string, number>> = {
  pt: {
    dez: 10,
    onze: 11,
    doze: 12,
    treze: 13,
    catorze: 14,
    quatorze: 14,
    quinze: 15,
    dezasseis: 16,
    dezesseis: 16,
    dezassete: 17,
    dezessete: 17,
    dezoito: 18,
    dezanove: 19,
    dezenove: 19,
  },
  en: {
    ten: 10,
    eleven: 11,
    twelve: 12,
    thirteen: 13,
    fourteen: 14,
    fifteen: 15,
    sixteen: 16,
    seventeen: 17,
    eighteen: 18,
    nineteen: 19,
  },
};
const tens: Record<VoiceLanguage, Record<string, number>> = {
  pt: {
    vinte: 20,
    trinta: 30,
    quarenta: 40,
    cinquenta: 50,
    sessenta: 60,
    setenta: 70,
    oitenta: 80,
    noventa: 90,
  },
  en: {
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
    sixty: 60,
    seventy: 70,
    eighty: 80,
    ninety: 90,
  },
};
const hundredsPt: Record<string, number> = {
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quatrocentas: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  seiscentas: 600,
  setecentos: 700,
  setecentas: 700,
  oitocentos: 800,
  oitocentas: 800,
  novecentos: 900,
  novecentas: 900,
};
const ordinalsEn = [
  "first second third fourth fifth sixth seventh eighth ninth tenth eleventh",
  "twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth",
  "nineteenth twentieth",
]
  .join(" ")
  .split(" ");
const months: Record<VoiceLanguage, string[]> = {
  pt: "janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro".split(
    " ",
  ),
  en: "january february march april may june july august september october november december".split(
    " ",
  ),
};
const weekdays: Record<VoiceLanguage, string[]> = {
  pt: "domingo segunda terca quarta quinta sexta sabado".split(" "),
  en: "sunday monday tuesday wednesday thursday friday saturday".split(" "),
};
const words = (list: string) => new Set(list.split(" "));
const currencies = words(
  "€ $ £ eur euro euros dolar dolares libra libras real reais dollar dollars pound pounds quid buck bucks paus",
);
const centWords = words(
  "centimo centimos centavo centavos cent cents pence penny pennies",
);
const punctuation = words(", . ; : ! ?");
// Words around the amount and the day that say nothing about the expense.
const fillers: Record<VoiceLanguage, Set<string>> = {
  pt: words(
    "a ao aos as o os e eu nos um uma uns umas de do da dos das em no na nos nas num numa por pelo pela para com foi foram custou custaram gastei gastamos paguei pagamos comprei compramos despesa valor dia mais ou menos cerca hum",
  ),
  en: words(
    "a an the and i we it was were cost costs of for on at in to from with by my our spent paid bought got expense amount about around um uh",
  ),
};

const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function tokenize(text: string): Token[] {
  const pattern =
    /\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?(?!\d)|\d{1,2}[:h]\d{2}(?!\d)|\d{1,3}(?:[\u00a0\u202f]\d{3})+(?!\d)|\d+(?:[.,]\d+)*(?:st|nd|rd|th)?|[€$£]|\p{L}+|[^\s\p{L}\d]/giu;
  return Array.from(text.matchAll(pattern), (match) => ({
    text: plain(match[0]),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/** Reads what a person said about one expense, in Portuguese or English. */
export function parseSpokenExpense(
  transcript: string,
  language: VoiceLanguage,
  today: string,
): SpokenExpense {
  // Composed accents keep the positions the same in both versions of the text.
  const text = transcript.normalize("NFC").trim();
  const tokens = tokenize(text);
  const date = takeDate(tokens, language, today);
  const amount = takeAmount(tokens, language);
  return { amount, date, description: describe(text, tokens, language) };
}

// Numbers

function isBreak(tokens: Token[], index: number) {
  const token = tokens[index];
  return !token || token.used || punctuation.has(token.text);
}

/** A whole number in digits or words, such as "25" or "vinte e cinco". */
function readInteger(
  tokens: Token[],
  index: number,
  language: VoiceLanguage,
): Read | null {
  const thousand = language === "pt" ? "mil" : "thousand";
  const first =
    readDigits(tokens, index) ?? readHundreds(tokens, index, language);
  if (!first) {
    if (language !== "pt" || wordAt(tokens, index) !== thousand) return null;
    return addRest({ value: 1000, next: index + 1 });
  }
  if (wordAt(tokens, first.next) !== thousand) return first;
  return addRest({ value: first.value * 1000, next: first.next + 1 });

  function addRest(start: Read): Read {
    const joined = isAnd(tokens, start.next, language)
      ? start.next + 1
      : start.next;
    const rest = readHundreds(tokens, joined, language);
    return rest ? { value: start.value + rest.value, next: rest.next } : start;
  }
}

function wordAt(tokens: Token[], index: number) {
  const token = tokens[index];
  return token && !token.used ? token.text : "";
}

function isAnd(tokens: Token[], index: number, language: VoiceLanguage) {
  return wordAt(tokens, index) === (language === "pt" ? "e" : "and");
}

function readDigits(tokens: Token[], index: number): Read | null {
  const text = wordAt(tokens, index);
  return /^\d{1,9}$/.test(text)
    ? { value: Number(text), next: index + 1 }
    : null;
}

function readHundreds(
  tokens: Token[],
  index: number,
  language: VoiceLanguage,
): Read | null {
  const text = wordAt(tokens, index);
  if (language === "pt") {
    const hundreds = hundredsPt[text];
    if (!hundreds) return readTens(tokens, index, language);
    const rest = isAnd(tokens, index + 1, language)
      ? readTens(tokens, index + 2, language)
      : null;
    return rest
      ? { value: hundreds + rest.value, next: rest.next }
      : { value: hundreds, next: index + 1 };
  }
  const count = text === "a" ? 1 : units.en[text];
  if (!count || wordAt(tokens, index + 1) !== "hundred") {
    return readTens(tokens, index, language);
  }
  const next = isAnd(tokens, index + 2, language) ? index + 3 : index + 2;
  const rest = readTens(tokens, next, language);
  return rest
    ? { value: count * 100 + rest.value, next: rest.next }
    : { value: count * 100, next: index + 2 };
}

function readTens(
  tokens: Token[],
  index: number,
  language: VoiceLanguage,
): Read | null {
  const text = wordAt(tokens, index);
  const small = units[language][text] ?? teens[language][text];
  if (small !== undefined) return { value: small, next: index + 1 };
  const ten = tens[language][text];
  if (!ten) return null;
  let next = index + 1;
  if (language === "pt" && isAnd(tokens, next, language)) next += 1;
  if (language === "en" && wordAt(tokens, next) === "-") next += 1;
  const unit = units[language][wordAt(tokens, next)];
  return unit
    ? { value: ten + unit, next: next + 1 }
    : { value: ten, next: index + 1 };
}

// Amount

/** Digits with separators, in cents: "12,50", "1.250,00", "1,250". */
function digitsToCents(text: string): { cents: number; hasCents: boolean } {
  const compact = text.replace(/[\u00a0\u202f]/g, "");
  const separator = Math.max(
    compact.lastIndexOf(","),
    compact.lastIndexOf("."),
  );
  const decimals = separator < 0 ? "" : compact.slice(separator + 1);
  const isGrouping = decimals.length === 3 && !/^0[.,]/.test(compact);
  if (separator < 0 || isGrouping) {
    return {
      cents: Number(compact.replace(/[.,]/g, "")) * 100,
      hasCents: false,
    };
  }
  const whole = Number(compact.slice(0, separator).replace(/[.,]/g, ""));
  const cents = Number(decimals.slice(0, 2).padEnd(2, "0"));
  return { cents: whole * 100 + cents, hasCents: true };
}

function readAmount(
  tokens: Token[],
  start: number,
  language: VoiceLanguage,
): Amount | null {
  const isPt = language === "pt";
  let index = start;
  let hasCurrency = false;
  const takeCurrency = () => {
    if (!currencies.has(wordAt(tokens, index))) return;
    hasCurrency = true;
    index += 1;
  };
  const done = (cents: number, hasCents: boolean): Amount => ({
    cents,
    next: index,
    start,
    hasCurrency,
    hasCents,
  });

  if (/^[€$£]$/.test(wordAt(tokens, index))) takeCurrency();

  // "meio euro", "half a euro"
  if (wordAt(tokens, index) === (isPt ? "meio" : "half")) {
    index += !isPt && wordAt(tokens, index + 1) === "a" ? 2 : 1;
    takeCurrency();
    return hasCurrency ? done(50, true) : null;
  }

  const digits = wordAt(tokens, index);
  if (/^\d[\d.,\u00a0\u202f]*[.,\u00a0\u202f]\d+$/.test(digits)) {
    const read = digitsToCents(digits);
    index += 1;
    if (read.hasCents) {
      takeCurrency();
      return done(read.cents, true);
    }
    return withCents(read.cents);
  }

  const whole = readInteger(tokens, index, language);
  if (!whole) return null;
  index = whole.next;
  if (centWords.has(wordAt(tokens, index))) {
    index += 1;
    hasCurrency = true;
    return done(whole.value, true);
  }
  return withCents(whole.value * 100);

  /** Looks for the part after the units: "e meio", "e cinquenta", "fifty". */
  function withCents(wholeCents: number): Amount {
    takeCurrency();
    const pointed = readPointed();
    if (pointed !== null) return done(wholeCents + pointed, true);

    const joined = isAnd(tokens, index, language);
    const next = joined ? index + 1 : index;
    if (joined) {
      const half = wordAt(tokens, next);
      const isHalf = isPt
        ? half === "meio" || half === "meia"
        : half === "half" ||
          (half === "a" && wordAt(tokens, next + 1) === "half");
      if (isHalf) {
        index = next + (half === "a" ? 2 : 1);
        takeCurrency();
        return done(wholeCents + 50, true);
      }
    }
    // "twelve oh five"
    const hasOh = !isPt && wordAt(tokens, next) === "oh";
    const cents = readInteger(tokens, hasOh ? next + 1 : next, language);
    if (cents && cents.value > 0 && cents.value < 100) {
      const isNamed = centWords.has(wordAt(tokens, cents.next));
      // "12 euros e 5" is 12.05, but in "12 euros e 2 cafés" the 2 is not money.
      const isSmallEnding =
        hasCurrency && joined && isBreak(tokens, cents.next);
      const isLarge =
        cents.value >= 10 && (joined || hasCurrency || !isPt || isTwoDigits());
      if (isNamed || hasOh || isSmallEnding || isLarge) {
        index = cents.next + (isNamed ? 1 : 0);
        if (isNamed) hasCurrency = true;
        takeCurrency();
        return done(wholeCents + cents.value, true);
      }
    }
    return done(wholeCents, false);
  }

  function isTwoDigits() {
    return /^\d{2}$/.test(wordAt(tokens, index));
  }

  /** "doze vírgula cinco", "twelve point five" */
  function readPointed(): number | null {
    const isPoint = isPt
      ? ["virgula", "ponto"].includes(wordAt(tokens, index))
      : wordAt(tokens, index) === "point";
    if (!isPoint) return null;
    const first = readInteger(tokens, index + 1, language);
    if (!first || first.value > 99) return null;
    index = first.next;
    let cents = first.value;
    if (first.value < 10) {
      const second = readInteger(tokens, index, language);
      cents = first.value * 10;
      if (second && second.value < 10) {
        cents += second.value;
        index = second.next;
      }
    }
    takeCurrency();
    return cents;
  }
}

function takeAmount(tokens: Token[], language: VoiceLanguage): string | null {
  const found: Amount[] = [];
  for (let index = 0; index < tokens.length;) {
    const amount = readAmount(tokens, index, language);
    // "um café" and "one coffee" are not amounts.
    const isArticle =
      amount &&
      !amount.hasCurrency &&
      amount.next === index + 1 &&
      ["um", "uma", "one"].includes(tokens[index].text);
    if (amount && amount.cents > 0 && !isArticle) found.push(amount);
    index = amount ? amount.next : index + 1;
  }
  // Dictation can write "twelve fifty" as a time.
  const times = tokens.flatMap((token, index): Amount[] => {
    const match = /^(\d{1,2})[:h](\d{2})$/.exec(token.text);
    if (!match || token.used) return [];
    if (["as", "at"].includes(wordAt(tokens, index - 1))) return [];
    const hasCurrency = currencies.has(wordAt(tokens, index + 1));
    return [
      {
        cents: Number(match[1]) * 100 + Number(match[2]),
        start: index,
        next: index + (hasCurrency ? 2 : 1),
        hasCurrency,
        hasCents: true,
      },
    ];
  });

  // The clearest kind of amount wins. Two of the same kind are left to the person.
  const groups = [
    [...found, ...times].filter((item) => item.hasCurrency),
    found.filter((item) => item.hasCents),
    found,
    times,
  ];
  const clearest = groups.find((group) => group.length > 0);
  if (!clearest || clearest.length > 1) return null;
  const [{ cents, start, next }] = clearest;
  markUsed(tokens, start, next);
  return (cents / 100).toFixed(2);
}

function markUsed(tokens: Token[], start: number, end: number) {
  for (let index = start; index < end; index += 1) tokens[index].used = true;
}

// Day

const dayMs = 24 * 60 * 60 * 1000;
const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The latest such day that is not after today; months count from 1. */
function latestDay(
  today: string,
  day: number,
  month?: number,
  year?: number,
): string | null {
  const [thisYear, thisMonth] = today.split("-").map(Number);
  // Eight years back always include a 29 February.
  for (let back = 0; back <= (month ? 8 : 12); back += 1) {
    const time = month
      ? Date.UTC(year ?? thisYear - back, month - 1, day)
      : Date.UTC(thisYear, thisMonth - 1 - back, day);
    const exists = new Date(time).getUTCDate() === day;
    if (exists && (year || isoDate(time) <= today)) return isoDate(time);
    if (year) return null;
  }
  return null;
}

function takeDate(
  tokens: Token[],
  language: VoiceLanguage,
  today: string,
): string | null {
  for (let index = 0; index < tokens.length; index += 1) {
    const found =
      language === "pt"
        ? readDatePt(tokens, index, today)
        : readDateEn(tokens, index, today);
    const numeric = found ?? readNumericDate(tokens, index, today);
    if (!numeric) continue;
    markUsed(tokens, index, numeric.next);
    return numeric.date;
  }
  return null;
}

type ReadDate = { date: string; next: number };

function matches(tokens: Token[], index: number, phrase: string) {
  const parts = phrase.split(" ");
  return parts.every((part, offset) => wordAt(tokens, index + offset) === part)
    ? index + parts.length
    : 0;
}

function firstMatch(tokens: Token[], index: number, phrases: string[]) {
  for (const phrase of phrases) {
    const next = matches(tokens, index, phrase);
    if (next) return next;
  }
  return 0;
}

function daysBefore(today: string, days: number) {
  return isoDate(Date.parse(`${today}T00:00:00Z`) - days * dayMs);
}

/** The last time that weekday came round, not counting today. */
function lastWeekday(today: string, weekday: number) {
  const current = new Date(`${today}T00:00:00Z`).getUTCDay();
  return daysBefore(today, (current - weekday + 7) % 7 || 7);
}

/** "25/12", "25-12-2026". The day comes first unless that is impossible. */
function readNumericDate(
  tokens: Token[],
  index: number,
  today: string,
): ReadDate | null {
  const match = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?$/.exec(
    wordAt(tokens, index),
  );
  if (!match) return null;
  const [first, second] = [Number(match[1]), Number(match[2])];
  const year = match[3] ? Number(match[3].padStart(4, "20")) : undefined;
  const [day, month] =
    second > 12 && first <= 12 ? [second, first] : [first, second];
  if (!day || !month || month > 12) return null;
  const date = latestDay(today, day, month, year);
  return date ? { date, next: index + 1 } : null;
}

function readYear(tokens: Token[], index: number, connector: string) {
  const at = wordAt(tokens, index) === connector ? index + 1 : index;
  const text = wordAt(tokens, at);
  return /^20\d{2}$/.test(text)
    ? { year: Number(text), next: at + 1 }
    : { year: undefined, next: index };
}

function readDatePt(
  tokens: Token[],
  index: number,
  today: string,
): ReadDate | null {
  const withTimeOfDay = (days: number, next: number): ReadDate => ({
    date: daysBefore(today, days),
    next:
      firstMatch(
        tokens,
        next,
        ["a", "de", "da", "pela"].flatMap((word) =>
          ["noite", "manha", "tarde"].map((part) => `${word} ${part}`),
        ),
      ) || next,
  });
  const relative: [number, string[]][] = [
    [
      2,
      [
        "anteontem",
        "antes de ontem",
        "antes - de - ontem",
        "ante ontem",
        "ante - ontem",
      ],
    ],
    [1, ["ontem"]],
    [0, ["hoje", "esta manha", "esta tarde", "esta noite"]],
    [-1, ["amanha"]],
  ];
  for (const [days, phrases] of relative) {
    const next = firstMatch(tokens, index, phrases);
    if (next) return withTimeOfDay(days, next);
  }

  // "há três dias", "há uma semana"
  if (wordAt(tokens, index) === "ha") {
    const count = readInteger(tokens, index + 1, "pt");
    const unit = count && wordAt(tokens, count.next);
    if (count && unit && /^(dia|dias|semana|semanas)$/.test(unit)) {
      const days = count.value * (unit.startsWith("semana") ? 7 : 1);
      if (days <= 366)
        return { date: daysBefore(today, days), next: count.next + 1 };
    }
  }

  // "sexta", "na segunda-feira", "sábado passado"
  const prefixed = ["na", "no", "nesta", "neste"].includes(
    wordAt(tokens, index),
  );
  const nameAt = prefixed ? index + 1 : index;
  const weekday = weekdays.pt.indexOf(wordAt(tokens, nameAt));
  if (weekday >= 0) {
    let next = nameAt + 1;
    const afterFair =
      firstMatch(tokens, next, ["- feira", "feira"]) || undefined;
    next = afterFair ?? next;
    const afterPast = firstMatch(tokens, next, ["passada", "passado"]);
    next = afterPast || next;
    // "Segunda", "quarta" and "quinta" also mean second, fourth and farm.
    const isClear =
      weekday === 0 ||
      weekday === 6 ||
      afterFair !== undefined ||
      afterPast > 0 ||
      (!["a", "da", "uma"].includes(wordAt(tokens, nameAt - 1)) &&
        (isBreak(tokens, next) ||
          readAmount(tokens, next, "pt") !== null ||
          ["a", "ao", "gastei", "paguei"].includes(wordAt(tokens, next)) ||
          (prefixed &&
            !["mao", "via", "vez", "do", "da", "de"].includes(
              wordAt(tokens, next),
            ))));
    if (isClear) {
      return {
        ...withTimeOfDay(0, next),
        date: lastWeekday(today, weekday),
      };
    }
  }

  // "dia 25", "no dia 25 de dezembro", "25 de dezembro de 2026"
  const dayAt = ["no", "em", "a"].includes(wordAt(tokens, index))
    ? index + 1
    : index;
  const hasDayWord = wordAt(tokens, dayAt) === "dia";
  if (dayAt !== index && !hasDayWord) return null;
  const numberAt = hasDayWord ? dayAt + 1 : dayAt;
  const day = ["primeiro", "1o"].includes(wordAt(tokens, numberAt))
    ? { value: 1, next: numberAt + 1 }
    : readInteger(tokens, numberAt, "pt");
  if (!day || day.value < 1 || day.value > 31) return null;
  const month =
    wordAt(tokens, day.next) === "de"
      ? months.pt.indexOf(wordAt(tokens, day.next + 1)) + 1
      : 0;
  if (!month && !hasDayWord) return null;
  const { year, next } = month
    ? readYear(tokens, day.next + 2, "de")
    : { year: undefined, next: day.next };
  const date = latestDay(today, day.value, month || undefined, year);
  return date ? { date, next } : null;
}

function readOrdinalEn(tokens: Token[], index: number): Read | null {
  const text = wordAt(tokens, index);
  const digits = /^(\d{1,2})(?:st|nd|rd|th)$/.exec(text);
  if (digits) return { value: Number(digits[1]), next: index + 1 };
  if (text === "thirtieth") return { value: 30, next: index + 1 };
  const simple = ordinalsEn.indexOf(text) + 1;
  if (simple) return { value: simple, next: index + 1 };
  const ten = tens.en[text];
  if (ten !== 20 && ten !== 30) return null;
  const unitAt = wordAt(tokens, index + 1) === "-" ? index + 2 : index + 1;
  const unit = ordinalsEn.indexOf(wordAt(tokens, unitAt)) + 1;
  return unit > 0 && unit < 10 ? { value: ten + unit, next: unitAt + 1 } : null;
}

function readDateEn(
  tokens: Token[],
  index: number,
  today: string,
): ReadDate | null {
  const relative: [number, string[]][] = [
    [2, ["the day before yesterday", "day before yesterday"]],
    [1, ["yesterday", "last night"]],
    [0, ["today", "tonight", "this morning", "this afternoon", "this evening"]],
    [-1, ["tomorrow"]],
  ];
  for (const [days, phrases] of relative) {
    const next = firstMatch(tokens, index, phrases);
    if (!next) continue;
    const timed = firstMatch(tokens, next, ["morning", "afternoon", "evening"]);
    return { date: daysBefore(today, days), next: timed || next };
  }

  // "three days ago", "a week ago"
  const count = ["a", "one"].includes(wordAt(tokens, index))
    ? { value: 1, next: index + 1 }
    : readInteger(tokens, index, "en");
  if (count && wordAt(tokens, count.next + 1) === "ago") {
    const unit = wordAt(tokens, count.next);
    const days = count.value * (/^weeks?$/.test(unit) ? 7 : 1);
    if (/^(day|week)s?$/.test(unit) && days <= 366)
      return { date: daysBefore(today, days), next: count.next + 2 };
  }

  // "Friday", "on Friday", "last Friday"
  const prefixed = ["on", "last"].includes(wordAt(tokens, index));
  const nameAt = prefixed ? index + 1 : index;
  const weekday = weekdays.en.indexOf(wordAt(tokens, nameAt));
  if (weekday >= 0) {
    const timed = firstMatch(tokens, nameAt + 1, [
      "morning",
      "afternoon",
      "evening",
      "night",
    ]);
    return { date: lastWeekday(today, weekday), next: timed || nameAt + 1 };
  }

  // "the 5th", "5 December", "the fifth of December", "December 5th"
  const afterThe = firstMatch(tokens, index, ["on the", "the", "on"]) || index;
  const monthFirst = months.en.indexOf(wordAt(tokens, afterThe)) + 1;
  if (monthFirst) {
    const dayAt = wordAt(tokens, afterThe + 1) === "the" ? 2 : 1;
    const day =
      readOrdinalEn(tokens, afterThe + dayAt) ??
      readInteger(tokens, afterThe + dayAt, "en");
    if (!day || day.value < 1 || day.value > 31) return null;
    const { year, next } = readYear(tokens, day.next, ",");
    const date = latestDay(today, day.value, monthFirst, year);
    return date ? { date, next } : null;
  }
  const ordinal = readOrdinalEn(tokens, afterThe);
  const day = ordinal ?? readInteger(tokens, afterThe, "en");
  if (!day || day.value < 1 || day.value > 31) return null;
  const monthAt = wordAt(tokens, day.next) === "of" ? day.next + 1 : day.next;
  const month = months.en.indexOf(wordAt(tokens, monthAt)) + 1;
  if (!month) {
    // "The second coffee" is not a day.
    const isDay =
      ordinal &&
      wordAt(tokens, afterThe - 1) === "the" &&
      (isBreak(tokens, ordinal.next) ||
        readAmount(tokens, ordinal.next, "en") !== null);
    const date = isDay ? latestDay(today, day.value) : null;
    return date ? { date, next: day.next } : null;
  }
  const { year, next } = readYear(tokens, monthAt + 1, ",");
  const date = latestDay(today, day.value, month, year);
  return date ? { date, next } : null;
}

// Description

function describe(text: string, tokens: Token[], language: VoiceLanguage) {
  const parts: string[] = [];
  let part: Token[] = [];
  const isEdge = (token: Token | undefined) =>
    token !== undefined &&
    (/^[^\p{L}\d]+$/u.test(token.text) || fillers[language].has(token.text));
  const finish = () => {
    while (isEdge(part[0])) part.shift();
    while (isEdge(part.at(-1))) part.pop();
    const [first, last] = [part[0], part.at(-1)];
    if (first && last) parts.push(text.slice(first.start, last.end));
    part = [];
  };
  for (const token of tokens) {
    if (token.used) finish();
    else part.push(token);
  }
  finish();
  const description = parts.join(", ").replace(/\s+/g, " ").slice(0, 500);
  return description.charAt(0).toUpperCase() + description.slice(1);
}
