import { describe, expect, it } from "vitest";
import { Client, ValidationError } from "../src/index.js";
import { mockFetch, noSleep } from "./helpers.js";

const rows = [{ date: "2025-01-01", close: 1 }, { date: "2025-01-02", close: 2 }];

function client(responses: Parameters<typeof mockFetch>[0], extra: ConstructorParameters<typeof Client>[0] = {}) {
  const m = mockFetch(responses);
  return { c: new Client({ fetch: m.fetch, sleep: noSleep, ...extra }), calls: m.calls };
}

describe("keyless endpoints", () => {
  it("ohlcv builds path and range query, returns data", async () => {
    const { c, calls } = client([{ body: { data: rows, meta: { count: 2 } } }]);
    const out = await c.ohlcv(" reliance ", "NSE", { from: "2025-01-01", to: "2025-01-31" });
    expect(out).toEqual(rows);
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/ohlcv/nse/RELIANCE?from=2025-01-01&to=2025-01-31");
    expect(calls[0]?.init.method).toBe("GET");
  });

  it("ohlcv without range sends no query string", async () => {
    const { c, calls } = client([{ body: { data: [] } }]);
    await c.ohlcv("TCS", "bse");
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/ohlcv/bse/TCS");
  });

  it("ohlcvEnvelope returns meta", async () => {
    const { c } = client([{ body: { data: rows, meta: { count: 2 } } }]);
    const env = await c.ohlcvEnvelope("TCS", "nse");
    expect(env.meta).toEqual({ count: 2 });
  });

  it("snapshot requires a valid date", async () => {
    const { c, calls } = client([{ body: { data: [] } }]);
    await c.snapshot("nse", "2025-05-28");
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/snapshot/nse?date=2025-05-28");
    await expect(c.snapshot("nse", "28-05-2025")).rejects.toBeInstanceOf(ValidationError);
  });

  it("actions uppercases the symbol", async () => {
    const { c, calls } = client([{ body: { data: [] } }]);
    await c.actions("infy");
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/actions/INFY");
  });

  it("validates exchange and symbol locally, no request sent", async () => {
    const { c, calls } = client([{ body: { data: [] } }]);
    await expect(c.ohlcv("RELIANCE", "mcx")).rejects.toThrow(/exchange must be/);
    await expect(c.ohlcv("bad symbol!", "nse")).rejects.toThrow(/symbol must match/);
    expect(calls).toHaveLength(0);
  });
});

describe("headers and options", () => {
  it("sends bearer key, user agent, and default headers", async () => {
    const { c, calls } = client([{ body: { data: [] } }], {
      apiKey: "tej_live_abc",
      userAgentSuffix: "my-app/1.0",
      defaultHeaders: { "X-My": "hi" },
    });
    await c.ohlcv("TCS", "nse");
    const h = calls[0]?.init.headers as Record<string, string>;
    expect(h["Authorization"]).toBe("Bearer tej_live_abc");
    expect(h["User-Agent"]).toMatch(/^tej-sdk-ts\/\d+\.\d+\.\d+ my-app\/1\.0$/);
    expect(h["X-My"]).toBe("hi");
    expect(h["Accept"]).toBe("application/json");
  });

  it("respects a custom base url with trailing slash", async () => {
    const { c, calls } = client([{ body: { data: [] } }], { baseUrl: "http://localhost:8080/" });
    await c.ohlcv("TCS", "nse");
    expect(calls[0]?.url).toBe("http://localhost:8080/v1/ohlcv/nse/TCS");
  });
});

describe("free key endpoints", () => {
  it("adjusted", async () => {
    const { c, calls } = client([{ body: { data: rows } }]);
    await c.adjusted("reliance", "nse", { from: "2024-10-01" });
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/adjusted/nse/RELIANCE?from=2024-10-01");
  });

  it("delivery defaults to nse", async () => {
    const { c, calls } = client([{ body: { data: [] } }]);
    await c.delivery("reliance", undefined, { from: "2026-10-01", to: "2026-10-30" });
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/delivery/nse/RELIANCE?from=2026-10-01&to=2026-10-30");
  });

  it("symbols by isin or symbol, rejects neither", async () => {
    const { c, calls } = client([{ body: { data: [] } }, { body: { data: [] } }]);
    await c.symbols("nse", { isin: " ine040a01034 " });
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/symbols/nse?isin=INE040A01034");
    await c.symbols("nse", { symbol: "hdfcbank" });
    expect(calls[1]?.url).toBe("https://api.tejhq.dev/v1/symbols/nse?symbol=HDFCBANK");
    await expect(c.symbols("nse", {})).rejects.toBeInstanceOf(ValidationError);
  });

  it("me returns the object", async () => {
    const me = { email: "a@b.c", tier: "free", usage_today: { used: 1, limit: 1000, per_minute: 300 }, keys: [] };
    const { c } = client([{ body: me }]);
    expect(await c.me()).toEqual(me);
  });
});

