import { afterEach, describe, expect, it, vi } from "vitest";
import { Client, type ClientOptions } from "../src/index.js";
import { mockFetch } from "./helpers.js";

type Call = (c: Client) => Promise<unknown>;
type EnvCall = (c: Client) => Promise<{ meta?: { truncated?: boolean } }>;

const cases: [string, Call, EnvCall][] = [
  ["shareholding", (c) => c.shareholding(), (c) => c.shareholdingEnvelope()],
  ["shareholdingLatest", (c) => c.shareholdingLatest(), (c) => c.shareholdingLatestEnvelope()],
  ["results", (c) => c.results({ symbol: "INFY" }), (c) => c.resultsEnvelope({ symbol: "INFY" })],
  ["resultsLatest", (c) => c.resultsLatest(), (c) => c.resultsLatestEnvelope()],
  ["deals", (c) => c.deals({ symbol: "INFY" }), (c) => c.dealsEnvelope({ symbol: "INFY" })],
  ["insiderTrades", (c) => c.insiderTrades(), (c) => c.insiderTradesEnvelope()],
  ["sast", (c) => c.sast(), (c) => c.sastEnvelope()],
  ["pledges", (c) => c.pledges(), (c) => c.pledgesEnvelope()],
  ["indexChanges", (c) => c.indexChanges("nifty-50"), (c) => c.indexChangesEnvelope("nifty-50")],
  ["indexMembership", (c) => c.indexMembership({ symbol: "INFY" }), (c) => c.indexMembershipEnvelope({ symbol: "INFY" })],
];

const data = [{ symbol: "A" }, { symbol: "B" }];

function client(meta: Record<string, unknown>, opts: ClientOptions = {}) {
  const m = mockFetch([{ body: { data, meta } }]);
  const warnings: string[] = [];
  return { c: new Client({ fetch: m.fetch, onWarning: (w) => warnings.push(w), ...opts }), calls: m.calls, warnings };
}

afterEach(() => vi.restoreAllMocks());

describe("truncated lists", () => {
  for (const [name, list, envelope] of cases) {
    it(`${name} warns and its envelope has the flag`, async () => {
      const { c, calls, warnings } = client({ truncated: true });
      expect(await list(c)).toEqual(data);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain(`${name}() returned 2 rows but more match`);
      expect(warnings[0]).toContain("limit");
      expect(calls).toHaveLength(1);
      expect((await envelope(c)).meta?.truncated).toBe(true);
      expect(warnings).toHaveLength(1);
      expect(calls[1]?.url).toBe(calls[0]?.url);
    });
  }

  it("is quiet when complete, paging or given a smaller limit", async () => {
    const full = client({ truncated: false });
    await full.c.deals({ symbol: "INFY" });
    expect(full.warnings).toEqual([]);
    const { c, warnings } = client({ truncated: true });
    await c.deals({ symbol: "INFY", limit: 2 });
    await c.shareholding({ limit: 2000, offset: 0 });
    expect(warnings).toEqual([]);
    await c.deals({ symbol: "INFY", limit: 2000 });
    expect(warnings).toHaveLength(1);
  });

  it("screener compares with meta.total", async () => {
    const { c, warnings } = client({ total: 912 });
    await c.screener({ limit: 2 });
    await c.screener({ offset: 50 });
    expect(warnings).toEqual([]);
    await c.screener();
    expect(warnings[0]).toContain("912 match");
  });

  it("uses console.warn by default, once per message", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const m = mockFetch([{ body: { data, meta: { truncated: true } } }]);
    const c = new Client({ fetch: m.fetch });
    await c.sast();
    await c.sast();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
