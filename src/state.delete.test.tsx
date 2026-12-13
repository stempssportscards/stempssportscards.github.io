import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LibraryProvider, useLibrary, type LibraryValue } from "./state.tsx";
import type { Card } from "./types.ts";

const TOKEN_KEY = "ssc.googleToken";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const cards: Card[] = [
  {
    id: "c1",
    createdAt: "2026-11-24T00:00:00.000Z",
    updatedAt: "2026-11-24T00:00:00.000Z",
    photoId: "photo-1",
    backPhotoId: "photo-1b",
    player: "Patrick Mahomes",
    year: "2020",
    setName: "Prizm",
    cardNumber: "15",
    parallel: "Silver",
    grade: "",
    notes: "",
    buyCents: 1000,
    askingCents: 1500,
    soldCents: null,
    soldDate: null,
    status: "for_sale",
    photoShared: false,
    backPhotoShared: true,
  },
  {
    id: "c2",
    createdAt: "2026-11-24T00:00:00.000Z",
    updatedAt: "2026-11-25T00:00:00.000Z",
    photoId: "photo-2",
    player: "Joe Burrow",
    year: "2020",
    setName: "Prizm",
    cardNumber: "1",
    parallel: "",
    grade: "",
    notes: "",
    buyCents: 800,
    askingCents: 1200,
    soldCents: null,
    soldDate: null,
    status: "for_sale",
    photoShared: false,
  },
  {
    id: "c3",
    createdAt: "2026-11-24T00:00:00.000Z",
    updatedAt: "2026-11-26T00:00:00.000Z",
    photoId: "photo-3",
    player: "Justin Jefferson",
    year: "2020",
    setName: "Prizm",
    cardNumber: "20",
    parallel: "",
    grade: "",
    notes: "",
    buyCents: 500,
    askingCents: 900,
    soldCents: null,
    soldDate: null,
    status: "owned",
    photoShared: false,
  },
];

function installDrive(options: { hangDeletes?: boolean } = {}) {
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
    if (url.includes("/files/col-1") && url.includes("alt=media") && method === "GET") {
      return jsonResponse({ version: 1, cards });
    }
    if (url.includes("/permissions") && method === "GET") {
      return jsonResponse({ permissions: [{ id: "anyone-1", type: "anyone" }] });
    }
    if (method === "DELETE" && options.hangDeletes) return new Promise<Response>(() => undefined);
    if (method === "DELETE") return new Response(null, { status: 204 });
    if (url.includes("uploadType=media") && method === "PATCH") return jsonResponse({ id: "col-1" });
    return jsonResponse({ error: { message: `unmocked ${method} ${url}` } }, 500);
  }));
}

let library: LibraryValue | null = null;

function Grab() {
  library = useLibrary();
  return <div data-testid="status">{library.loading ? "loading" : `${library.mode}:${library.cards.length}:${library.error ?? ""}`}</div>;
}

describe("Drive bulk delete", () => {
  afterEach(() => {
    cleanup();
    library = null;
    sessionStorage.clear();
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("removes selected cards and their Drive photos in one shelf write", async () => {
    installDrive();
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
      accessToken: "test-token",
      expiresAt: Date.now() + 60 * 60 * 1000,
      email: "jeff@example.com",
      name: "Jeff",
    }));
    render(<LibraryProvider><Grab /></LibraryProvider>);
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("drive:3:"));
    const shelf = library!;
    const result = await shelf.deleteCards(["c1", "c2"]);
    expect(result.deleted).toEqual(["c1", "c2"]);
    expect(result.failed).toEqual([]);
    await waitFor(() => expect(library?.cards.map((card) => card.id)).toEqual(["c3"]));
    const calls = vi.mocked(fetch).mock.calls;
    const deletedUrls = calls
      .filter((call) => call[1]?.method === "DELETE")
      .map((call) => String(call[0]));
    expect(deletedUrls.some((url) => url.includes("/files/photo-1") && !url.includes("permissions"))).toBe(true);
    expect(deletedUrls.some((url) => url.includes("/files/photo-1b") && !url.includes("permissions"))).toBe(true);
    expect(deletedUrls.some((url) => url.includes("/files/photo-2") && !url.includes("permissions"))).toBe(true);
    expect(deletedUrls.some((url) => url.includes("/files/photo-1b/permissions/anyone-1"))).toBe(true);
    expect(deletedUrls.some((url) => url.includes("/files/photo-3"))).toBe(false);
    const patches = calls.filter((call) => String(call[0]).includes("uploadType=media") && call[1]?.method === "PATCH");
    expect(patches).toHaveLength(1);
    const saved = JSON.parse(String(patches[0]?.[1]?.body)) as { cards: { id: string }[] };
    expect(saved.cards.map((card) => card.id)).toEqual(["c3"]);
  });

  it("removes the card even when Drive never answers the photo delete or unshare", async () => {
    installDrive({ hangDeletes: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({
      accessToken: "test-token",
      expiresAt: Date.now() + 60 * 60 * 1000,
      email: "jeff@example.com",
      name: "Jeff",
    }));
    render(<LibraryProvider><Grab /></LibraryProvider>);
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("drive:3:"));
    const shelf = library!;
    vi.useFakeTimers();
    try {
      // c1 has a front photo and a shared back photo: three Drive calls that never resolve (permission delete, two file deletes).
      const removal = shelf.deleteCard("c1");
      const settled = vi.fn();
      removal.then(settled, settled);
      await vi.advanceTimersByTimeAsync(14_999);
      expect(settled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(60_000);
      await expect(removal).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(library?.cards.map((card) => card.id)).toEqual(["c2", "c3"]));
    const calls = vi.mocked(fetch).mock.calls;
    const hung = calls.filter((call) => call[1]?.method === "DELETE");
    expect(hung.length).toBeGreaterThanOrEqual(2);
    expect(hung.every((call) => (call[1]?.signal as AbortSignal | undefined)?.aborted === true)).toBe(true);
    const patches = calls.filter((call) => String(call[0]).includes("uploadType=media") && call[1]?.method === "PATCH");
    expect(patches).toHaveLength(1);
    const saved = JSON.parse(String(patches[0]?.[1]?.body)) as { cards: { id: string }[] };
    expect(saved.cards.map((card) => card.id)).toEqual(["c2", "c3"]);
    expect(warn).toHaveBeenCalled();
  });
});
