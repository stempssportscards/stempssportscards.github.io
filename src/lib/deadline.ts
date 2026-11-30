export const SAVE_TIMEOUT_MS = 15_000;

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
