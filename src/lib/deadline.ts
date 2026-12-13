export const SAVE_TIMEOUT_MS = 15_000;
/** A new photo can be large. Metadata edits stay on the short timer. */
export const PHOTO_SAVE_TIMEOUT_MS = 120_000;

/** Removing a card photo from Drive is cleanup. It gets the same short limit as a save, never longer. */
export const CLEANUP_TIMEOUT_MS = SAVE_TIMEOUT_MS;

export const SAVE_TOO_LONG = "Saving took too long. Check your connection and tap Save card again. Your edits are still on this screen.";

/** Rejects when `promise` does not settle in time, even if that promise never resolves. */
export function withDeadline<T>(promise: Promise<T>, ms = SAVE_TIMEOUT_MS, message = SAVE_TOO_LONG): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(message));
    }, ms);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Like {@link withDeadline}, and aborts `work`'s fetch so a retry is not stuck behind it. */
export function withAbortDeadline<T>(work: (signal: AbortSignal) => Promise<T>, ms = SAVE_TIMEOUT_MS, message = SAVE_TOO_LONG): Promise<T> {
  const controller = new AbortController();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      settle();
    };
    const timer = setTimeout(() => {
      controller.abort();
      finish(() => reject(new Error(message)));
    }, ms);
    work(controller.signal).then(
      (value) => finish(() => resolve(value)),
      (error: unknown) => finish(() => reject(controller.signal.aborted ? new Error(message) : error)),
    );
  });
}

/**
 * Runs optional cleanup that must never block the user: it is aborted when it takes longer than `ms`, and a failure or
 * timeout is logged and ignored. Resolves to true when the work finished, false when it failed or timed out.
 */
export async function bestEffort(
  label: string,
  work: (signal: AbortSignal) => Promise<unknown>,
  ms = CLEANUP_TIMEOUT_MS,
): Promise<boolean> {
  try {
    await withAbortDeadline(work, ms, `${label} took too long`);
    return true;
  } catch (reason) {
    console.warn(`${label} skipped:`, reason instanceof Error ? reason.message : reason);
    return false;
  }
}
