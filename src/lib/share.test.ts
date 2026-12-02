import { describe, expect, it } from "vitest";
import type { Card } from "../types.ts";
import { cardQuantity } from "./money.ts";
import { parseCard, readPublicCatalog, toPublicCatalog } from "./share.ts";

function card(partial: Partial<Card>): Card {
  return {
    id: partial.id ?? "1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    photoId: partial.photoId ?? "file-1",
    player: partial.player ?? "Patrick Mahomes",
    year: "2020",
    setName: "Panini Prizm",
    cardNumber: "15",
    parallel: "Silver",
    grade: "PSA 10",
    notes: partial.notes ?? "paid cash at the show, gemini-key-secret",
    buyCents: partial.buyCents ?? 1000,
    askingCents: partial.askingCents ?? 2500,
    soldCents: partial.soldCents ?? 4000,
    soldDate: "2026-05-01",
    status: partial.status ?? "for_sale",
    photoShared: true,
    ...(partial.quantity != null ? { quantity: partial.quantity } : {}),
    ...(partial.askingAtSale != null ? { askingAtSale: partial.askingAtSale } : {}),
  };
}

describe("buyer catalog", () => {
  it("publishes only for-sale cards and drops cost, profit, notes, and sold data", () => {
    const catalog = toPublicCatalog(
      [
        card({ id: "sale", status: "for_sale" }),
        card({ id: "kept", status: "owned" }),
        card({ id: "gone", status: "sold" }),
      ],
      (item) => `https://photos.example/${item.photoId}`,
      "2026-11-23T00:00:00.000Z",
    );
    const text = JSON.stringify(catalog);
    expect(catalog.cards.map((item) => item.id)).toEqual(["sale"]);
    expect(catalog.cards[0]).toEqual({
      id: "sale",
      player: "Patrick Mahomes",
      year: "2020",
      setName: "Panini Prizm",
      cardNumber: "15",
      parallel: "Silver",
      grade: "PSA 10",
      askingCents: 2500,
      photoUrl: "https://photos.example/file-1",
    });
    expect(text).not.toContain("buyCents");
    expect(text).not.toContain("soldCents");
    expect(text).not.toContain("notes");
    expect(text).not.toContain("gemini-key-secret");
    expect(text).not.toContain("profit");
    expect(text).not.toContain("1000");
    expect(text).not.toContain("4000");
    expect(text).toContain("2500");
  });

  it("strips private fields if a published file was hand-edited", () => {
    const catalog = readPublicCatalog({
      updatedAt: "2026-11-23T00:00:00.000Z",
      cards: [
        {
          id: "1",
          player: "CeeDee Lamb",
          year: "2023",
          setName: "Donruss",
          cardNumber: "88",
          parallel: "",
          grade: "",
          askingCents: 500,
          photoUrl: "https://photos.example/1",
          buyCents: 999,
          soldCents: 5000,
          notes: "secret cost note",
          profit: 4001,
          email: "seller@example.com",
        },
      ],
    });
    const text = JSON.stringify(catalog);
    expect(text).not.toContain("999");
    expect(text).not.toContain("5000");
    expect(text).not.toContain("secret");
    expect(text).not.toContain("profit");
    expect(text).not.toContain("seller@example.com");
    expect(catalog.cards[0]?.askingCents).toBe(500);
    expect(catalog.cards[0]?.quantity).toBeUndefined();
  });

  it("reads a missing quantity as one copy and publishes extras", () => {
    const old = parseCard({ id: "old", player: "Patrick Mahomes" });
    expect(old?.quantity).toBeUndefined();
    expect(cardQuantity(old!)).toBe(1);
    expect(JSON.stringify(old)).not.toContain("quantity");
    expect(parseCard({ id: "bad", quantity: 0 })?.quantity).toBeUndefined();
    const catalog = toPublicCatalog(
      [card({ id: "many", quantity: 3 }), card({ id: "one" })],
      (item) => `https://photos.example/${item.photoId}`,
    );
    expect(catalog.cards.find((item) => item.id === "many")?.quantity).toBe(3);
    expect(catalog.cards.find((item) => item.id === "one")?.quantity).toBeUndefined();
    const hidden = JSON.stringify(toPublicCatalog([card({ askingAtSale: 4000, soldCents: 3200 })], () => "https://photos.example/x"));
    expect(hidden).not.toContain("askingAtSale");
    expect(hidden).not.toContain("soldCents");
    const reread = readPublicCatalog({ cards: [{ id: "many", player: "Patrick Mahomes", askingCents: 2500, quantity: 3, buyCents: 1 }] });
    expect(reread.cards[0]?.quantity).toBe(3);
    expect(JSON.stringify(reread)).not.toContain("buyCents");
    expect(catalog.title).toBe("Stemp's Sports Cards");
  });

  it("keeps cards with no back photo unchanged and publishes a back only when one exists", () => {
    const old = parseCard({ id: "old", player: "Patrick Mahomes", photoId: "front" });
    expect(old?.backPhotoId).toBeUndefined();
    expect(JSON.stringify(old)).not.toContain("backPhoto");
    const withBack = parseCard({ id: "both", player: "Patrick Mahomes", photoId: "front", backPhotoId: "back-file", backPhotoShared: true });
    expect(withBack?.backPhotoId).toBe("back-file");
    expect(withBack?.backPhotoShared).toBe(true);
    const catalog = toPublicCatalog(
      [card({ id: "plain" }), { ...card({ id: "flip" }), backPhotoId: "back-file" }],
      (item) => `https://photos.example/${item.photoId}`,
      "2026-12-02T00:00:00.000Z",
      (item) => (item.backPhotoId ? `https://photos.example/${item.backPhotoId}` : null),
    );
    expect(catalog.cards.find((item) => item.id === "plain")?.backPhotoUrl).toBeUndefined();
    expect(catalog.cards.find((item) => item.id === "flip")?.backPhotoUrl).toBe("https://photos.example/back-file");
    const reread = readPublicCatalog({ cards: [{ id: "flip", player: "Patrick Mahomes", photoUrl: "https://photos.example/front", backPhotoUrl: "https://photos.example/back", buyCents: 5 }] });
    expect(reread.cards[0]?.backPhotoUrl).toBe("https://photos.example/back");
    expect(JSON.stringify(reread)).not.toContain("buyCents");
  });
});
