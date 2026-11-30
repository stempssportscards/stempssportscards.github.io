import { describe, expect, it } from "vitest";
import type { Card } from "../types.ts";
import { askingGap, averageSoldVsAsking, cardProfit, cardQuantity, centsToInput, dollarsToCents, formatAskingCompare, formatCents, formatProfit, formatShelfSale, formatSoldVersusAsking, quantityError, summarize } from "./money.ts";

function card(partial: Partial<Card>): Card {
  return {
    id: "1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    photoId: "p",
    player: "A",
    year: "2024",
    setName: "Prizm",
    cardNumber: "1",
    parallel: "",
    grade: "",
    notes: "",
    buyCents: null,
    askingCents: null,
    soldCents: null,
    soldDate: null,
    status: "owned",
    photoShared: false,
    ...partial,
  };
}

describe("dollarsToCents", () => {
  it("parses plain, decimal, and dollar amounts", () => {
    expect(dollarsToCents("")).toBeNull();
    expect(dollarsToCents("0")).toBe(0);
    expect(dollarsToCents("10")).toBe(1000);
    expect(dollarsToCents("10.5")).toBe(1050);
    expect(dollarsToCents("10.")).toBe(1000);
    expect(dollarsToCents("$1,250.25")).toBe(125025);
    expect(dollarsToCents("$25")).toBe(2500);
    expect(dollarsToCents("25.50")).toBe(2550);
    expect(dollarsToCents("25,50")).toBe(2550);
    expect(dollarsToCents("1,250")).toBe(125000);
    expect(dollarsToCents("abc")).toBeNull();
    expect(dollarsToCents("-5")).toBeNull();
    expect(dollarsToCents("10.999")).toBeNull();
  });

  it("round-trips an input", () => {
    expect(centsToInput(1000)).toBe("10");
    expect(centsToInput(1050)).toBe("10.50");
    expect(centsToInput(null)).toBe("");
    expect(dollarsToCents(centsToInput(1050))).toBe(1050);
  });
});

describe("cardProfit", () => {
  it("uses sold minus buy once a card is sold", () => {
    const profit = cardProfit({ status: "sold", buyCents: 1000, askingCents: 1800, soldCents: 2500 });
    expect(profit).toEqual({ kind: "realized", cents: 1500 });
    expect(formatProfit(profit)).toBe("Profit $15.00");
  });

  it("shows a loss when it sold for less than it cost", () => {
    const profit = cardProfit({ status: "sold", buyCents: 1000, askingCents: null, soldCents: 500 });
    expect(formatProfit(profit)).toBe("Loss $5.00");
  });

  it("uses asking minus buy as potential while the card is still held", () => {
    const owned = cardProfit({ status: "owned", buyCents: 1000, askingCents: 1800, soldCents: null });
    const listed = cardProfit({ status: "for_sale", buyCents: 1000, askingCents: 1800, soldCents: 9999 });
    expect(owned).toEqual({ kind: "potential", cents: 800 });
    expect(listed).toEqual({ kind: "potential", cents: 800 });
    expect(formatProfit(owned)).toBe("Potential $8.00");
  });

  it("stays blank until both prices exist", () => {
    expect(cardProfit({ status: "sold", buyCents: 1000, askingCents: null, soldCents: null }).cents).toBeNull();
    expect(cardProfit({ status: "for_sale", buyCents: null, askingCents: 1800, soldCents: null }).cents).toBeNull();
    expect(formatProfit({ kind: "potential", cents: null })).toBeNull();
  });

  it("shows per-card profit and the total when there is more than one copy", () => {
    expect(formatProfit({ kind: "realized", cents: 1000 }, 3)).toBe("Profit $10.00 each, $30.00 total for 3");
    expect(formatProfit({ kind: "realized", cents: -500 }, 3)).toBe("Loss $5.00 each, $15.00 total for 3");
    expect(formatProfit({ kind: "potential", cents: 800 }, 1)).toBe("Potential $8.00");
  });

  it("formats currency", () => {
    expect(formatCents(null)).toBe("—");
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(2599)).toBe("$25.99");
  });
});

