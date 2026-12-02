import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PhotoFlip } from "./PhotoFlip.tsx";

describe("PhotoFlip", () => {
  afterEach(() => cleanup());

  it("shows only the front when the card has no back photo", () => {
    render(<PhotoFlip front="front.jpg" back={null} alt="Patrick Mahomes" />);
    expect(screen.getByRole("img", { name: "Patrick Mahomes" }).getAttribute("src")).toBe("front.jpg");
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  });

  it("switches between the front and the back", () => {
    render(<PhotoFlip front="front.jpg" back="back.jpg" alt="Patrick Mahomes" />);
    expect(screen.getByRole("img", { name: "Patrick Mahomes" }).getAttribute("src")).toBe("front.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("img", { name: "Patrick Mahomes, back" }).getAttribute("src")).toBe("back.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Front" }));
    expect(screen.getByRole("img", { name: "Patrick Mahomes" }).getAttribute("src")).toBe("front.jpg");
  });
});
