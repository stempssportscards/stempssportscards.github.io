import { describe, expect, it, vi } from "vitest";
import type { Card } from "../types.ts";
import { deleteCardsFromShelf, formatDeleteFailures } from "./deleteCards.ts";

function card(partial: Partial<Card> & Pick<Card, "id">): Card {
  return {
    createdAt: "2026-11-24T00:00:00.000Z",
    updatedAt: "2026-11-24T00:00:00.000Z",
    photoId: `photo-${partial.id}`,
    player: "Player",
    year: "2020",
    setName: "Prizm",
    cardNumber: "1",
    parallel: "",
    grade: "",
    notes: "",
    buyCents: 1000,
    askingCents: 1500,
    soldCents: null,
    soldDate: null,
    status: "for_sale",
    photoShared: false,
    ...partial,
  };
}

const alpha = card({ id: "a", player: "Patrick Mahomes", photoId: "front-a", backPhotoId: "back-a", backPhotoShared: true });
const beta = card({ id: "b", player: "Joe Burrow", photoId: "front-b", photoShared: true });
const gamma = card({ id: "c", player: "Justin Jefferson", photoId: "front-c" });

describe("deleteCardsFromShelf", () => {
  it("drops front and back photos, then writes the shelf once", async () => {
    const dropPhoto = vi.fn(async () => undefined);
    const persist = vi.fn(async (update: (list: Card[]) => Card[]) => update([alpha, beta, gamma]));
    const result = await deleteCardsFromShelf(["b", "a", "a"], [alpha, beta, gamma], dropPhoto, persist);
    expect(result.deleted).toEqual(["b", "a"]);
    expect(result.failed).toEqual([]);
    expect(dropPhoto.mock.calls).toEqual([
      ["front-b", true],
      ["front-a", false],
      ["back-a", true],
    ]);
    expect(persist).toHaveBeenCalledOnce();
    const kept = await persist.mock.calls[0]![0]([alpha, beta, gamma]);
    expect(kept.map((item) => item.id)).toEqual(["c"]);
  });

  it("keeps a card when its photos cannot be removed and still deletes the others", async () => {
    const dropPhoto = vi.fn(async (fileId: string) => {
      if (fileId === "front-b") throw new Error("Drive is busy.");
    });
    const persist = vi.fn(async (update: (list: Card[]) => Card[]) => update([alpha, beta, gamma]));
    const result = await deleteCardsFromShelf(["a", "b"], [alpha, beta, gamma], dropPhoto, persist);
    expect(result.deleted).toEqual(["a"]);
    expect(result.failed).toEqual([{ id: "b", title: "Joe Burrow", message: "Drive is busy." }]);
    expect(dropPhoto.mock.calls).toEqual([
      ["front-a", false],
      ["back-a", true],
      ["front-b", true],
    ]);
    const kept = await persist.mock.calls[0]![0]([alpha, beta, gamma]);
    expect(kept.map((item) => item.id)).toEqual(["b", "c"]);
  });

  it("leaves every card on the list when the shelf file cannot be saved", async () => {
    const dropPhoto = vi.fn(async () => undefined);
    const persist = vi.fn(async () => {
      throw new Error("Could not write collection.json.");
    });
    const result = await deleteCardsFromShelf(["a", "b"], [alpha, beta, gamma], dropPhoto, persist);
    expect(result.deleted).toEqual([]);
    expect(result.failed).toEqual([
      { id: "a", title: "Patrick Mahomes", message: "Could not write collection.json." },
      { id: "b", title: "Joe Burrow", message: "Could not write collection.json." },
    ]);
    expect(dropPhoto).toHaveBeenCalled();
  });

  it("skips ids that are already gone", async () => {
    const dropPhoto = vi.fn(async () => undefined);
    const persist = vi.fn(async (update: (list: Card[]) => Card[]) => update([gamma]));
    const result = await deleteCardsFromShelf(["missing", "c"], [gamma], dropPhoto, persist);
    expect(result).toEqual({ deleted: ["c"], failed: [] });
    expect(dropPhoto).toHaveBeenCalledOnce();
  });
});

describe("formatDeleteFailures", () => {
  it("names the cards that could not be deleted", () => {
    expect(formatDeleteFailures([{ id: "b", title: "Joe Burrow", message: "no" }], 0)).toBe("Could not delete Joe Burrow.");
    expect(formatDeleteFailures(
      [{ id: "a", title: "Patrick Mahomes", message: "no" }, { id: "b", title: "Joe Burrow", message: "no" }],
      2,
    )).toBe("Removed 2 cards. Could not delete 2 cards: Patrick Mahomes, Joe Burrow.");
  });
});
