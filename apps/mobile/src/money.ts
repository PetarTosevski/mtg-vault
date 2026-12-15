import type { Money } from "@mtg/protocol";

/**
 * A price typed in euros (decision mtg-i1y.80: euros only, for now): "12",
 * "12.5", "12,50" or "€ 12.50". Blank means no price (null); anything else
 * that is not a sum with at most two decimals is undefined.
 */
export function parseEuros(text: string): Money | null | undefined {
  const plain = text.replace("€", "").trim();
  if (plain === "") return null;
  const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(plain);
  if (!match) return undefined;
  const cents = (match[2] ?? "").padEnd(2, "0");
  return { amount: Number(match[1]) * 100 + Number(cents), currency: "EUR" };
}

/** Currencies shown with their sign; others show their code. */
const SIGNS: Readonly<Record<string, string>> = { EUR: "€", USD: "$" };

/** "€12.50", "$3.00"; other currencies show their code: "GBP 3.00". */
export function formatMoney(money: Money): string {
  const units = `${Math.floor(money.amount / 100)}.${String(money.amount % 100).padStart(2, "0")}`;
  const sign = SIGNS[money.currency];
  return sign === undefined ? `${money.currency} ${units}` : `${sign}${units}`;
}
