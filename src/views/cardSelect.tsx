import { useState } from "react";

export function useCardSelection(visibleIds: string[]) {
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const visible = new Set(visibleIds);
  const selected = new Set<string>();
  for (const id of picked) if (visible.has(id)) selected.add(id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));

  function enter() {
    setSelecting(true);
  }

  function cancel() {
    setSelecting(false);
    setPicked(new Set());
  }

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll() {
    setPicked(new Set(visibleIds));
  }

  function clear() {
    setPicked(new Set());
  }

  return { selecting, selected, allSelected, enter, cancel, toggle, selectAll, clear };
}

export function SelectTick({ on }: { on: boolean }) {
  return <span className={on ? "tick on" : "tick"} aria-hidden="true" />;
}

export function SelectToolbar({
  selecting,
  selectedCount,
  allSelected,
  visibleCount,
  busy,
  onEnter,
  onCancel,
  onSelectAll,
  onClear,
  onDelete,
}: {
  selecting: boolean;
  selectedCount: number;
  allSelected: boolean;
  visibleCount: number;
  busy: boolean;
  onEnter: () => void;
  onCancel: () => void;
  onSelectAll: () => void;
  onClear: () => void;
  onDelete: () => void;
}) {
  if (visibleCount === 0 && !selecting) return null;
  if (!selecting) {
    return (
      <div className="selectBar">
        <button type="button" className="ghost slim" onClick={onEnter}>Select</button>
      </div>
    );
  }
  return (
    <div className="selectBar" role="toolbar" aria-label="Select cards">
      <button type="button" className="ghost slim" onClick={allSelected ? onClear : onSelectAll}>
        {allSelected ? "Clear" : "Select all"}
      </button>
      <span className="muted small">{selectedCount} selected</span>
      <div className="selectActions">
        <button type="button" className="dangerFill" disabled={selectedCount === 0 || busy} onClick={onDelete}>
          {busy ? "Deleting…" : `Delete selected (${selectedCount})`}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export function DeleteSelectedDialog({
  count,
  busy,
  onConfirm,
  onCancel,
}: {
  count: number;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const title = count === 1 ? "Delete 1 card? This can't be undone." : `Delete ${count} cards? This can't be undone.`;
  return (
    <div className="sheetBg" role="presentation" onClick={() => { if (!busy) onCancel(); }}>
      <div className="sheet" role="alertdialog" aria-labelledby="bulk-delete-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="bulk-delete-title">{title}</h2>
        <p>Photos are deleted too.</p>
        <button className="dangerFill big" type="button" disabled={busy} onClick={onConfirm}>
          {busy ? "Deleting…" : "Delete"}
        </button>
        <button className="secondary big" type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
