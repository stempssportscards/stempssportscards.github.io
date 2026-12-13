import { afterEach, describe, expect, it, vi } from "vitest";
import { bestEffort, CLEANUP_TIMEOUT_MS, SAVE_TIMEOUT_MS, withAbortDeadline, withDeadline } from "./deadline.ts";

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

describe("bestEffort", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("gives up on cleanup that never settles, aborts it, and does not throw", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let signal: AbortSignal | undefined;
    const pending = bestEffort("Deleting the card photo", (next) => {
      signal = next;
      return new Promise(() => undefined);
    });
    const settled = vi.fn();
    pending.then(settled);
    await vi.advanceTimersByTimeAsync(CLEANUP_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toBe(false);
    expect(signal?.aborted).toBe(true);
    expect(warn).toHaveBeenCalledWith("Deleting the card photo skipped:", "Deleting the card photo took too long");
  });

  it("logs and ignores a cleanup failure", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(bestEffort("Unsharing", () => Promise.reject(new Error("403")))).resolves.toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  it("reports success when the cleanup finishes", async () => {
    await expect(bestEffort("Deleting", () => Promise.resolve("ok"))).resolves.toBe(true);
  });
});
