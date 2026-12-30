/**
 * Writes amounts of money the way people read them in the language.
 *
 * In Portugal that is 1.676,22 €. Neither Portuguese locale gives it: "pt" is
 * Brazil's and puts the currency first, and "pt-PT" writes 1676,22 € with no
 * separator. German has exactly this form, for the numbers and signs only.
 */
export function moneyFormat(
  language: string,
  currency: string,
  options?: Pick<Intl.NumberFormatOptions, "maximumFractionDigits">,
) {
  return new Intl.NumberFormat(language.startsWith("pt") ? "de" : language, {
    ...options,
    style: "currency",
    currency,
  });
}

/** The decimals a currency has: two for the euro, none for the yen. */
export function currencyDecimals(currency: string) {
  try {
    const { maximumFractionDigits = 2 } = new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions();
    return maximumFractionDigits;
  } catch {
    // The code is still being typed.
    return 2;
  }
}

/**
 * A typed amount in ten-thousandths, the scale of the database's numeric(19,4).
 * Null when it is not an amount that exists in the currency, such as 1.234 euros.
 */
export function amountUnits(value: string, currency: string): number | null {
  const match = /^(\d{1,15})(?:[.,](\d{1,4}))?$/.exec(value.trim());
  if (!match) return null;
  const [, whole, fraction = ""] = match;
  if (/[1-9]/.test(fraction.slice(currencyDecimals(currency)))) return null;
  return Number(whole) * 10_000 + Number(fraction.padEnd(4, "0"));
}
