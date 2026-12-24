import { describe, expect, it } from "vitest";
import { Client, RateLimitError } from "../src/index.js";
import { mockFetch, type MockResponse } from "./helpers.js";

const quota = {
  error: "quota_exceeded",
  message: "This free key has used its 1,000 calls for today. It resets at 05:30 IST (00:00 UTC).",
  resets_at: "2026-12-25T00:00:00Z",
};
const minute = { error: "rate_limited", message: "per-minute limit reached" };
const ok: MockResponse = { body: { data: [] } };

function client(responses: MockResponse[], maxRetries = 3) {
  const m = mockFetch(responses);
  const sleeps: number[] = [];
  const c = new Client({ fetch: m.fetch, sleep: async (ms) => void sleeps.push(ms), maxRetries });
  return { get: () => c.ohlcv("TCS", "nse"), calls: m.calls, sleeps };
}

describe("429", () => {
  it("waits for Retry-After, JSON or Cloudflare text", async () => {
    for (const r of [{ body: minute }, { text: "error code: 1015" }]) {
      const { get, sleeps } = client([{ status: 429, headers: { "retry-after": "7" }, ...r }, ok]);
      await get();
      expect(sleeps).toHaveLength(1);
      expect(sleeps[0]).toBeGreaterThanOrEqual(7000);
      expect(sleeps[0]).toBeLessThan(8000);
    }
  });

  it("throws at once when the daily quota is used up", async () => {
    for (const r of [
      { body: quota, headers: { "retry-after": "60000", "x-ratelimit-remaining-day": "0" } },
      { body: quota, headers: { "retry-after": "5" } },
      { text: "", headers: { "x-ratelimit-remaining-day": "0" } },
    ]) {
      const { get, calls, sleeps } = client([{ status: 429, ...r }]);
      const err = await get().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RateLimitError);
      if ("body" in r) {
        expect((err as RateLimitError).message).toBe(quota.message);
        expect((err as RateLimitError).errorCode).toBe("quota_exceeded");
      }
      expect(calls).toHaveLength(1);
      expect(sleeps).toEqual([]);
    }
  });

  it("bounds retries and total wait", async () => {
    const a = client([{ status: 429, body: minute, headers: { "retry-after": "25" } }], 10);
    const err = await a.get().catch((e: unknown) => e);
    expect((err as RateLimitError).retryAfter).toBe(25);
    expect(a.calls).toHaveLength(3);
    const b = client([{ status: 429, body: minute, headers: { "retry-after": "1" } }], 3);
    await expect(b.get()).rejects.toBeInstanceOf(RateLimitError);
    expect(b.calls).toHaveLength(4);
    const c = client([{ status: 429, text: "error code: 1015", headers: { "retry-after": "3600" } }]);
    await expect(c.get()).rejects.toThrow(/retry after 3600 seconds/);
    expect(c.sleeps).toEqual([]);
  });

  it("backs off without a usable header", async () => {
    for (const headers of [{}, { "retry-after": "soon" }]) {
      const { get, sleeps } = client([{ status: 429, body: minute, headers }, ok]);
      await get();
      expect(sleeps[0]).toBeLessThan(1000);
    }
  });
});
