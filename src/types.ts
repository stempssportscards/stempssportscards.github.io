export type CardStatus = "owned" | "for_sale" | "sold";

export interface Card {
  id: string;
  createdAt: string;
  updatedAt: string;
  photoId: string;
  /** Drive file for the back of the card. Omitted when there is no back photo. */
  backPhotoId?: string;
  player: string;
  year: string;
  setName: string;
  cardNumber: string;
  parallel: string;
  grade: string;
  notes: string;
  buyCents: number | null;
  askingCents: number | null;
  soldCents: number | null;
  soldDate: string | null;
  /** Asking price at the moment the card was marked sold. Omitted until then. */
  askingAtSale?: number | null;
  /** Copies of this same card. Omitted on older cards; readers treat that as 1. */
  quantity?: number;
  status: CardStatus;
  photoShared: boolean;
  /** True after the back photo was shared on a buyer link. Omitted otherwise. */
  backPhotoShared?: boolean;
  /** Saved from a bulk photo upload; details are added later. Absent on older cards. */
  draft?: boolean;
  /** Came from a bulk upload. Kept after details are added so "Needs prices" can find it. */
  bulk?: boolean;
  /** Background card read: "pending" waits in the queue, "failed" means it couldn't be read. */
  readState?: "pending" | "failed";
}

export interface CollectionFile {
  version: 1;
  cards: Card[];
}

/** Fields a buyer is allowed to see. Cost, profit, notes, and sold data are absent on purpose. */
export interface PublicCard {
  id: string;
  player: string;
  year: string;
  setName: string;
  cardNumber: string;
  parallel: string;
  grade: string;
  askingCents: number | null;
  /** Copies for sale. Omitted when it is 1. */
  quantity?: number;
  photoUrl: string;
  /** Back of the card. Omitted when the seller did not add one. */
  backPhotoUrl?: string;
}

export interface PublicCatalog {
  version: 1;
  title: "Stemp's Sports Cards";
  updatedAt: string;
  cards: PublicCard[];
}

export interface CardInput {
  id?: string;
  player: string;
  year: string;
  setName: string;
  cardNumber: string;
  parallel: string;
  grade: string;
  notes: string;
  buyCents: number | null;
  askingCents: number | null;
  soldCents: number | null;
  soldDate: string | null;
  askingAtSale?: number | null;
  quantity: number;
  status: CardStatus;
  photo: Blob | null;
  /** A new back photo. Null or omitted leaves the saved back photo alone. */
  backPhoto?: Blob | null;
  /** Delete the saved back photo. Ignored when `backPhoto` is a new picture. */
  removeBack?: boolean;
}
