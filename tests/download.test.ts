import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client, NetworkError, TejError } from "../src/index.js";
import { mockFetch, type MockResponse } from "./helpers.js";

interface Fs {
  mkdtemp(prefix: string): Promise<string>;
  readFile(path: string, enc: string): Promise<string>;
  writeFile(path: string, data: string): Promise<void>;
  readdir(path: string): Promise<string[]>;
  rm(path: string, opts: { recursive: boolean }): Promise<void>;
}
const fs = (await import("node:fs/promises" as string)) as Fs;
const os = (await import("node:os" as string)) as { tmpdir(): string };

const FULL = "PAR1" + "x".repeat(5000) + "PAR1";
const size = { "content-length": String(FULL.length) };
const ok: MockResponse = { text: FULL, headers: size };
const cut: MockResponse = { text: FULL.slice(0, 1000), headers: size };
const expired: MockResponse = { status: 403, body: { error: "link_expired", message: "this download link has expired" } };
const link = (n: number, bytes: number | undefined = FULL.length): MockResponse => ({
  body: { data: { url: `https://x/dl/${n}`, bytes }, meta: { dataset: "prices", file: "nse_2025.parquet" } },
});

let dir = "";
beforeEach(async () => {
  dir = await fs.mkdtemp(os.tmpdir() + "/tejhq-");
});
afterEach(() => fs.rm(dir, { recursive: true }));

function client(responses: MockResponse[], maxRetries = 0) {
  const m = mockFetch(responses);
  const sleeps: number[] = [];
  const c = new Client({ fetch: m.fetch, sleep: async (ms) => void sleeps.push(ms), maxRetries });
  return { c, sleeps, urls: () => m.calls.map((x) => x.url).filter((u) => u.includes("/dl/")) };
}

describe("bulkFetch", () => {
  it("fails while reading a body that ends early", async () => {
    const { c } = client([link(1), cut]);
    const res = await c.bulkFetch("prices");
    expect(res.ok).toBe(true);
    await expect(res.arrayBuffer()).rejects.toThrow(/got 1000 of 5008 bytes/);
  });

  it("falls back to the size in the link", async () => {
    const { c } = client([link(1), { text: "PAR1" }]);
    await expect((await c.bulkFetch("prices")).text()).rejects.toBeInstanceOf(NetworkError);
  });

  it("does not compare a decoded body with the encoded size", async () => {
    const { c } = client([link(1), { text: "abc", headers: { "content-encoding": "gzip", "content-length": "99" } }]);
    expect(await (await c.bulkFetch("prices")).text()).toBe("abc");
  });
});

describe("download", () => {
  it("saves the file under its default name", async () => {
    const { c } = client([link(1), ok]);
    const path = await c.download("prices", { dest: dir, year: 2025 });
    expect(path).toBe(`${dir}/prices_nse_2025.parquet`);
    expect(await fs.readFile(path, "utf8")).toBe(FULL);
    expect(await fs.readdir(dir)).toEqual(["prices_nse_2025.parquet"]);
    const { c: c2 } = client([link(1), ok]);
    expect(await c2.download("prices", { dest: `${dir}/new/` })).toBe(`${dir}/new/prices_nse_2025.parquet`);
  });

  it("keeps the old file and leaves no partial one when cut short", async () => {
    const dest = `${dir}/a.parquet`;
    await fs.writeFile(dest, "good");
    const { c } = client([link(1), cut], 0);
    await expect(c.download("prices", { dest })).rejects.toBeInstanceOf(NetworkError);
    expect(await fs.readFile(dest, "utf8")).toBe("good");
    expect(await fs.readdir(dir)).toEqual(["a.parquet"]);
  });

  it("retries, with a new link once the old one expired", async () => {
    const { c, urls } = client([link(1), cut, expired, link(2), ok], 2);
    const path = await c.download("prices", { dest: dir });
    expect(await fs.readFile(path, "utf8")).toBe(FULL);
    expect(urls()).toEqual(["https://x/dl/1", "https://x/dl/1", "https://x/dl/2"]);
  });

  it("waits for Retry-After and reports refusals", async () => {
    const { c, sleeps } = client([link(1), { status: 429, text: "error code: 1015", headers: { "retry-after": "9" } }, ok], 1);
    await c.download("prices", { dest: dir });
    expect(sleeps[0]).toBeGreaterThanOrEqual(9000);
    const { c: c2, urls } = client([link(1), expired], 3);
    const err = await c2.download("prices", { dest: dir }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TejError);
    expect((err as TejError).errorCode).toBe("link_expired");
    expect(urls()).toHaveLength(1);
  });

  it("does not retry file system errors", async () => {
    const { c, urls } = client([link(1), ok], 3);
    await expect(c.download("prices", { dest: `${dir}/no/a.parquet` })).rejects.toThrow(/ENOENT/);
    expect(urls()).toHaveLength(1);
  });
});
