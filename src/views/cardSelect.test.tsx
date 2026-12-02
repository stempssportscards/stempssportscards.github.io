import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeleteSelectedDialog, SelectTick, SelectToolbar, useCardSelection } from "./cardSelect.tsx";

function Harness({ ids }: { ids: string[] }) {
  const selection = useCardSelection(ids);
  return (
    <div>
      <SelectToolbar
        selecting={selection.selecting}
        selectedCount={selection.selected.size}
        allSelected={selection.allSelected}
        visibleCount={ids.length}
        busy={false}
        onEnter={selection.enter}
        onCancel={selection.cancel}
        onSelectAll={selection.selectAll}
        onClear={selection.clear}
        onDelete={() => undefined}
      />
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={selection.selected.has(id)}
          aria-label={`${selection.selected.has(id) ? "Deselect" : "Select"} ${id}`}
          onClick={() => selection.toggle(id)}
        >
          <SelectTick on={selection.selected.has(id)} />
          {id}
        </button>
      ))}
    </div>
  );
}

describe("card select", () => {
  afterEach(() => {
    cleanup();
  });

  it("lets a user select several cards, select all, and clear", () => {
    render(<Harness ids={["a", "b", "c"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(screen.getByText("0 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Select a" }));
    fireEvent.click(screen.getByRole("button", { name: "Select b" }));
    expect(screen.getByText("2 selected")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete selected (2)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByText("3 selected")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clear" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("0 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Select" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete selected (0)" })).toBeNull();
  });

  it("asks for confirmation with the count and cannot-be-undone wording", () => {
    const confirm = vi.fn();
    const cancel = vi.fn();
    render(<DeleteSelectedDialog count={3} busy={false} onConfirm={confirm} onCancel={cancel} />);
    expect(screen.getByRole("heading", { name: "Delete 3 cards? This can't be undone." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(confirm).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalledOnce();
  });
});
