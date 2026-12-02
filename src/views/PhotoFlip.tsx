import { useState } from "react";

/** Front photo, with a Front/Back switch only when a back photo exists. */
export function PhotoFlip({ front, back, alt }: { front: string | null; back: string | null; alt: string }) {
  const [side, setSide] = useState<"front" | "back">("front");
  const showingBack = side === "back" && Boolean(back);
  const src = showingBack ? back : front;
  return (
    <div className="photoFlip">
      {src ? (
        <img className="heroPhoto" src={src} alt={showingBack ? `${alt}, back` : alt} />
      ) : (
        <div className="photoMissing tall">Photo unavailable</div>
      )}
      {back ? (
        <div className="chips" role="group" aria-label="Card side">
          <button type="button" className={side === "front" ? "chip on" : "chip"} aria-pressed={side === "front"} onClick={() => setSide("front")}>
            Front
          </button>
          <button type="button" className={side === "back" ? "chip on" : "chip"} aria-pressed={side === "back"} onClick={() => setSide("back")}>
            Back
          </button>
        </div>
      ) : null}
    </div>
  );
}
