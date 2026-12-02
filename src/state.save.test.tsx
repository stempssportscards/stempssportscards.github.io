import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cardQuantity } from "./lib/money.ts";
import { LibraryProvider, useLibrary, type LibraryValue } from "./state.tsx";
import type { Card, CardInput } from "./types.ts";

const TOKEN_KEY = "ssc.googleToken";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const baseCard = {
  id: "c1",
  createdAt: "2026-11-24T00:00:00.000Z",
  updatedAt: "2026-11-24T00:00:00.000Z",
  photoId: "photo-1",
  player: "Patrick Mahomes",
  year: "2020",
  setName: "Prizm",
  cardNumber: "15",
  parallel: "Silver",
  grade: "",
  notes: "box",
  buyCents: 1000,
  askingCents: 1500,
  soldCents: null,
  soldDate: null,
  status: "for_sale" as const,
  photoShared: false,
};

function installDrive(options: {
  upload?: (body: string, init?: RequestInit) => Response | Promise<Response>;
  photoDownload?: (init?: RequestInit) => Response | Promise<Response>;
  photoUpload?: (init?: RequestInit) => Response | Promise<Response>;
} = {}) {
  const patched: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const query = decodeURIComponent(url);
    const method = init?.method ?? "GET";
    if (url.includes("config.json")) {
      return jsonResponse({ googleClientId: "test.apps.googleusercontent.com", googleApiKey: "", geminiRelayUrl: "" });
    }
    if (query.includes("value='root'")) return jsonResponse({ files: [{ id: "folder-1" }] });
    if (query.includes("value='collection'")) return jsonResponse({ files: [{ id: "col-1" }] });
    if (query.includes("value='share'") || query.includes("value='settings'")) return jsonResponse({ files: [] });
    if (url.includes("/files/photo-1") && url.includes("alt=media")) {
      if (options.photoDownload) return options.photoDownload(init);
      return new Response(new Blob(["photo"]));
    }
    if (url.includes("/files/col-1") && url.includes("alt=media") && method === "GET") {
      return jsonResponse({ version: 1, cards: [baseCard] });
    }
    if (url.includes("uploadType=media") && method === "PATCH") {
      const body = String(init?.body ?? "");
      patched.push(body);
      if (options.upload) return options.upload(body, init);
      return jsonResponse({ id: "col-1" });
    }
    if (url.includes("uploadType=multipart") && method === "POST") {
      if (options.photoUpload) return options.photoUpload(init);
      return jsonResponse({ id: "photo-new" });
    }
    if (method === "DELETE") return new Response(null, { status: 204 });
    return jsonResponse({ error: { message: `unmocked ${method} ${url}` } }, 500);
  }));
  return patched;
}

function signIn(expiresAt: number) {
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
    accessToken: "test-token",
    expiresAt,
    email: "jeff@example.com",
    name: "Jeff",
  }));
}

let library: LibraryValue | null = null;

function Grab() {
  library = useLibrary();
  return <div data-testid="status">{library.loading ? "loading" : `${library.mode}:${library.cards.length}:${library.error ?? ""}`}</div>;
}

const priceEdit: CardInput = {
  id: "c1",
  player: "Patrick Mahomes",
  year: "2020",
  setName: "Prizm",
  cardNumber: "15",
  parallel: "Silver",
  grade: "",
  notes: "box",
  buyCents: 1000,
  askingCents: 2550,
  soldCents: null,
  soldDate: null,
  quantity: 1,
  status: "for_sale",
  photo: null,
};