describe("retail endpoints", () => {
  it("metrics", async () => {
    const { c, calls } = client([{ body: { data: [] } }]);
    await c.metrics("TCS", "nse", { from: "2026-01-01", to: "2026-08-31" });
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/metrics/nse/TCS?from=2026-01-01&to=2026-08-31");
  });

  it("universe defaults and validation", async () => {
    const { c, calls } = client([{ body: { data: [] } }, { body: { data: [] } }]);
    await c.universe();
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/universe/liquid500?exchange=nse");
    await c.universe("liquid100", "bse", "2019-03-15");
    expect(calls[1]?.url).toBe("https://api.tejhq.dev/v1/universe/liquid100?exchange=bse&as_of=2019-03-15");
    // @ts-expect-error runtime guard for JS callers
    await expect(c.universe("liquid50")).rejects.toBeInstanceOf(ValidationError);
  });

  it("batch joins symbols and returns the keyed object", async () => {
    const data = { RELIANCE: rows, TCS: [] };
    const { c, calls } = client([{ body: { data } }]);
    const out = await c.batch(["reliance", "tcs"], "nse", { from: "2026-01-01" });
    expect(out).toEqual(data);
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/batch?from=2026-01-01&symbols=RELIANCE%2CTCS&exchange=nse");
  });

  it("batch limits", async () => {
    const { c } = client([{ body: { data: {} } }]);
    await expect(c.batch([])).rejects.toThrow(/must not be empty/);
    await expect(c.batch(Array.from({ length: 51 }, (_, i) => `S${i}`))).rejects.toThrow(/at most 50/);
  });

  it("resolve defaults to both exchanges and limit 5", async () => {
    const { c, calls } = client([{ body: { data: [] } }, { body: { data: [] } }]);
    await c.resolve("tata motors");
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/resolve?q=tata+motors&exchange=both&limit=5");
    await c.resolve("zomato", { exchange: "NSE", limit: 3 });
    expect(calls[1]?.url).toBe("https://api.tejhq.dev/v1/resolve?q=zomato&exchange=nse&limit=3");
    await expect(c.resolve("x")).rejects.toThrow(/2 to 80/);
    await expect(c.resolve("infy", { limit: 0 })).rejects.toThrow(/1 to 25/);
  });
});

describe("screener", () => {
  it("builds the query from options", async () => {
    const { c, calls } = client([{ body: { data: [{ symbol: "TBZ", ret_21d: 0.95 }], meta: { total: 64, date: "2026-09-07" } } }]);
    const rows = await c.screener({
      exchange: "NSE",
      universe: "liquid500",
      filters: { "ret_21d.gt": 0.05, "pct_off_52w_high.gte": -0.05, "avg_turnover_20d.gte": 5e7 },
      sort: "ret_21d",
      limit: 5,
    });
    expect(rows[0]?.symbol).toBe("TBZ");
    expect(calls[0]?.url).toBe(
      "https://api.tejhq.dev/v1/screener?exchange=nse&universe=liquid500&ret_21d.gt=0.05&pct_off_52w_high.gte=-0.05&avg_turnover_20d.gte=50000000&sort=ret_21d&limit=5",
    );
  });

  it("defaults to nse with no filters", async () => {
    const { c, calls } = client([{ body: { data: [] } }]);
    await c.screener();
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/screener?exchange=nse");
  });

  it("screenerEnvelope exposes total and date", async () => {
    const { c } = client([{ body: { data: [], meta: { total: 0, date: "2026-09-07", count: 0 } } }]);
    const env = await c.screenerEnvelope({ date: "2026-09-08", filters: { "ret_1d.gt": 5 } });
    expect(env.meta?.total).toBe(0);
    expect(env.meta?.date).toBe("2026-09-07");
  });

  it("validates locally", async () => {
    const { c, calls } = client([{ body: { data: [] } }]);
    // @ts-expect-error runtime guard for JS callers
    await expect(c.screener({ filters: { "foo.gt": 1 } })).rejects.toBeInstanceOf(ValidationError);
    // @ts-expect-error runtime guard for JS callers
    await expect(c.screener({ filters: { "ret_1d.like": 1 } })).rejects.toThrow(/gt, gte, lt, lte/);
    // @ts-expect-error runtime guard for JS callers
    await expect(c.screener({ filters: { "ret_1d.gt": "x" } })).rejects.toThrow(/finite number/);
    // @ts-expect-error runtime guard for JS callers
    await expect(c.screener({ universe: "nifty50" })).rejects.toThrow(/liquid100/);
    // @ts-expect-error runtime guard for JS callers
    await expect(c.screener({ sort: "name" })).rejects.toThrow(/sort must/);
    await expect(c.screener({ limit: 0 })).rejects.toThrow(/1 to 500/);
    await expect(c.screener({ offset: -1 })).rejects.toThrow(/offset/);
    await expect(c.screener({ date: "2026/09/08" })).rejects.toThrow(/YYYY-MM-DD/);
    const eleven = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`ret_1d.gt`, i]));
    void eleven;
    expect(calls).toHaveLength(0);
  });
});

