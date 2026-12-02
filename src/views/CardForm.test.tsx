import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockIdentification } from "../lib/gemini.ts";
import type { Card, CardInput } from "../types.ts";
import { CardForm } from "./CardForm.tsx";

function card(partial: Partial<Card> = {}): Card {
  return {
    id: "card-1",
    createdAt: "2026-11-24T00:00:00.000Z",
    updatedAt: "2026-11-24T00:00:00.000Z",
    photoId: "photo-1",
    player: "Sample Player",
    year: "2024",
    setName: "Panini Prizm",
    cardNumber: "15",
    parallel: "",
    grade: "",
    notes: "",
    buyCents: 1000,
    askingCents: null,
    soldCents: null,
    soldDate: null,
    status: "for_sale",
    photoShared: false,
    ...partial,
  };
}

describe("CardForm", () => {
  beforeEach(() => {
    vi.stubGlobal("createImageBitmap", undefined);
  });
  afterEach(() => {
    cleanup();
  });

  it("reads a sample card, edits it, and shows potential profit", async () => {
    const save = vi.fn<(input: CardInput) => Promise<void>>(async () => undefined);
    render(
      <CardForm
        initial={null}
        initialPhotoUrl={null}
        identify={async () => mockIdentification()}
        onSave={save}
        onCancel={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText("Buy price"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Asking price"), { target: { value: "25" } });
    expect(screen.getByTestId("profit-line").textContent).toBe("Potential $15.00");

    const file = new File(["photo"], "card.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Photo library"), { target: { files: [file] } });
    await waitFor(() => {
      const button = screen.getByRole("button", { name: "Read the card" }) as HTMLButtonElement;
      if (button.disabled) throw new Error("photo not ready");
    });
    fireEvent.click(screen.getByRole("button", { name: "Read the card" }));
    expect(await screen.findByDisplayValue("Sample Player")).toBeTruthy();
    expect(screen.getByText(/Sample read/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Player"), { target: { value: "Patrick Mahomes" } });
    fireEvent.click(screen.getByRole("button", { name: "For sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));

    expect(await screen.findByRole("button", { name: "Saving…" })).toBeTruthy();
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    const saved = save.mock.calls[0]?.[0];
    expect(saved?.player).toBe("Patrick Mahomes");
    expect(saved?.year).toBe("2024");
    expect(saved?.setName).toBe("Panini Prizm");
    expect(saved?.buyCents).toBe(1000);
    expect(saved?.askingCents).toBe(2500);
    expect(saved?.status).toBe("for_sale");
    expect(saved?.photo).toBeInstanceOf(Blob);
    expect(saved?.backPhoto).toBeNull();
    expect(saved?.removeBack).toBe(false);
  });

  it("shows realized profit from sold price minus buy price", () => {
    render(
      <CardForm
        initial={null}
        initialPhotoUrl={null}
        identify={async () => mockIdentification()}
        onSave={async () => undefined}
        onCancel={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sold" }));
    fireEvent.change(screen.getByLabelText("Buy price"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Sold price"), { target: { value: "40" } });
    expect(screen.getByTestId("profit-line").textContent).toBe("Profit $30.00");

    fireEvent.change(screen.getByLabelText("Sold price"), { target: { value: "4" } });
    expect(screen.getByTestId("profit-line").textContent).toBe("Loss $6.00");
  });

  it("points the user to Settings when the shared scanner is out of quota", async () => {
    const { RELAY_QUOTA_MESSAGE } = await import("../lib/gemini.ts");
    render(
      <CardForm
        initial={null}
        initialPhotoUrl={null}
        identify={async () => {
          throw new Error(RELAY_QUOTA_MESSAGE);
        }}
        loadPhoto={async () => new Blob(["photo"], { type: "image/jpeg" })}
        onSave={async () => undefined}
        onCancel={() => undefined}
      />,
    );
    // Existing card photo path: initial photo id is missing, so give a library photo.
    const file = new File(["photo"], "card.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Photo library"), { target: { files: [file] } });
    await waitFor(() => {
      const button = screen.getByRole("button", { name: "Read the card" }) as HTMLButtonElement;
      if (button.disabled) throw new Error("photo not ready");
    });
    fireEvent.click(screen.getByRole("button", { name: "Read the card" }));
    expect(await screen.findByText(RELAY_QUOTA_MESSAGE)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open Settings" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Settings" }));
    expect(window.location.hash).toBe("#/settings");
  });

  it("saves an asking price typed as $25.50", async () => {
    const save = vi.fn<(input: CardInput) => Promise<void>>(async () => undefined);
    render(
      <CardForm initial={card()} initialPhotoUrl={null} identify={async () => mockIdentification()} onSave={save} onCancel={() => undefined} />,
    );
    fireEvent.change(screen.getByLabelText("Asking price"), { target: { value: "$25.50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]?.[0]?.askingCents).toBe(2550);
  });

  it("saves a touch on Save while the price field is still the one being edited", async () => {
    const save = vi.fn<(input: CardInput) => Promise<void>>(async () => undefined);
    render(
      <CardForm initial={card()} initialPhotoUrl={null} identify={async () => mockIdentification()} onSave={save} onCancel={() => undefined} />,
    );
    fireEvent.change(screen.getByLabelText("Asking price"), { target: { value: "25,50" } });
    fireEvent.pointerDown(screen.getByRole("button", { name: "Save card" }), { pointerType: "touch", button: 0 });
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]?.[0]?.askingCents).toBe(2550);
  });

  it("keeps a typed sale price when a background read fills the other fields", async () => {
    const save = vi.fn<(input: CardInput) => Promise<void>>(async () => undefined);
    const started = card({ player: "", year: "", setName: "", cardNumber: "", askingCents: null, buyCents: null, status: "owned" });
    const { rerender } = render(
      <CardForm initial={started} initialPhotoUrl={null} identify={async () => mockIdentification()} onSave={save} onCancel={() => undefined} />,
    );
    fireEvent.change(screen.getByLabelText("Asking price"), { target: { value: "40" } });
    rerender(
      <CardForm
        initial={{ ...started, player: "Patrick Mahomes", year: "2020", setName: "Prizm", cardNumber: "15" }}
        initialPhotoUrl={null}
        identify={async () => mockIdentification()}
        onSave={save}
        onCancel={() => undefined}
      />,
    );
    expect((screen.getByLabelText("Player") as HTMLInputElement).value).toBe("Patrick Mahomes");
    expect((screen.getByLabelText("Asking price") as HTMLInputElement).value).toBe("40");
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]?.[0]?.player).toBe("Patrick Mahomes");
    expect(save.mock.calls[0]?.[0]?.askingCents).toBe(4000);
  });

  it("keeps the asking price when a sold price is entered", async () => {
    const save = vi.fn<(input: CardInput) => Promise<void>>(async () => undefined);
    render(
      <CardForm initial={card({ status: "for_sale", askingCents: 4000 })} initialPhotoUrl={null} identify={async () => mockIdentification()} onSave={save} onCancel={() => undefined} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sold" }));
    fireEvent.change(screen.getByLabelText("Sold price"), { target: { value: "32" } });
    expect(screen.getByTestId("asking-compare").textContent).toBe("Asked $40.00, sold $32.00: $8.00 under asking (20% under)");
    fireEvent.change(screen.getByLabelText("Asking price"), { target: { value: "10" } });
    expect(screen.getByTestId("asking-compare").textContent).toBe("Asked $40.00, sold $32.00: $8.00 under asking (20% under)");
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]?.[0]?.status).toBe("sold");
    expect(save.mock.calls[0]?.[0]?.askingCents).toBe(1000);
    expect(save.mock.calls[0]?.[0]?.askingAtSale).toBe(4000);
    expect(save.mock.calls[0]?.[0]?.soldCents).toBe(3200);
  });

  it("keeps the edited price on screen and explains a failed save", async () => {
    const save = vi.fn<(input: CardInput) => Promise<void>>(async () => {
      throw new Error("Google signed you out. Sign in again, then tap Save card. Your edits are still on this screen.");
    });
    render(
      <CardForm initial={card()} initialPhotoUrl={null} identify={async () => mockIdentification()} onSave={save} onCancel={() => undefined} />,
    );
    fireEvent.change(screen.getByLabelText("Asking price"), { target: { value: "18.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));
    expect((await screen.findAllByText(/Sign in again, then tap Save card/)).length).toBeGreaterThan(0);
    expect(document.querySelector(".saveBar")?.textContent).toMatch(/Sign in again, then tap Save card/);
    expect((screen.getByLabelText("Asking price") as HTMLInputElement).value).toBe("18.00");
    expect(screen.getByRole("button", { name: "Save card" })).toBeTruthy();
  });

  it("defaults quantity to 1, rejects bad numbers, and saves a total for 3 copies", async () => {
    const save = vi.fn<(input: CardInput) => Promise<void>>(async () => undefined);
    render(
      <CardForm initial={card({ askingCents: 2000 })} initialPhotoUrl={null} identify={async () => mockIdentification()} onSave={save} onCancel={() => undefined} />,
    );
    const quantity = screen.getByLabelText("Quantity") as HTMLInputElement;
    expect(quantity.value).toBe("1");
    expect(screen.getByTestId("profit-line").textContent).toBe("Potential $10.00");
    for (const bad of ["0", "-2", "1.5", "abc"]) {
      fireEvent.change(quantity, { target: { value: bad } });
      expect(screen.getAllByText("Enter a whole number, 1 or more.").length).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole("button", { name: "Save card" }));
      expect(save).not.toHaveBeenCalled();
      expect(quantity.value).toBe(bad);
    }
    fireEvent.change(quantity, { target: { value: "3" } });
    expect(screen.getByTestId("profit-line").textContent).toBe("Potential $10.00 each, $30.00 total for 3");
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]?.[0]?.quantity).toBe(3);
    expect(save.mock.calls[0]?.[0]?.askingCents).toBe(2000);
  });

  it("saves with no back photo, and can attach or remove one", async () => {
    const save = vi.fn<(input: CardInput) => Promise<void>>(async () => undefined);
    const { unmount } = render(
      <CardForm initial={card()} initialPhotoUrl={null} identify={async () => mockIdentification()} onSave={save} onCancel={() => undefined} />,
    );
    expect(screen.getByText("Optional")).toBeTruthy();
    expect(screen.getByText("No back photo")).toBeTruthy();
    const backInput = screen.getByLabelText("Take back photo") as HTMLInputElement;
    expect(backInput.getAttribute("capture")).toBe("environment");
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]?.[0]?.photo).toBeNull();
    expect(save.mock.calls[0]?.[0]?.backPhoto).toBeNull();
    expect(save.mock.calls[0]?.[0]?.removeBack).toBe(false);
    unmount();

    save.mockClear();
    const attached = render(
      <CardForm initial={card()} initialPhotoUrl={null} identify={async () => mockIdentification()} onSave={save} onCancel={() => undefined} />,
    );
    const file = new File(["back"], "back.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Back photo library"), { target: { files: [file] } });
    expect(await screen.findByAltText("Back of the card")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]?.[0]?.backPhoto).toBeInstanceOf(Blob);
    expect(save.mock.calls[0]?.[0]?.photo).toBeNull();
    attached.unmount();

    save.mockClear();
    render(
      <CardForm
        initial={card({ backPhotoId: "back-1" })}
        initialPhotoUrl={null}
        initialBackPhotoUrl="back.jpg"
        identify={async () => mockIdentification()}
        onSave={save}
        onCancel={() => undefined}
      />,
    );
    expect(screen.getByAltText("Back of the card")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove back photo" }));
    expect(screen.queryByAltText("Back of the card")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save card" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]?.[0]?.backPhoto).toBeNull();
    expect(save.mock.calls[0]?.[0]?.removeBack).toBe(true);
    expect(save.mock.calls[0]?.[0]?.photo).toBeNull();
  });
});
