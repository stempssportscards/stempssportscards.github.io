import { afterEach, describe, expect, it, vi } from "vitest";
import { SAVE_TIMEOUT_MS, withAbortDeadline, withDeadline } from "./deadline.ts";

describe("withDeadline", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the value when the work finishes", async () => {
    await expect(withDeadline(Promise.resolve(7), 50)).resolves.toBe(7);
  });

  it("rejects a promise that never settles once the save limit passes", async () => {
    vi.useFakeTimers();
    const pending = withDeadline(new Promise(() => undefined));
    const settled = vi.fn();
    pending.then(settled, settled);
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).rejects.toThrow(/Saving took too long/);
  });

  it("aborts the fetch when the timer fires so a retry is not stuck behind it", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const pending = withAbortDeadline((next) => {
      signal = next;
      return new Promise(() => undefined);
    }, 1_000);
    const assertion = expect(pending).rejects.toThrow(/Saving took too long/);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(signal?.aborted).toBe(true);
    await assertion;
  });
});