describe("summarize", () => {
  it("totals cost and asking for held cards, and realized profit for sold cards", () => {
    const summary = summarize([
      card({ id: "a", status: "owned", buyCents: 1000, askingCents: 1500 }),
      card({ id: "b", status: "for_sale", buyCents: 2000, askingCents: 2500 }),
      card({ id: "c", status: "sold", buyCents: 500, soldCents: 2000 }),
      card({ id: "d", status: "owned", buyCents: null, askingCents: null }),
    ]);
    expect(summary.count).toBe(4);
    expect(summary.ownedCount).toBe(2);
    expect(summary.forSaleCount).toBe(1);
    expect(summary.soldCount).toBe(1);
    expect(summary.costCents).toBe(3000);
    expect(summary.askingCents).toBe(4000);
    expect(summary.realizedCents).toBe(1500);
    expect(summary.missingCost).toBe(1);
    expect(summary.missingAsking).toBe(1);
  });

  it("multiplies cost, asking value, and realized profit by quantity", () => {
    const summary = summarize([
      card({ id: "copies", status: "owned", buyCents: 1000, askingCents: 2000, quantity: 3 }),
      card({ id: "sold-copies", status: "sold", buyCents: 500, soldCents: 1500, quantity: 2 }),
      card({ id: "old" }),
    ]);
    expect(cardQuantity(card({}))).toBe(1);
    expect(cardQuantity({ quantity: 0 })).toBe(1);
    expect(cardQuantity({ quantity: 1.5 })).toBe(1);
    expect(summary.costCents).toBe(3000);
    expect(summary.askingCents).toBe(6000);
    expect(summary.realizedCents).toBe(2000);
    expect(summary.count).toBe(3);
    expect(quantityError("0")).toBeTruthy();
    expect(quantityError("-2")).toBeTruthy();
    expect(quantityError("1.5")).toBeTruthy();
    expect(quantityError("abc")).toBeTruthy();
    expect(quantityError("3")).toBeNull();
  });
});

describe("sold versus asking", () => {
  it("compares under, over, equal, and a missing asking price", () => {
    expect(formatAskingCompare(4000, 3200)).toBe("Asked $40.00, sold $32.00: $8.00 under asking (20% under)");
    expect(formatAskingCompare(4000, 5000)).toBe("Asked $40.00, sold $50.00: $10.00 over asking (25% over)");
    expect(formatAskingCompare(4000, 4000)).toBe("Asked $40.00, sold $40.00: right at asking");
    expect(formatAskingCompare(null, 3200)).toBe("No asking price recorded");
    expect(formatAskingCompare(4000, null)).toBeNull();
    expect(askingGap(0, 100)).toBeNull();
    expect(formatShelfSale(4000, 3200)).toBe("Asked $40.00 · Sold $32.00 (-20%)");
    expect(formatShelfSale(4000, 4800)).toBe("Asked $40.00 · Sold $48.00 (+20%)");
  });

  it("averages sold cards against asking, weighted by quantity", () => {
    const percent = averageSoldVsAsking([
      card({ id: "under", status: "sold", askingCents: 4000, soldCents: 3200, quantity: 1 }),
      card({ id: "even", status: "sold", askingCents: 1000, soldCents: 1000, quantity: 1 }),
      card({ id: "held", status: "for_sale", askingCents: 100, soldCents: 1, quantity: 9 }),
    ]);
    expect(percent).toBe(-10);
    expect(formatSoldVersusAsking(percent)).toBe("Sold cards averaged 10% under asking");
    expect(formatSoldVersusAsking(averageSoldVsAsking([
      card({ id: "copies", status: "sold", askingAtSale: 4000, askingCents: 100, soldCents: 3200, quantity: 3 }),
    ]))).toBe("Sold cards averaged 20% under asking");
    expect(formatSoldVersusAsking(averageSoldVsAsking([
      card({ id: "none", status: "sold", askingCents: null, soldCents: 500 }),
    ]))).toBeNull();
  });
});
