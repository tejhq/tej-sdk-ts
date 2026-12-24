import { describe, expect, it } from "vitest";
import { Client, PlanRequiredError, TejError, ValidationError } from "../src/index.js";
import { mockFetch, noSleep } from "./helpers.js";

const KEY = "tej_live_" + "a".repeat(32);
const link = {
  data: { url: "https://api.tejhq.dev/dl/pub/prices_adjusted/nse_2025.parquet?exp=1&sig=ab", expires_at: "2026-12-18T10:15:00Z", bytes: 8, updated_at: "2026-12-17T20:28:55Z", format: "parquet" },
  meta: { dataset: "prices_adjusted", exchange: "nse", year: 2025, file: "nse_2025.parquet", note: "n", terms: "t" },
};

function client(responses: Parameters<typeof mockFetch>[0]) {
  const m = mockFetch(responses);
  return { c: new Client({ fetch: m.fetch, sleep: noSleep, apiKey: KEY, maxRetries: 0 }), calls: m.calls };
}

describe("bulk downloads", () => {
  it("bulkDatasets lists the catalogue", async () => {
    const { c, calls } = client([{ body: { data: [{ name: "prices", exchanges: ["bse", "nse"] }] } }]);
    expect((await c.bulkDatasets())[0]?.name).toBe("prices");
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/bulk");
  });

  it("bulkLink sends exchange and year and flattens meta", async () => {
    const { c, calls } = client([{ body: link }]);
    const l = await c.bulkLink(" PRICES_ADJUSTED ", { exchange: "NSE", year: 2025 });
    expect(calls[0]?.url).toBe("https://api.tejhq.dev/v1/bulk/prices_adjusted?exchange=nse&year=2025");
    expect(l.url).toContain("/dl/pub/");
    expect(l.file).toBe("nse_2025.parquet");
    expect(l.year).toBe(2025);
    expect(l).not.toHaveProperty("note");
    await expect(c.bulkLink("../x")).rejects.toBeInstanceOf(ValidationError);
    await expect(c.bulkLink("prices", { year: 2025.5 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("bulkFetch fetches the link without the API key", async () => {
    const { c, calls } = client([{ body: link }, { text: "PAR1PAR1", headers: { "content-type": "application/vnd.apache.parquet" } }]);
    const res = await c.bulkFetch("prices_adjusted", { year: 2025 });
    expect(new TextDecoder().decode(await res.arrayBuffer())).toBe("PAR1PAR1");
    expect(calls[1]?.url).toBe(link.data.url);
    expect((calls[1]?.init.headers as Record<string, string>)["Authorization"]).toBeUndefined();
    expect((calls[0]?.init.headers as Record<string, string>)["Authorization"]).toBe(`Bearer ${KEY}`);
  });

  it("bulkFetch maps an expired link to a TejError", async () => {
    const { c } = client([{ body: link }, { status: 403, body: { error: "link_expired", message: "expired" } }]);
    const err = await c.bulkFetch("prices_adjusted", { year: 2025 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TejError);
    expect((err as TejError).errorCode).toBe("link_expired");
  });

  it("free key gets PlanRequiredError", async () => {
    const { c } = client([{ status: 402, body: { error: "pro_required", message: "retail" } }]);
    await expect(c.bulkLink("prices", { year: 2025 })).rejects.toBeInstanceOf(PlanRequiredError);
  });
});
