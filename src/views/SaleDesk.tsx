import { useState } from "react";
import { cardQuantity, formatCents } from "../lib/money.ts";
import { go } from "../lib/route.ts";
import { cardSubtitle, cardTitle } from "../lib/text.ts";
import { useLibrary } from "../state.tsx";
import { formatDeleteFailures } from "../lib/deleteCards.ts";
import { isListable, needsDetails } from "../lib/drafts.ts";
import { DeleteSelectedDialog, SelectTick, SelectToolbar, useCardSelection } from "./cardSelect.tsx";

export function SaleDesk() {
  const library = useLibrary();
  const listed = library.cards.filter(isListable);
  const waiting = library.cards.filter((card) => card.status === "for_sale" && needsDetails(card)).length;
  const [link, setLink] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectMsg, setSelectMsg] = useState<string | null>(null);
  const selection = useCardSelection(listed.map((card) => card.id));

  async function publish() {
    setBusy(true);
    setMessage(null);
    setCopied(false);
    try {
      const result = await library.publish();
      setLink(result.url);
      setWarning(result.warning);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Could not publish the buyer link.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteSelected() {
    if (selection.selected.size === 0) return;
    setDeleting(true);
    setSelectMsg(null);
    try {
      const result = await library.deleteCards([...selection.selected]);
      if (result.failed.length) setSelectMsg(formatDeleteFailures(result.failed, result.deleted.length));
      else selection.cancel();
    } catch (reason) {
      setSelectMsg(reason instanceof Error ? reason.message : "Could not delete the cards.");
    } finally {
      setDeleting(false);
      setConfirming(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
      setMessage("Press and hold the link to copy it.");
    }
  }

  return (
    <main className="page withtabs">
      <h2>Buyer link</h2>
      <p className="muted">Anyone with the link sees cards marked for sale: photo, details, and asking price. Cost, notes, and profit are not in that file.</p>
      {listed.length === 0 ? <p className="empty">No cards are marked for sale. Open a card and tap For sale.</p> : (
        <>
        <SelectToolbar
          selecting={selection.selecting}
          selectedCount={selection.selected.size}
          allSelected={selection.allSelected}
          visibleCount={listed.length}
          busy={deleting}
          onEnter={() => { setSelectMsg(null); selection.enter(); }}
          onCancel={() => { setConfirming(false); setSelectMsg(null); selection.cancel(); }}
          onSelectAll={selection.selectAll}
          onClear={selection.clear}
          onDelete={() => setConfirming(true)}
        />
        {selectMsg ? <p className="warn" role="alert">{selectMsg}</p> : null}
        <ul className="cardList">
          {listed.map((card) => (
            <li key={card.id}>
              <button
                className={`card tap cardRow${selection.selecting && selection.selected.has(card.id) ? " picked" : ""}`}
                type="button"
                aria-pressed={selection.selecting ? selection.selected.has(card.id) : undefined}
                aria-label={selection.selecting ? `${selection.selected.has(card.id) ? "Deselect" : "Select"} ${cardTitle(card.player)}` : undefined}
                onClick={() => {
                  if (selection.selecting) selection.toggle(card.id);
                  else go(`/card/${card.id}`);
                }}
              >
                {selection.selecting ? <SelectTick on={selection.selected.has(card.id)} /> : null}
                <span className="grow">
                  <strong>{cardTitle(card.player)}</strong>
                  <span className="muted small">{cardSubtitle(card)}</span>
                  {cardQuantity(card) > 1 ? <span className="pill qty">x{cardQuantity(card)}</span> : null}
                </span>
                <b>{formatCents(card.askingCents)}</b>
              </button>
            </li>
          ))}
        </ul>
        {confirming ? (
          <DeleteSelectedDialog
            count={selection.selected.size}
            busy={deleting}
            onConfirm={() => void deleteSelected()}
            onCancel={() => setConfirming(false)}
          />
        ) : null}
        </>
      )}
      {waiting ? (
        <p className="muted small">{waiting === 1 ? "1 for-sale card needs" : `${waiting} for-sale cards need`} a player name before buyers can see {waiting === 1 ? "it" : "them"}.</p>
      ) : null}
      <button className="primary big" type="button" disabled={busy} onClick={() => void publish()}>
        {busy ? "Publishing…" : library.shareFileId ? "Update buyer link" : "Publish buyer link"}
      </button>
      {message ? <p className="warn" role="alert">{message}</p> : null}
      {warning ? <p className="warn">{warning}</p> : null}
      {link ? (
        <div className="linkBox">
          <label htmlFor="buyer-link">Buyer link</label>
          <input id="buyer-link" readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
          <div className="row">
            <button className="secondary" type="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button>
            <a className="secondary linkBtn" href={link}>Open buyer view</a>
          </div>
        </div>
      ) : null}
    </main>
  );
}
