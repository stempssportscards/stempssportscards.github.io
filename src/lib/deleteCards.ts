import type { Card } from "../types.ts";
import { cardTitle } from "./text.ts";

export interface DeleteCardFailure {
  id: string;
  title: string;
  message: string;
}

export interface DeleteCardsResult {
  deleted: string[];
  failed: DeleteCardFailure[];
}

export function formatDeleteFailures(failed: DeleteCardFailure[], deletedCount: number): string {
  const names = failed.map((item) => item.title).join(", ");
  if (deletedCount === 0) {
    return failed.length === 1
      ? `Could not delete ${names}.`
      : `Could not delete ${failed.length} cards: ${names}.`;
  }
  const removed = deletedCount === 1 ? "Removed 1 card." : `Removed ${deletedCount} cards.`;
  const rest = failed.length === 1
    ? `Could not delete ${names}.`
    : `Could not delete ${failed.length} cards: ${names}.`;
  return `${removed} ${rest}`;
}

/** Drop each card's photos, then write the shelf once. Failed cards stay on the list. */
export async function deleteCardsFromShelf(
  ids: string[],
  cards: Card[],
  dropPhoto: (fileId: string, wasShared: boolean) => Promise<void>,
  persist: (update: (list: Card[]) => Card[]) => Promise<unknown>,
): Promise<DeleteCardsResult> {
  const wanted = [...new Set(ids)];
  const byId = new Map(cards.map((card) => [card.id, card]));
  const deleted: string[] = [];
  const failed: DeleteCardFailure[] = [];

  for (const id of wanted) {
    const card = byId.get(id);
    if (!card) continue;
    try {
      await dropPhoto(card.photoId, card.photoShared);
      if (card.backPhotoId) await dropPhoto(card.backPhotoId, card.backPhotoShared === true);
      deleted.push(id);
    } catch (reason) {
      failed.push({
        id,
        title: cardTitle(card.player),
        message: reason instanceof Error ? reason.message : "Could not remove the card.",
      });
    }
  }

  if (deleted.length === 0) return { deleted, failed };

  const removed = new Set(deleted);
  try {
    await persist((list) => list.filter((item) => !removed.has(item.id)));
    return { deleted, failed };
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : "Could not update the shelf.";
    for (const id of deleted) {
      const card = byId.get(id);
      failed.push({
        id,
        title: card ? cardTitle(card.player) : "Untitled card",
        message,
      });
    }
    return { deleted: [], failed };
  }
}