describe("Drive save", () => {
  afterEach(() => {
    cleanup();
    library = null;
    sessionStorage.clear();
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function openShelf() {
    render(<LibraryProvider><Grab /></LibraryProvider>);
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("drive:1:"));
    return library!;
  }

  it("writes the edited sale price through the Drive upload", async () => {
    installDrive();
    signIn(Date.now() + 60 * 60 * 1000);
    const shelf = await openShelf();
    const id = await shelf.saveCard(priceEdit);
    expect(id).toBe("c1");
    await waitFor(() => expect(library?.cards.find((card: Card) => card.id === "c1")?.askingCents).toBe(2550));
    const fetchMock = vi.mocked(fetch);
    const upload = fetchMock.mock.calls.find((call) => String(call[0]).includes("uploadType=media"));
    expect(upload?.[1]?.method).toBe("PATCH");
    const saved = JSON.parse(String(upload?.[1]?.body)) as { cards: { askingCents: number; player: string; notes: string }[] };
    expect(saved.cards[0]?.askingCents).toBe(2550);
    expect(saved.cards[0]?.player).toBe("Patrick Mahomes");
    expect(saved.cards[0]?.notes).toBe("box");
  });

  it("round-trips a quantity above 1 through the Drive file and leaves old cards as one", async () => {
    installDrive();
    signIn(Date.now() + 60 * 60 * 1000);
    const shelf = await openShelf();
    expect(shelf.cards[0]?.quantity).toBeUndefined();
    expect(cardQuantity(shelf.cards[0]!)).toBe(1);
    await shelf.saveCard({ ...priceEdit, quantity: 3 });
    const fetchMock = vi.mocked(fetch);
    const upload = fetchMock.mock.calls.find((call) => String(call[0]).includes("uploadType=media") && call[1]?.method === "PATCH");
    const saved = JSON.parse(String(upload?.[1]?.body)) as { cards: { quantity?: number; id: string }[] };
    expect(saved.cards.find((card) => card.id === "c1")?.quantity).toBe(3);
    await waitFor(() => expect(library?.cards.find((card: Card) => card.id === "c1")?.quantity).toBe(3));
  });

  it("fails a Drive write that never returns within 15 seconds and then accepts the next save", async () => {
    installDrive();
    signIn(Date.now() + 60 * 60 * 1000);
    const shelf = await openShelf();
    let hungSignal: AbortSignal | undefined;
    let finishHang: ((value: Response) => void) | undefined;
    installDrive({
      upload: (_body, init) => {
        hungSignal = init?.signal ?? undefined;
        return new Promise((resolve) => {
          finishHang = resolve;
        });
      },
    });
    vi.useFakeTimers();
    const pending = shelf.saveCard({ ...priceEdit, askingCents: 4000 });
    const saw = vi.fn();
    pending.then(saw, saw);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(saw).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).rejects.toThrow(/Saving took too long/);
    expect(hungSignal?.aborted).toBe(true);
    finishHang?.(jsonResponse({ id: "col-1" }));
    vi.useRealTimers();
    await waitFor(() => expect(library?.cards.find((card: Card) => card.id === "c1")?.askingCents).toBe(1500));
    installDrive();
    const id = await shelf.saveCard(priceEdit);
    expect(id).toBe("c1");
    await waitFor(() => expect(library?.cards.find((card: Card) => card.id === "c1")?.askingCents).toBe(2550));
  });

  it("does not wait on a silent Google refresh that never returns when the token is expired", async () => {
    installDrive();
    signIn(Date.now() + 60 * 60 * 1000);
    const shelf = await openShelf();
    const refresh = vi.fn();
    vi.stubGlobal("google", {
      accounts: {
        oauth2: {
          initTokenClient: () => ({ requestAccessToken: refresh }),
        },
      },
    });
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 3 * 60 * 60 * 1000);
    await expect(shelf.saveCard(priceEdit)).rejects.toThrow(/Sign in again, then tap Save card/);
    expect(refresh).not.toHaveBeenCalled();
    expect(shelf.cards.find((card: Card) => card.id === "c1")?.askingCents).toBe(1500);
  }, 3_000);

  it("saves a quantity change with blank prices without re-uploading a large photo", async () => {
    installDrive();
    signIn(Date.now() + 60 * 60 * 1000);
    const shelf = await openShelf();
    const big = new Blob([new Uint8Array(256 * 1024)]);
    await shelf.saveCard({
      ...priceEdit,
      buyCents: null,
      askingCents: null,
      quantity: 2,
      photo: null,
    });
    const calls = vi.mocked(fetch).mock.calls;
    const photoPosts = calls.filter((call) => String(call[0]).includes("uploadType=multipart"));
    expect(photoPosts).toHaveLength(0);
    expect(big.size).toBeGreaterThan(100_000);
    const patch = calls.find((call) => String(call[0]).includes("uploadType=media") && call[1]?.method === "PATCH");
    const body = String(patch?.[1]?.body ?? "");
    expect(body.length).toBeLessThan(5_000);
    const saved = JSON.parse(body) as { cards: { quantity: number; buyCents: number | null; askingCents: number | null }[] };
    expect(saved.cards[0]?.quantity).toBe(2);
    expect(saved.cards[0]?.buyCents).toBeNull();
    expect(saved.cards[0]?.askingCents).toBeNull();
    await waitFor(() => expect(library?.cards.find((card: Card) => card.id === "c1")?.quantity).toBe(2));
  });

  it("aborts a huge photo download so a quantity save can finish, and gives a new photo longer than 15s", async () => {
    let downloadSignal: AbortSignal | undefined;
    installDrive({
      photoDownload: (init) => {
        downloadSignal = init?.signal ?? undefined;
        return new Promise(() => undefined);
      },
    });
    signIn(Date.now() + 60 * 60 * 1000);
    const shelf = await openShelf();
    const downloading = shelf.ensurePhoto("photo-1");
    await waitFor(() => expect(downloadSignal).toBeTruthy());
    await shelf.saveCard({ ...priceEdit, quantity: 2, photo: null });
    expect(downloadSignal?.aborted).toBe(true);
    void downloading.catch(() => undefined);

    let releasePhoto: (value: Response) => void = () => undefined;
    installDrive({
      photoUpload: () => new Promise((resolve) => {
        releasePhoto = resolve;
      }),
    });
    vi.useFakeTimers();
    const pending = shelf.saveCard({
      ...priceEdit,
      quantity: 2,
      buyCents: null,
      askingCents: null,
      photo: new Blob([new Uint8Array(256 * 1024)]),
    });
    const saw = vi.fn();
    pending.then(saw, saw);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(saw).not.toHaveBeenCalled();
    releasePhoto(jsonResponse({ id: "photo-big" }));
    await pending;
    vi.useRealTimers();
    await waitFor(() => expect(library?.cards.find((card: Card) => card.id === "c1")?.quantity).toBe(2));
    await waitFor(() => expect(library?.cards.find((card: Card) => card.id === "c1")?.photoId).toBe("photo-big"));
  });

  it("shows a signed-out failure when Drive rejects the token", async () => {
    installDrive({
      upload: () => jsonResponse({ error: { message: "Invalid Credentials" } }, 401),
    });
    signIn(Date.now() + 60 * 60 * 1000);
    const shelf = await openShelf();
    await expect(shelf.saveCard(priceEdit)).rejects.toThrow(/Google signed you out/);
    expect(shelf.cards.find((card: Card) => card.id === "c1")?.askingCents).toBe(1500);
  });

  it("stores an optional back photo in Drive and can save or remove it without touching the front", async () => {
    installDrive();
    signIn(Date.now() + 60 * 60 * 1000);
    const shelf = await openShelf();
    const back = new Blob([new Uint8Array(32 * 1024)], { type: "image/jpeg" });
    await shelf.saveCard({ ...priceEdit, photo: null, backPhoto: back });
    const calls = vi.mocked(fetch).mock.calls;
    const uploads = calls.filter((call) => String(call[0]).includes("uploadType=multipart") && call[1]?.method === "POST");
    expect(uploads).toHaveLength(1);
    const patch = calls.find((call) => String(call[0]).includes("uploadType=media") && call[1]?.method === "PATCH");
    const saved = JSON.parse(String(patch?.[1]?.body)) as { cards: { photoId: string; backPhotoId?: string; quantity?: number }[] };
    expect(saved.cards[0]?.photoId).toBe("photo-1");
    expect(saved.cards[0]?.backPhotoId).toBe("photo-new");
    expect(String(patch?.[1]?.body).length).toBeLessThan(5_000);
    await waitFor(() => expect(library?.cards.find((card: Card) => card.id === "c1")?.backPhotoId).toBe("photo-new"));

    installDrive();
    await shelf.saveCard({ ...priceEdit, photo: null, quantity: 2 });
    const later = vi.mocked(fetch).mock.calls;
    expect(later.filter((call) => String(call[0]).includes("uploadType=multipart"))).toHaveLength(0);
    const kept = JSON.parse(String(later.find((call) => call[1]?.method === "PATCH")?.[1]?.body)) as { cards: { backPhotoId?: string; quantity?: number; photoId: string }[] };
    expect(kept.cards[0]?.photoId).toBe("photo-1");
    expect(kept.cards[0]?.backPhotoId).toBe("photo-new");
    expect(kept.cards[0]?.quantity).toBe(2);

    installDrive();
    await shelf.saveCard({ ...priceEdit, photo: null, removeBack: true });
    const removed = vi.mocked(fetch).mock.calls;
    expect(removed.some((call) => call[1]?.method === "DELETE" && String(call[0]).includes("photo-new"))).toBe(true);
    const cleared = JSON.parse(String(removed.find((call) => call[1]?.method === "PATCH")?.[1]?.body)) as { cards: { backPhotoId?: string; photoId: string }[] };
    expect(cleared.cards[0]?.photoId).toBe("photo-1");
    expect(cleared.cards[0]?.backPhotoId).toBeUndefined();
    await waitFor(() => expect(library?.cards.find((card: Card) => card.id === "c1")?.backPhotoId).toBeUndefined());
  });
});
