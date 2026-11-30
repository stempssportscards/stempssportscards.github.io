import type { Card, CardStatus } from "../types.ts";
import { needsDetails, needsPrices } from "./drafts.ts";

export function dollarsToCents(raw: string): number | null {
  let trimmed = raw.trim().replace(/[$\s]/g, "");
  if (!trimmed) return null;
  if (trimmed.includes(",")) {
    if (trimmed.includes(".")) trimmed = trimmed.replace(/,/g, "");
    else if (/^\d{1,3}(,\d{3})+$/.test(trimmed)) trimmed = trimmed.replace(/,/g, "");
    else if (/^\d+,\d{1,2}$/.test(trimmed)) trimmed = trimmed.replace(",", ".");
    else return null;
  }
  if (!/^\d+(\.\d{0,2})?$/.test(trimmed)) return null;
  const [dollars, fraction = ""] = trimmed.split(".");
  const cents = Number(dollars) * 100 + Number((fraction + "00").slice(0, 2));
  if (!Number.isFinite(cents) || cents > 1_000_000_000) return null;
  return cents;
}

export function centsToInput(cents: number | null): string {
  if (cents == null) return "";
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rest = abs % 100;
  const body = rest === 0 ? String(dollars) : `${dollars}.${String(rest).padStart(2, "0")}`;
  return cents < 0 ? `-${body}` : body;
}

export function formatCents(cents: number | null): string {
  if (cents == null || !Number.isFinite(cents)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export interface Profit {
  kind: "realized" | "potential";
  cents: number | null;
}

export function cardProfit(card: {
  status: CardStatus;
  buyCents: number | null;
  askingCents: number | null;
  soldCents: number | null;
}): Profit {
  const buy = safe(card.buyCents);
  if (card.status === "sold") {
    const sold = safe(card.soldCents);
    if (sold == null || buy == null) return { kind: "realized", cents: null };
    return { kind: "realized", cents: sold - buy };
  }
  const asking = safe(card.askingCents);
  if (asking == null || buy == null) return { kind: "potential", cents: null };
  return { kind: "potential", cents: asking - buy };
}

export function formatProfit(profit: Profit, quantity = 1): string | null {
  if (profit.cents == null) return null;
  const copies = readQuantity(quantity) ?? 1;
  const each = profit.kind === "realized" && profit.cents < 0
    ? `Loss ${formatCents(Math.abs(profit.cents))}`
    : profit.kind === "realized"
      ? `Profit ${formatCents(profit.cents)}`
      : `Potential ${formatCents(profit.cents)}`;
  if (copies === 1) return each;
  const total = profit.cents * copies;
  const totalText = profit.kind === "realized" && profit.cents < 0 ? formatCents(Math.abs(total)) : formatCents(total);
  return `${each} each, ${totalText} total for ${copies}`;
}

export interface ShelfSummary {
  count: number;
  ownedCount: number;
  forSaleCount: number;
  soldCount: number;
  costCents: number;
  askingCents: number;
  realizedCents: number;
  missingCost: number;
  missingAsking: number;
  needsDetailsCount: number;
  needsPricesCount: number;
}

function safe(cents: number | null | undefined): number | null {
  return typeof cents === "number" && Number.isFinite(cents) ? cents : null;
}

/** A stored quantity is kept only when it is a whole number of at least 1. */
export function readQuantity(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 9999) return undefined;
  return value;
}

/** Older cards have no quantity field. They are one copy. */
export function cardQuantity(card: { quantity?: number | null }): number {
  return readQuantity(card.quantity) ?? 1;
}

export function quantityError(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed) || Number(trimmed) > 9999) return "Enter a whole number, 1 or more.";
  return null;
}

export function summarize(cards: Card[]): ShelfSummary {
  let ownedCount = 0;
  let forSaleCount = 0;
  let soldCount = 0;
  let costCents = 0;
  let askingCents = 0;
  let realizedCents = 0;
  let missingCost = 0;
  let missingAsking = 0;
  let needsDetailsCount = 0;
  let needsPricesCount = 0;

  for (const card of cards) {
    if (needsDetails(card)) needsDetailsCount += 1;
    if (needsPrices(card)) needsPricesCount += 1;
    const copies = cardQuantity(card);
    if (card.status === "sold") {
      soldCount += 1;
      const profit = cardProfit(card);
      if (profit.cents != null) realizedCents += profit.cents * copies;
      continue;
    }
    if (card.status === "for_sale") forSaleCount += 1;
    else ownedCount += 1;
    const buy = safe(card.buyCents);
    const asking = safe(card.askingCents);
    if (buy == null) missingCost += 1;
    else costCents += buy * copies;
    if (asking == null) missingAsking += 1;
    else askingCents += asking * copies;
  }

  return {
    count: cards.length,
    ownedCount,
    forSaleCount,
    soldCount,
    costCents,
    askingCents,
    realizedCents,
    missingCost,
    missingAsking,
    needsDetailsCount,
    needsPricesCount,
  };
}
