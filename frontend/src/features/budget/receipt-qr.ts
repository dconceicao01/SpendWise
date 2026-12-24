import type { ExpenseEntry } from "@/lib/spendwise-api";
import { currentExpenseAmount } from "./expense-amount";

export type ReceiptExpense = {
  amount: string;
  date: string;
  supplierNipc: string;
};

export type ReceiptQrResult =
  | { status: "expense"; receipt: ReceiptExpense }
  | { status: "not-expense" }
  | { status: "unrecognised" };

// Document types (field D) that record something the buyer paid or owes.
// Credit notes, quotes, table bills and transport documents are left out.
const expenseDocumentTypes = new Set([
  "FT", // Fatura
  "FS", // Fatura simplificada
  "FR", // Fatura-recibo
  "ND", // Nota de débito
  "VD", // Venda a dinheiro
  "TV", // Talão de venda
  "RC", // Recibo (IVA de caixa)
  "RG", // Outros recibos
]);

/**
 * Reads the QR code that certified billing software prints on Portuguese
 * invoices: `code:value` fields joined by `*`.
 * https://info.portaldasfinancas.gov.pt/pt/docs/Conteudos_1pagina/Documents/QR_Code_Technical_Specifications.pdf
 *
 * The code also holds the buyer's tax number (field B). It is never returned.
 */
export function parseReceiptQr(data: string): ReceiptQrResult {
  const fields = new Map<string, string>();
  for (const part of data.trim().split("*")) {
    const separator = part.indexOf(":");
    if (separator > 0) {
      fields.set(part.slice(0, separator), part.slice(separator + 1).trim());
    }
  }

  const supplierNipc = fields.get("A") ?? "";
  const documentType = fields.get("D");
  const documentStatus = fields.get("E");
  const date = parseDate(fields.get("F") ?? "");
  const total = fields.get("O") ?? "";
  if (
    !/^\d{9}$/.test(supplierNipc) ||
    !documentType ||
    !documentStatus ||
    !date ||
    !/^\d{1,15}\.\d{2}$/.test(total)
  ) {
    return { status: "unrecognised" };
  }

  if (
    documentStatus === "A" ||
    !expenseDocumentTypes.has(documentType) ||
    Number(total) === 0
  ) {
    return { status: "not-expense" };
  }

  return {
    status: "expense",
    receipt: {
      amount: total.replace(/^0+(?=\d)/, ""),
      date,
      supplierNipc,
    },
  };
}

function parseDate(value: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (!match) return null;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().startsWith(date)
    ? date
    : null;
}

type PastExpense = Pick<
  ExpenseEntry,
  | "category_id"
  | "label_id"
  | "label"
  | "amount"
  | "corrected_amount"
  | "description"
  | "spent_on"
  | "supplier_nipc"
>;

/** Category and type of the latest expense recorded for the same company. */
export function suggestClassification(
  pastExpenses: PastExpense[],
  supplierNipc: string,
  activeCategoryIds: string[],
): { categoryId: string; labelId: string } | null {
  const latest = pastExpenses
    .filter(
      (expense) =>
        expense.supplier_nipc === supplierNipc &&
        activeCategoryIds.includes(expense.category_id),
    )
    .sort((left, right) => right.spent_on.localeCompare(left.spent_on))[0];
  if (!latest) return null;
  return {
    categoryId: latest.category_id,
    labelId: latest.label.is_system ? "" : latest.label_id,
  };
}

/** What the person last wrote for the same company, usually the shop's name. */
export function latestDescription(
  pastExpenses: PastExpense[],
  supplierNipc: string,
): string {
  return (
    pastExpenses
      .filter(
        (expense) =>
          expense.supplier_nipc === supplierNipc && expense.description?.trim(),
      )
      .sort((left, right) => right.spent_on.localeCompare(left.spent_on))[0]
      ?.description?.trim() ?? ""
  );
}

export function isLikelyDuplicate(
  pastExpenses: PastExpense[],
  receipt: ReceiptExpense,
): boolean {
  return pastExpenses.some(
    (expense) =>
      expense.supplier_nipc === receipt.supplierNipc &&
      expense.spent_on === receipt.date &&
      currentExpenseAmount(expense) === Number(receipt.amount),
  );
}
