import { useEffect, useRef, useState } from "react";
import { compQuery, ebaySoldUrl, point130Url } from "../lib/comps.ts";
import { mockIdentification, type Identification } from "../lib/gemini.ts";
import { fileToJpeg } from "../lib/images.ts";
import { cardProfit, cardQuantity, centsToInput, dollarsToCents, formatAskingCompare, formatProfit, quantityError } from "../lib/money.ts";
import { go } from "../lib/route.ts";
import type { Card, CardInput, CardStatus } from "../types.ts";

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function dateInput(value: string | null | undefined): string {
  const match = (value ?? "").match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? "";
}

function priceError(raw: string): string | null {
  if (!raw.trim()) return null;
  if (raw.trim().startsWith("-")) return "Prices can't be negative.";
  if (dollarsToCents(raw) == null) return "Use a number like 12.50.";
  return null;
}

export function CardForm({
  initial,
  initialPhotoUrl,
  initialBackPhotoUrl = null,
  identify,
  loadPhoto,
  loadBackPhoto,
  onSave,
  onCancel,
  onSignIn,
}: {
  initial: Card | null;
  initialPhotoUrl: string | null;
  initialBackPhotoUrl?: string | null;
  identify: (photo: Blob, back?: Blob | null) => Promise<Identification>;
  loadPhoto?: () => Promise<Blob | null>;
  loadBackPhoto?: () => Promise<Blob | null>;
  onSave: (input: CardInput) => Promise<void>;
  onCancel: () => void;
  onSignIn?: () => Promise<void>;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const backCamera = useRef<HTMLInputElement>(null);
  const backLibrary = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const saveAlertRef = useRef<HTMLDivElement>(null);
  const initialRef = useRef(initial);
  const saveLock = useRef(false);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(initialPhotoUrl);
  const [backBlob, setBackBlob] = useState<Blob | null>(null);
  const [backPreview, setBackPreview] = useState<string | null>(initialBackPhotoUrl);
  const [backRemoved, setBackRemoved] = useState(false);
  const [player, setPlayer] = useState(initial?.player ?? "");
  const [year, setYear] = useState(initial?.year ?? "");
  const [setName, setSetName] = useState(initial?.setName ?? "");
  const [cardNumber, setCardNumber] = useState(initial?.cardNumber ?? "");
  const [parallel, setParallel] = useState(initial?.parallel ?? "");
  const [grade, setGrade] = useState(initial?.grade ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [quantity, setQuantity] = useState(String(cardQuantity(initial ?? {})));
  const [buy, setBuy] = useState(centsToInput(initial?.buyCents ?? null));
  const [asking, setAsking] = useState(centsToInput(initial?.askingCents ?? null));
  const [sold, setSold] = useState(centsToInput(initial?.soldCents ?? null));
  const [askingAtSale, setAskingAtSale] = useState<number | null>(initial?.askingAtSale ?? (initial?.status === "sold" ? initial?.askingCents ?? null : null));
  const [soldDate, setSoldDate] = useState(dateInput(initial?.soldDate));
  const [status, setStatus] = useState<CardStatus>(initial?.status ?? "owned");
  const [banner, setBanner] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (preview && preview !== initialPhotoUrl) URL.revokeObjectURL(preview);
    };
  }, [preview, initialPhotoUrl]);

  useEffect(() => {
    return () => {
      if (backPreview && backPreview !== initialBackPhotoUrl) URL.revokeObjectURL(backPreview);
    };
  }, [backPreview, initialBackPhotoUrl]);

  useEffect(() => {
    if (!photoBlob && initialPhotoUrl) setPreview(initialPhotoUrl);
    // Only when the saved photo arrives; a newly picked photo wins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPhotoUrl]);

  useEffect(() => {
    if (!backBlob && !backRemoved && initialBackPhotoUrl) setBackPreview(initialBackPhotoUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBackPhotoUrl]);

  useEffect(() => {
    const previous = initialRef.current;
    initialRef.current = initial;
    if (!previous || !initial || previous.id !== initial.id) return;
    // A background read can fill this card while the price is being typed.
    // Keep anything the person already changed, and take the rest from the latest copy.
    const take = (current: string, before: string, after: string) => (current === before ? after : current);
    setPlayer((current) => take(current, previous.player, initial.player));
    setYear((current) => take(current, previous.year, initial.year));
    setSetName((current) => take(current, previous.setName, initial.setName));
    setCardNumber((current) => take(current, previous.cardNumber, initial.cardNumber));
    setParallel((current) => take(current, previous.parallel, initial.parallel));
    setGrade((current) => take(current, previous.grade, initial.grade));
    setNotes((current) => take(current, previous.notes, initial.notes));
    setQuantity((current) => take(current, String(cardQuantity(previous)), String(cardQuantity(initial))));
    setBuy((current) => take(current, centsToInput(previous.buyCents), centsToInput(initial.buyCents)));
    setAsking((current) => take(current, centsToInput(previous.askingCents), centsToInput(initial.askingCents)));
    setSold((current) => take(current, centsToInput(previous.soldCents), centsToInput(initial.soldCents)));
    setSoldDate((current) => take(current, dateInput(previous.soldDate), dateInput(initial.soldDate)));
    setStatus((current) => (current === previous.status ? initial.status : current));
  }, [initial]);

  const buyCents = dollarsToCents(buy);
  const askingCents = dollarsToCents(asking);
  const soldCents = dollarsToCents(sold);
  const buyProblem = priceError(buy);
  const askingProblem = priceError(asking);
  const soldProblem = priceError(sold);
  const quantityProblem = quantityError(quantity);
  const copies = quantityProblem ? 1 : Number(quantity);
  const profit = cardProfit({
    status,
    buyCents: buyProblem ? null : buyCents,
    askingCents: askingProblem ? null : askingCents,
    soldCents: soldProblem ? null : soldCents,
  });
  const profitText = formatProfit(profit, copies);
  const query = compQuery({ player, year, setName, cardNumber, parallel, grade });

  async function useJpeg(file: File | undefined, which: "front" | "back") {
    if (!file) return;
    setBanner(null);
    try {
      const jpeg = await fileToJpeg(file);
      const url = URL.createObjectURL(jpeg);
      if (which === "front") {
        setPhotoBlob(jpeg);
        setPreview((current) => {
          if (current && current !== initialPhotoUrl) URL.revokeObjectURL(current);
          return url;
        });
        return;
      }
      setBackBlob(jpeg);
      setBackRemoved(false);
      setBackPreview((current) => {
        if (current && current !== initialBackPhotoUrl) URL.revokeObjectURL(current);
        return url;
      });
    } catch (reason) {
      setBanner(reason instanceof Error ? reason.message : "Could not use that photo.");
    }
  }

  function clearBack() {
    setBackBlob(null);
    setBackRemoved(true);
    setBackPreview((current) => {
      if (current && current !== initialBackPhotoUrl) URL.revokeObjectURL(current);
      return null;
    });
  }

  function apply(result: Identification) {
    if (result.player) setPlayer(result.player);
    if (result.year) setYear(result.year);
    if (result.setName) setSetName(result.setName);
    if (result.cardNumber) setCardNumber(result.cardNumber);
    if (result.parallel) setParallel(result.parallel);
    if (result.grade) setGrade(result.grade);
    setBanner(
      result.source === "mock"
        ? "Sample read, because this phone has no Gemini key. Edit every field. Add a key in Settings to read the photo."
        : "Check the read, then edit anything that's off.",
    );
  }

  async function onRead() {
    setReading(true);
    setBanner(null);
    try {
      const blob = photoBlob ?? (await loadPhoto?.()) ?? null;
      if (!blob) {
        setBanner("Add a photo first.");
        return;
      }
      let back = backBlob;
      if (!back && !backRemoved && loadBackPhoto) {
        try {
          back = await loadBackPhoto();
        } catch {
          back = null;
        }
      }
      apply(await identify(blob, back));
    } catch (reason) {
      setBanner(reason instanceof Error ? reason.message : "Could not read the card.");
    } finally {
      setReading(false);
    }
  }

  function typed(id: string, fallback: string): string {
    const el = formRef.current?.querySelector(`[id="${id}"]`);
    return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : fallback;
  }

  function showSaveError(message: string) {
    setBanner(message);
    setSaveError(message);
    queueMicrotask(() => saveAlertRef.current?.scrollIntoView({ block: "center" }));
  }

  async function onSubmit() {
    if (saveLock.current) return;
    // Read the fields themselves. On a phone the keyboard can close before React's state catches the last keystroke.
    const nextPlayer = typed("player", player);
    const nextYear = typed("year", year);
    const nextSet = typed("set", setName);
    const nextNumber = typed("number", cardNumber);
    const nextParallel = typed("parallel", parallel);
    const nextGrade = typed("grade", grade);
    const nextNotes = typed("notes", notes);
    const nextQuantity = typed("quantity", quantity);
    const nextBuy = typed("buy", buy);
    const nextAsking = typed("asking", asking);
    const nextSold = typed("sold", sold);
    const nextSoldDate = typed("sold-date", soldDate);
    setPlayer(nextPlayer);
    setYear(nextYear);
    setSetName(nextSet);
    setCardNumber(nextNumber);
    setParallel(nextParallel);
    setGrade(nextGrade);
    setNotes(nextNotes);
    setQuantity(nextQuantity);
    setBuy(nextBuy);
    setAsking(nextAsking);
    setSold(nextSold);
    setSoldDate(nextSoldDate);
    const nextBuyCents = dollarsToCents(nextBuy);
    const nextAskingCents = dollarsToCents(nextAsking);
    let nextSoldCents = dollarsToCents(nextSold);
    const copiesProblem = quantityError(nextQuantity);
    const problem = copiesProblem || priceError(nextBuy) || priceError(nextAsking) || priceError(nextSold);
    if (copiesProblem) {
      showSaveError(copiesProblem);
      return;
    }
    if (problem) {
      showSaveError(problem === "Prices can't be negative." ? problem : "Fix the prices before saving. Use a number like 12.50.");
      return;
    }
    if (!photoBlob && !initial?.photoId) {
      showSaveError("Add a photo of the card.");
      return;
    }
    saveLock.current = true;
    setSaving(true);
    setBanner(null);
    setSaveError(null);
    try {
      await onSave({
        id: initial?.id,
        player: nextPlayer,
        year: nextYear,
        setName: nextSet,
        cardNumber: nextNumber,
        parallel: nextParallel,
        grade: nextGrade,
        notes: nextNotes,
        buyCents: nextBuyCents,
        askingCents: nextAskingCents,
        soldCents: status === "sold" ? nextSoldCents : null,
        soldDate: status === "sold" ? nextSoldDate || null : null,
        askingAtSale: status === "sold" ? (askingAtSale ?? nextAskingCents) : null,
        quantity: Number(nextQuantity),
        status,
        photo: photoBlob,
        backPhoto: backBlob,
        removeBack: backRemoved && !backBlob,
      });
    } catch (reason) {
      saveLock.current = false;
      setSaving(false);
      showSaveError(reason instanceof Error ? reason.message : "Could not save the card. Your edits are still on this screen.");
    }
  }

  function chooseStatus(next: CardStatus) {
    setStatus(next);
    if (next === "sold") {
      if (!soldDate) setSoldDate(today());
      setAskingAtSale((current) => current ?? dollarsToCents(asking));
      return;
    }
    setAskingAtSale(null);
  }

  const baseline = initialRef.current;
  const dirty = player !== (baseline?.player ?? "")
    || year !== (baseline?.year ?? "")
    || setName !== (baseline?.setName ?? "")
    || cardNumber !== (baseline?.cardNumber ?? "")
    || parallel !== (baseline?.parallel ?? "")
    || grade !== (baseline?.grade ?? "")
    || notes !== (baseline?.notes ?? "")
    || quantity !== String(cardQuantity(baseline ?? {}))
    || buy !== centsToInput(baseline?.buyCents ?? null)
    || asking !== centsToInput(baseline?.askingCents ?? null)
    || sold !== centsToInput(baseline?.soldCents ?? null)
    || soldDate !== dateInput(baseline?.soldDate)
    || status !== (baseline?.status ?? "owned")
    || photoBlob != null
    || backBlob != null
    || backRemoved;

  useEffect(() => {
    if (!dirty) return;
    const blockLeave = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".saveBar, button.back") == null && target.closest("nav.tabs, button.brandBtn") == null) return;
      if (target.closest(".saveBar")) return;
      event.preventDefault();
      event.stopPropagation();
      showSaveError("Tap Save card to keep this price, or Cancel to leave without saving.");
    };
    document.addEventListener("click", blockLeave, true);
    return () => document.removeEventListener("click", blockLeave, true);
  }, [dirty]);

  return (
    <form
      ref={formRef}
      className="cardForm"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit();
      }}
    >
      <div className="photoPick">
        <p className="photoLabel">Front</p>
        {preview ? <img src={preview} alt="Front of the card" /> : <div className="photoMissing">Add a photo</div>}
        <div className="row">
          <button type="button" className="secondary" onClick={() => camera.current?.click()}>Take photo</button>
          <button type="button" className="secondary" onClick={() => library.current?.click()}>Photo library</button>
        </div>
        <input ref={camera} aria-label="Take photo" type="file" accept="image/*" capture="environment" hidden onChange={(event) => void useJpeg(event.target.files?.[0], "front")} />
        <input ref={library} aria-label="Photo library" type="file" accept="image/*" hidden onChange={(event) => void useJpeg(event.target.files?.[0], "front")} />
      </div>

      <div className="photoPick backPick">
        <p className="photoLabel">Back of the card <span className="optionalTag">Optional</span></p>
        {backPreview ? <img src={backPreview} alt="Back of the card" /> : <div className="photoMissing compact">No back photo</div>}
        <p className="muted small">You can save without a back. Add one later from this screen.</p>
        <div className="row">
          <button type="button" className="secondary" onClick={() => backCamera.current?.click()}>Take back photo</button>
          <button type="button" className="secondary" onClick={() => backLibrary.current?.click()}>Back from library</button>
        </div>
        {backPreview ? (
          <button type="button" className="ghost full" onClick={clearBack}>Remove back photo</button>
        ) : null}
        <input ref={backCamera} aria-label="Take back photo" type="file" accept="image/*" capture="environment" hidden onChange={(event) => void useJpeg(event.target.files?.[0], "back")} />
        <input ref={backLibrary} aria-label="Back photo library" type="file" accept="image/*" hidden onChange={(event) => void useJpeg(event.target.files?.[0], "back")} />
      </div>

      {initial?.draft && !initial.player.trim() ? (
        <p className="muted small">
          {initial.readState === "pending"
            ? "This card is waiting its turn to be read automatically. You can wait, tap \"Read the card\" now, or type the details in."
            : initial.readState === "failed"
              ? "This one couldn't be read automatically. Try \"Read the card\" again, or type the details in. Nothing is required."
              : "Saved from your photo batch. Tap \"Read the card\" to fill in the details, or type them in. Nothing is required."}
        </p>
      ) : null}
      {initial?.bulk && !initial.draft && (initial.buyCents == null || initial.askingCents == null) ? (
        <p className="muted small">Details were read from the photo. Check them, then add what you paid and your asking price below.</p>
      ) : null}
      <button type="button" className="primary big" disabled={reading || (!photoBlob && !initial?.photoId)} onClick={() => void onRead()}>
        {reading ? "Reading the card…" : "Read the card"}
      </button>
      {banner ? (
        <div className="warn" role="alert">
          <p>{banner}</p>
          {banner.includes("Settings to keep scanning") ? (
            <button type="button" className="secondary" onClick={() => go("/settings")}>Open Settings</button>
          ) : null}
          {banner.startsWith("Gemini") || banner.includes("key was rejected") || banner.includes("free limit") ? (
            <button type="button" className="secondary" onClick={() => apply(mockIdentification())}>Fill sample details instead</button>
          ) : null}
        </div>
      ) : null}

      <label htmlFor="player">Player</label>
      <input id="player" value={player} onChange={(event) => setPlayer(event.target.value)} placeholder="Patrick Mahomes" />

      <div className="row">
        <div>
          <label htmlFor="year">Year</label>
          <input id="year" value={year} inputMode="numeric" onChange={(event) => setYear(event.target.value)} placeholder="2024" />
        </div>
        <div>
          <label htmlFor="number">Card number</label>
          <input id="number" value={cardNumber} onChange={(event) => setCardNumber(event.target.value)} placeholder="15" />
        </div>
      </div>

      <label htmlFor="set">Set / brand</label>
      <input id="set" value={setName} onChange={(event) => setSetName(event.target.value)} placeholder="Panini Prizm" />

      <label htmlFor="parallel">Parallel / variant</label>
      <input id="parallel" value={parallel} onChange={(event) => setParallel(event.target.value)} placeholder="Silver, Gold /99, Downtown" />

      <label htmlFor="grade">Grade</label>
      <input id="grade" value={grade} onChange={(event) => setGrade(event.target.value)} placeholder="PSA 10, or blank if raw" />

      <label htmlFor="quantity">Quantity</label>
      <input id="quantity" inputMode="numeric" autoComplete="off" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="1" />
      {quantityProblem ? <p className="fieldError">{quantityProblem}</p> : null}
      <p className="muted small">How many copies of this same card. Prices are for one copy.</p>

      <label htmlFor="buy">Buy price</label>
      <div className="money">
        <span>$</span>
        <input id="buy" inputMode="decimal" autoComplete="off" value={buy} onChange={(event) => setBuy(event.target.value)} placeholder="0.00" />
      </div>
      {buyProblem ? <p className="fieldError">{buyProblem}</p> : null}

      <label htmlFor="asking">Asking price</label>
      <div className="money">
        <span>$</span>
        <input id="asking" inputMode="decimal" autoComplete="off" value={asking} onChange={(event) => setAsking(event.target.value)} placeholder="0.00" />
      </div>
      {askingProblem ? <p className="fieldError">{askingProblem}</p> : null}
      <p className="muted small">This is the price buyers see while the card is for sale. Marking it sold keeps this number.</p>

      <p className="label">Status</p>
      <div className="chips" role="group" aria-label="Status">
        {(["owned", "for_sale", "sold"] as const).map((item) => (
          <button key={item} type="button" className={status === item ? "chip on" : "chip"} aria-pressed={status === item} onClick={() => chooseStatus(item)}>
            {item === "owned" ? "Owned" : item === "for_sale" ? "For sale" : "Sold"}
          </button>
        ))}
      </div>
      <p className="muted small">
        {status === "for_sale"
          ? "Buyers will see the photo, these details, and the asking price. Cost and profit stay private."
          : status === "sold"
            ? "Sold cards stay off the buyer link."
            : "Owned cards stay off the buyer link."}
      </p>

      {status === "sold" ? (
        <>
          <label htmlFor="sold">Sold price</label>
          <div className="money">
            <span>$</span>
            <input id="sold" inputMode="decimal" autoComplete="off" value={sold} onChange={(event) => setSold(event.target.value)} placeholder="0.00" />
          </div>
          {soldProblem ? <p className="fieldError">{soldProblem}</p> : null}
          {formatAskingCompare(askingAtSale ?? (askingProblem ? null : askingCents), soldProblem ? null : soldCents) ? (
            <p className="askingCompare" data-testid="asking-compare">{formatAskingCompare(askingAtSale ?? (askingProblem ? null : askingCents), soldProblem ? null : soldCents)}</p>
          ) : null}
          <p className="muted small">What it sold for. The asking price stays as it was.</p>
          <label htmlFor="sold-date">Sold date</label>
          <input id="sold-date" type="date" value={soldDate} onChange={(event) => setSoldDate(event.target.value)} />
        </>
      ) : null}

      <p className="profitLine" data-testid="profit-line">
        {profitText ?? (status === "sold" ? "Profit needs a buy price and a sold price." : "Potential profit needs a buy price and an asking price.")}
      </p>

      {query ? (
        <div className="row">
          <a className="secondary linkBtn" href={ebaySoldUrl(query)} target="_blank" rel="noreferrer">eBay sold</a>
          <a className="secondary linkBtn" href={point130Url(query)} target="_blank" rel="noreferrer">130point</a>
        </div>
      ) : null}

      <label htmlFor="notes">Notes</label>
      <textarea id="notes" value={notes} rows={3} onChange={(event) => setNotes(event.target.value)} placeholder="Show, seller, anything you don't want on the buyer link" />

      <div className="saveBar">
        {saveError ? (
          <div className="warn" role="alert" ref={saveAlertRef}>
            <p>{saveError}</p>
            {onSignIn && /sign in again/i.test(saveError) ? (
              <button type="button" className="secondary" onClick={() => void onSignIn().catch((reason) => showSaveError(reason instanceof Error ? reason.message : "Google sign-in didn't finish."))}>Sign in again</button>
            ) : null}
          </div>
        ) : null}
        <button
          className="primary big"
          type="submit"
          disabled={saving}
          onPointerDown={(event) => {
            // A phone keyboard closes on touch and the page jumps, so the click never hits Save.
            if (event.pointerType === "mouse" || event.button !== 0) return;
            event.preventDefault();
            void onSubmit();
          }}
        >
          {saving ? "Saving…" : "Save card"}
        </button>
        <button className="ghost full" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
