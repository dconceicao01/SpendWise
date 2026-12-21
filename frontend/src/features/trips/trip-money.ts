// Integer ten-thousandths match the database's numeric(19,4) scale.
export function units(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d{1,10}(\.\d{1,4})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  return Number(whole) * 10000 + Number(fraction.padEnd(4, "0"));
}
