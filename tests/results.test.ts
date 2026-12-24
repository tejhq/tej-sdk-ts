import { describe, expect, expectTypeOf, it } from "vitest";
import { Client, PlanRequiredError, ProRequiredError, type QuarterlyResult } from "../src/index.js";
import { mockFetch, noSleep } from "./helpers.js";

function client(responses: Parameters<typeof mockFetch>[0]) {
  const m = mockFetch(responses);
  return { c: new Client({ fetch: m.fetch, sleep: noSleep }), calls: m.calls };
}

const row: QuarterlyResult = {
  isin: "INE009A01021",
  isin_reported: "INE009A01021",
  symbol: "INFY",
  company: "Infosys Limited",
  nature: "consolidated",
  format: "indas",
  period_start: "2026-07-01",
  period_end: "2026-09-30",
  period_months: 3,
  is_reporting_period: true,
  audited: true,
  broadcast_at: "2026-10-15T16:05:11+05:30",
  is_revision: false,
  revenue_from_operations: null, other_income: null, total_income: null, total_expenses: null,
  finance_costs: null, depreciation: null, exceptional_items: null, profit_before_tax: null,
  tax_expense: null, profit_after_tax: null, pat_attributable_to_owners: null, basic_eps: null,
  diluted_eps: null, paid_up_equity_capital: null, face_value: null, interest_earned: null,
  interest_expended: null, operating_profit_before_provisions: null, provisions: null, impairment_on_financial_instruments: null,
  gross_npa: null, net_npa: null, gross_npa_ratio: null, net_npa_ratio: null,
  cet1_ratio: null, additional_tier1_ratio: null, return_on_assets: null,
  flags: [],
  xbrl_url: null,
};

describe("results", () => {
  it("sends params and parses rows", async () => {
    const filled = { ...row, profit_after_tax: 73640000000, basic_eps: 17.7, flags: ["eps_mismatch"] };
    const { c, calls } = client([{ body: { data: [filled], meta: { count: 1 } } }]);
    expect(await c.results({ symbol: " infy " })).toEqual([filled]);
    await c.results({
      isin: "ine009a01021", nature: "standalone", period: "all", from: "2025-01-01", to: "2026-09-30",
      asOf: "2026-10-31", revisions: true, limit: 100, offset: 200,
    });
    await c.results({ symbol: "INFY", revisions: false });
    expect(calls.map((x) => x.url)).toEqual([
      "https://api.tejhq.dev/v1/results?symbol=INFY",
      "https://api.tejhq.dev/v1/results?isin=INE009A01021&nature=standalone&as_of=2026-10-31&limit=100&offset=200&from=2025-01-01&to=2026-09-30&period=all&revisions=true",
      "https://api.tejhq.dev/v1/results?symbol=INFY",
    ]);
  });

  it("keeps nulls and types numbers as nullable", async () => {
    const { c } = client([{ body: { data: [row], meta: { count: 1 } } }]);
    expect(await c.results({ symbol: "INFY" })).toEqual([row]);
    expectTypeOf<QuarterlyResult["profit_after_tax"]>().toEqualTypeOf<number | null>();
    expectTypeOf<QuarterlyResult["gross_npa_ratio"]>().toEqualTypeOf<number | null>();
  });

  it("envelope carries plan meta", async () => {
    const meta = {
      count: 1, truncated: false, plan: "retail", history: "last_4", clipped: true,
      upgrade_url: "https://tejhq.dev/pricing?tier=quant&from=results", hint: "Full history needs Quant.",
    };
    const { c } = client([{ body: { data: [row], meta } }]);
    const env = await c.resultsEnvelope({ symbol: "INFY" });
    expect(env.meta).toEqual(meta);
    expect(env.meta?.clipped).toBe(true);
    expect(env.meta?.history).toBe("last_4");
    expect(env.data[0]?.symbol).toBe("INFY");
  });

  it("latest with and without a company", async () => {
    const { c, calls } = client([{ body: { data: [row], meta: { count: 1 } } }]);
    expect((await c.resultsLatest())[0]?.period_end).toBe("2026-09-30");
    await c.resultsLatest({ symbol: "infy", nature: "consolidated", asOf: "2026-10-31", limit: 10, offset: 0 });
    expect(calls.map((x) => x.url)).toEqual([
      "https://api.tejhq.dev/v1/results/latest",
      "https://api.tejhq.dev/v1/results/latest?symbol=INFY&nature=consolidated&as_of=2026-10-31&limit=10&offset=0",
    ]);
  });

  it("latest envelope pages on truncated", async () => {
    const meta = { count: 2, clipped: true, hint: "Older periods need Quant." };
    const { c, calls } = client([
      { body: { data: [{ ...row, symbol: "AAA" }, { ...row, symbol: "BBB" }], meta: { ...meta, truncated: true } } },
      { body: { data: [{ ...row, symbol: "CCC" }], meta: { ...meta, count: 1, truncated: false } } },
    ]);
    const first = await c.resultsLatestEnvelope({ limit: 2 });
    expect(first.meta).toEqual({ ...meta, truncated: true });
    const second = await c.resultsLatestEnvelope({ limit: 2, offset: first.data.length });
    expect(second.meta?.truncated).toBe(false);
    expect([...first.data, ...second.data].map((r) => r.symbol)).toEqual(["AAA", "BBB", "CCC"]);
    expect(calls.map((x) => x.url)).toEqual([
      "https://api.tejhq.dev/v1/results/latest?limit=2",
      "https://api.tejhq.dev/v1/results/latest?limit=2&offset=2",
    ]);
  });

  it("validates before any request", async () => {
    const { c, calls } = client([]);
    await expect(c.results({})).rejects.toThrow(/symbol/);
    await expect(c.results({ symbol: "INFY", isin: "INE009A01021" })).rejects.toThrow(/not both/);
    await expect(c.results({ isin: "INE0" })).rejects.toThrow(/isin/);
    await expect(c.results({ symbol: "INFY", nature: "both" as unknown as "standalone" })).rejects.toThrow(/nature/);
    await expect(c.results({ symbol: "INFY", period: "quarter" as unknown as "ytd" })).rejects.toThrow(/period/);
    await expect(c.results({ symbol: "INFY", from: "2026/01/01" })).rejects.toThrow(/from/);
    await expect(c.resultsLatest({ asOf: "today" })).rejects.toThrow(/asOf/);
    await expect(c.resultsLatest({ limit: 2001 })).rejects.toThrow(/limit/);
    await expect(c.resultsLatest({ offset: -1 })).rejects.toThrow(/offset/);
    expect(calls).toHaveLength(0);
  });
});

describe("PlanRequiredError", () => {
  it("is thrown on 402 and still caught by the old name", async () => {
    expect(ProRequiredError).toBe(PlanRequiredError);
    const { c } = client([{ status: 402, body: { error: "pro_required", message: "needs Quant" } }]);
    const err: unknown = await c.results({ symbol: "INFY", revisions: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProRequiredError);
    const e = err as ProRequiredError;
    expect(e.name).toBe("PlanRequiredError");
    expect(e.errorCode).toBe("pro_required");
    expect(e.statusCode).toBe(402);
  });
});