describe("F&O", () => {
  it("foChain defaults and envelope meta", async () => {
    const meta = { symbol: "NIFTY", date: "2026-10-30", expiry: "2026-11-03", count: 1, underlying: 23053.1 };
    const { c, calls } = client([{ body: { data: [{ strike: 23000 }], meta } }, { body: { data: [], meta } }]);
    expect((await c.foChain("nifty"))[0]?.strike).toBe(23000);
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/fo/chain/NIFTY");
    const env = await c.foChainEnvelope("NIFTY", { date: "2026-10-30", expiry: "2026-11-03" });
    expect(env.meta?.underlying).toBe(23053.1);
    expect(calls[1]?.url).toBe("https://api.tejhq.dev/v1/fo/chain/NIFTY?date=2026-10-30&expiry=2026-11-03");
  });

  it("foExpiries, foFutures, foContract urls", async () => {
    const { c, calls } = client(Array.from({ length: 4 }, () => ({ body: { data: [] } })));
    await c.foExpiries("NIFTY", "2026-10-30");
    await c.foFutures("reliance", { from: "2026-01-01" });
    await c.foContract("NIFTY", "2026-11-24", { strike: 23000, optionType: "CE", from: "2026-10-01" });
    await c.foContract("NIFTY", "2026-11-24");
    expect(calls.map((x) => x.url)).toEqual([
      "https://api.tejhq.dev/v1/fo/expiries/NIFTY?date=2026-10-30",
      "https://api.tejhq.dev/v1/fo/futures/RELIANCE?from=2026-01-01",
      "https://api.tejhq.dev/v1/fo/contract/NIFTY?expiry=2026-11-24&strike=23000&option_type=CE&from=2026-10-01",
      "https://api.tejhq.dev/v1/fo/contract/NIFTY?expiry=2026-11-24",
    ]);
  });

  it("foContract validates before any request", async () => {
    const { c, calls } = client([]);
    await expect(c.foContract("NIFTY", "2026-11-24", { strike: 23000 })).rejects.toThrow(/together/);
    await expect(c.foContract("NIFTY", "2026-11-24", { strike: -1, optionType: "CE" })).rejects.toThrow(/positive/);
    await expect(
      c.foContract("NIFTY", "2026-11-24", { strike: 1, optionType: "XX" as unknown as "CE" }),
    ).rejects.toThrow(/optionType/);
    await expect(c.foContract("NIFTY", "soon")).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe("F&O stats and unusual", () => {
  it("foStats url", async () => {
    const { c, calls } = client([{ body: { data: [{ pcr_oi: 1.1 }] } }, { body: { data: [] } }]);
    expect((await c.foStats("nifty", { from: "2026-11-01", expiry: "2026-11-24" }))[0]?.pcr_oi).toBe(1.1);
    await c.foStats("NIFTY");
    expect(calls.map((x) => x.url)).toEqual([
      "https://api.tejhq.dev/v1/fo/stats/NIFTY?from=2026-11-01&expiry=2026-11-24",
      "https://api.tejhq.dev/v1/fo/stats/NIFTY",
    ]);
  });

  it("unusual day, envelope and history", async () => {
    const meta = { exchange: "nse", date: "2026-11-09", count: 1 };
    const row = { symbol: "DIVISLAB", signal: "move", z: 7.45 };
    const { c, calls } = client(Array.from({ length: 3 }, () => ({ body: { data: [row], meta } })));
    expect((await c.unusual())[0]?.symbol).toBe("DIVISLAB");
    expect((await c.unusualEnvelope({ date: "2026-11-09", signal: "fut_oi" })).meta?.date).toBe("2026-11-09");
    expect((await c.unusualHistory("divislab", { from: "2015-01-01", signal: "move" }))[0]?.z).toBe(7.45);
    expect(calls.map((x) => x.url)).toEqual([
      "https://api.tejhq.dev/v1/unusual/nse",
      "https://api.tejhq.dev/v1/unusual/nse?date=2026-11-09&signal=fut_oi",
      "https://api.tejhq.dev/v1/unusual/nse/DIVISLAB?from=2015-01-01&signal=move",
    ]);
  });

  it("unusual validates before any request", async () => {
    const { c, calls } = client([]);
    await expect(c.unusual({ signal: "momentum" as unknown as "move" })).rejects.toThrow(/signal/);
    await expect(c.unusual({ exchange: "bse" as unknown as "nse" })).rejects.toThrow(/NSE only/);
    await expect(c.unusual({ date: "today" })).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe("shareholding", () => {
  it("history and latest urls", async () => {
    const row = { symbol: "INFY", period_end: "2026-06-30", is_quarter_end: true, promoter_pct: 14.6, is_revised: false };
    const { c, calls } = client(Array.from({ length: 4 }, () => ({ body: { data: [row], meta: { count: 1 } } })));
    expect((await c.shareholding({ symbol: "infy" }))[0]?.promoter_pct).toBe(14.6);
    await c.shareholding({ isin: "ine009a01021", from: "2020-01-01", to: "2026-06-30", quarterEndOnly: true, limit: 2000, offset: 500 });
    expect((await c.shareholdingLatest({ symbol: "INFY", asOf: "2026-10-01" }))[0]?.period_end).toBe("2026-06-30");
    await c.shareholdingLatest({ quarterEndOnly: false });
    expect(calls.map((x) => x.url)).toEqual([
      "https://api.tejhq.dev/v1/shareholding?symbol=INFY",
      "https://api.tejhq.dev/v1/shareholding?isin=INE009A01021&quarter_end_only=true&limit=2000&offset=500&from=2020-01-01&to=2026-06-30",
      "https://api.tejhq.dev/v1/shareholding/latest?symbol=INFY&as_of=2026-10-01",
      "https://api.tejhq.dev/v1/shareholding/latest?quarter_end_only=false",
    ]);
  });

  it("validates before any request", async () => {
    const { c, calls } = client([]);
    await expect(c.shareholding({ symbol: "INFY", isin: "INE009A01021" })).rejects.toThrow(/not both/);
    await expect(c.shareholding({ isin: "INE0" })).rejects.toThrow(/isin/);
    await expect(c.shareholding({ limit: 2001 })).rejects.toThrow(/limit/);
    await expect(c.shareholding({ offset: 100001 })).rejects.toThrow(/offset/);
    await expect(c.shareholding({ from: "2026/01/01" })).rejects.toThrow();
    await expect(c.shareholdingLatest({ asOf: "today" })).rejects.toThrow(/asOf/);
    expect(calls).toHaveLength(0);
  });
});

describe("status", () => {
  it("returns the pipeline record", async () => {
    const body = { trading_date: "2026-12-18", stage: "derived", prices_published_at: "x", derived_published_at: null, run_url: null, generated_at: "y" };
    const { c, calls } = client([{ body }]);
    expect((await c.status()).trading_date).toBe("2026-12-18");
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/status");
  });
});

describe("disclosures", () => {
  it("deals, insider, sast, pledges urls", async () => {
    const { c, calls } = client(Array.from({ length: 7 }, () => ({ body: { data: [{ symbol: "INFY" }], meta: { count: 1, truncated: false } } })));
    expect((await c.deals({ symbol: "infy" }))[0]?.symbol).toBe("INFY");
    await c.deals({ from: "2026-11-01", to: "2026-11-30", type: "block", side: "buy", client: "  Kotak  Mahindra M.F. ", excludeProp: true, limit: 2000 });
    await c.deals({ date: "2026-12-18", excludeProp: false });
    await c.insiderTrades();
    await c.insiderTrades({ symbol: "TCS", from: "2026-01-01", category: "Promoter", side: "SELL", mode: "Market Sale", limit: 10 });
    await c.sast({ date: "2026-12-18" });
    await c.pledges({ symbol: "adaniports", from: "2020-01-01" });
    expect(calls.map((x) => x.url)).toEqual([
      "https://api.tejhq.dev/v1/deals?symbol=INFY",
      "https://api.tejhq.dev/v1/deals?from=2026-11-01&to=2026-11-30&limit=2000&type=block&side=buy&client=Kotak+Mahindra+M.F.&exclude_prop=true",
      "https://api.tejhq.dev/v1/deals?date=2026-12-18&exclude_prop=false",
      "https://api.tejhq.dev/v1/insider",
      "https://api.tejhq.dev/v1/insider?symbol=TCS&from=2026-01-01&limit=10&category=Promoter&side=sell&mode=Market+Sale",
      "https://api.tejhq.dev/v1/sast?date=2026-12-18",
      "https://api.tejhq.dev/v1/pledges?symbol=ADANIPORTS&from=2020-01-01",
    ]);
  });

  it("validates before any request", async () => {
    const { c, calls } = client([]);
    await expect(c.deals({})).rejects.toThrow(/pass symbol/);
    await expect(c.deals({ date: "2026-12-18", from: "2026-12-01" })).rejects.toThrow(/not both/);
    await expect(c.deals({ symbol: "INFY", type: "spot" as unknown as "bulk" })).rejects.toThrow(/type/);
    await expect(c.deals({ symbol: "INFY", side: "hold" as unknown as "buy" })).rejects.toThrow(/side/);
    await expect(c.deals({ symbol: "INFY", client: "a;b" })).rejects.toThrow(/client/);
    await expect(c.deals({ symbol: "INFY", client: "x".repeat(61) })).rejects.toThrow(/client/);
    await expect(c.insiderTrades({ limit: 0 })).rejects.toThrow(/limit/);
    await expect(c.insiderTrades({ mode: "" })).rejects.toThrow(/mode/);
    await expect(c.sast({ to: "2026/12/18" })).rejects.toThrow(/to/);
    await expect(c.pledges({ symbol: "bad sym" })).rejects.toThrow(/symbol/);
    expect(calls).toHaveLength(0);
  });
});

describe("index membership", () => {
  it("indices, members, changes, membership urls", async () => {
    const { c, calls } = client(Array.from({ length: 6 }, () => ({ body: { data: [{ index: "NIFTY 50", symbol: "INFY" }], meta: { count: 1 } } })));
    expect((await c.indices())[0]?.index).toBe("NIFTY 50");
    await c.indexMembers("NIFTY 50");
    await c.indexMembers("nifty_next_50", { date: "2020-03-31" });
    await c.indexChanges("BankNifty", { from: "2024-01-01", to: "2024-12-31", limit: 50 });
    await c.indexMembership({ symbol: "zomato" });
    await c.indexMembership({ isin: "ine002a01018", limit: 100 });
    expect(calls.map((x) => x.url)).toEqual([
      "https://api.tejhq.dev/v1/index",
      "https://api.tejhq.dev/v1/index/nifty-50",
      "https://api.tejhq.dev/v1/index/nifty-next-50?date=2020-03-31",
      "https://api.tejhq.dev/v1/index/banknifty/changes?from=2024-01-01&to=2024-12-31&limit=50",
      "https://api.tejhq.dev/v1/index/membership?symbol=ZOMATO",
      "https://api.tejhq.dev/v1/index/membership?isin=INE002A01018&limit=100",
    ]);
  });

  it("validates before any request", async () => {
    const { c, calls } = client([]);
    await expect(c.indexMembers("")).rejects.toThrow(/index name/);
    await expect(c.indexMembers("nifty/50")).rejects.toThrow(/index name/);
    await expect(c.indexMembers("nifty-50", { date: "today" })).rejects.toThrow(/date/);
    await expect(c.indexChanges("nifty-50", { limit: 2001 })).rejects.toThrow(/limit/);
    await expect(c.indexMembership({})).rejects.toThrow(/symbol/);
    await expect(c.indexMembership({ symbol: "INFY", isin: "INE009A01021" })).rejects.toThrow(/not both/);
    await expect(c.indexMembership({ isin: "INE0" })).rejects.toThrow(/isin/);
    expect(calls).toHaveLength(0);
  });
});
