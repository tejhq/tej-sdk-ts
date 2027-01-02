# tejhq: NSE and BSE historical data in TypeScript

[![npm](https://img.shields.io/npm/v/tejhq.svg)](https://www.npmjs.com/package/tejhq)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

End-of-day Indian stock market data from the [TejHQ API](https://tejhq.dev), built from files NSE and BSE publish. Daily data, not live quotes. No signup for prices, snapshots and corporate actions.

| Data | From | Access |
| --- | --- | --- |
| Daily prices (OHLCV), corporate actions, delisted NSE stocks included | NSE 2010, BSE July 2024 | no key, 500 calls a day |
| Prices adjusted for splits, bonuses and dividends | same | free key, 1,000 calls a day |
| Delivery quantity and delivery % | NSE 2010, BSE July 2024 | free key |
| Latest quarterly results of NSE companies | latest quarter | free key |
| Option chain history, futures, IV and Greeks, [expired contracts included](https://tejhq.dev/expired-options-data) | NSE 2010 | Retail, ₹599 a month |
| [NIFTY index members on any past date](https://tejhq.dev/nifty-constituents) | most from 2010 | Retail |
| Screener, shareholding, insider trades, last 4 quarterly results | varies | Retail |
| [Full quarterly results history](https://tejhq.dev/results) with revisions | June 2018 | Quant, ₹1,499 a month |
| Bulk parquet files of every dataset, to the latest session | varies | Quant |

Free keys need an email address, no card: [tejhq.dev/keys](https://tejhq.dev/keys). To check price data you already have, drop a CSV into the free checker at [tejhq.dev/check](https://tejhq.dev/check). The file stays in your browser.

**Zero runtime dependencies.** Built on `fetch`, so it runs on Node 18+, Bun, Deno, Cloudflare Workers and browsers. Ships ESM and CommonJS with full type declarations. Rows come back as plain objects with the API's field names, ready for a chart, a table, or `JSON.stringify`.

## Install

```bash
npm install tejhq
```

Same package name as the Python SDK on PyPI. Import as `tejhq`.

## Quick start

```ts
import { Client } from "tejhq";

const c = new Client();

// Last 90 days of RELIANCE (server default range)
const rows = await c.ohlcv("RELIANCE", "nse");
console.log(rows.at(-1));
// { date: '2026-09-05', open: 1442, high: 1455.7, ... }

// Full history since 2010
const all = await c.ohlcv("RELIANCE", "nse", { from: "2010-01-04", to: "2026-09-05" });
console.log(all.length); // ~4100

// Every symbol on one trading date
const snap = await c.snapshot("nse", "2025-05-28");
console.log(snap.length); // ~2300

// Delisted stocks use the same call: HDFC last traded on 2023-07-12
const old = await c.ohlcv("HDFC", "nse", { from: "2023-07-01", to: "2023-07-31" });
console.log(old.at(-1)?.date, old.at(-1)?.close); // 2023-07-12 2724.3

// Corporate actions: dividends, splits, bonuses
const acts = await c.actions("RELIANCE");
console.log(acts[0]);
// { exchange: 'NSE', type: 'dividend', ex_date: '2024-10-28', cash_amount: 10, ... }

// Last nightly publish
const { trading_date, stage } = await c.status();
```

CommonJS works the same way:

```js
const { Client } = require("tejhq");
```

### Fan out

Every method returns a promise, so concurrency is `Promise.all`:

```ts
const symbols = ["RELIANCE", "TCS", "INFY", "HDFCBANK", "ICICIBANK"];
const results = await Promise.all(symbols.map((s) => c.ohlcv(s, "nse")));
```

OHLCV, snapshot, actions and status are limited to 5 requests per 10 seconds per IP, with or without a key. Without a key, the first three also share 500 calls a day per IP. The SDK waits for `Retry-After` on a 429, at most 60 seconds per request, but for more than a handful of symbols the `batch` endpoint (Retail or Quant) is one request instead of fifty.

## Free key endpoints

Get a key at [tejhq.dev/keys](https://tejhq.dev/keys), no card, no password.

```ts
const c = new Client({ apiKey: "tej_live_..." });

// Back-adjusted prices, continuous through splits, bonuses and dividends
const adj = await c.adjusted("RELIANCE", "nse", { from: "2024-10-01", to: "2024-11-30" });
console.log(adj.at(-1)?.adj_close, adj.at(-1)?.adj_factor_cumulative);

// Delivery quantity and % (NSE since 2010-01-04, BSE since 2024-07-08)
const del = await c.delivery("RELIANCE", "nse", { from: "2026-10-01" });
console.log(del.at(-1)?.delivery_pct);

// Symbol history by ISIN or symbol
await c.symbols("nse", { isin: "INE040A01034" });
await c.symbols("nse", { symbol: "HDFCBANK" });

// Account, keys, today's usage
const me = await c.me();
console.log(me.usage_today); // { used: 12, limit: 1000, per_minute: 300 }
```

## Retail and Quant endpoints

```ts
const c = new Client({ apiKey: "tej_live_..." }); // a key on the Retail or Quant tier

// Derived metrics per day: returns, 52w high/low, average volume and turnover
const m = await c.metrics("RELIANCE", "nse", { from: "2026-01-01" });

// Point-in-time liquidity universe, survivorship-bias-free
const members = await c.universe("liquid500", "nse", "2019-03-15");
const names = members.map((x) => x.symbol);

// Up to 50 symbols in one request, object keyed by symbol
const bars = await c.batch(["RELIANCE", "TCS", "INFY"], "nse", { from: "2026-01-01" });
console.log(Object.keys(bars)); // ['INFY', 'RELIANCE', 'TCS']

// Free text to symbol
await c.resolve("tata motors", { exchange: "nse", limit: 3 });
await c.resolve("zomato"); // former ticker resolves to the current one

// Screen the market: liquid names up more than 5% this month, within 5% of the 52w high
const hits = await c.screener({
  exchange: "nse",
  universe: "liquid500",
  filters: { "ret_21d.gt": 0.05, "pct_off_52w_high.gte": -0.05, "avg_turnover_20d.gte": 5e7 },
  sort: "ret_21d",
  limit: 20,
});
const { meta } = await c.screenerEnvelope({ date: "2019-03-15", universe: "liquid100" });
console.log(meta?.date, meta?.total); // day actually used, matches before paging
```

## F&O (Retail and Quant)

NSE futures and options, end of day, one row per contract per day since 2010.

```ts
const c = new Client({ apiKey: "tej_live_..." }); // Retail or Quant

// Option chain: latest day and nearest expiry by default
const { data: chain, meta } = await c.foChainEnvelope("NIFTY");
console.log(meta?.date, meta?.expiry, meta?.underlying, chain.length);

// Any past day and expiry
await c.foChain("BANKNIFTY", { date: "2020-03-23", expiry: "2020-03-26" });

// Expiries on a day, futures history, one contract's history
await c.foExpiries("NIFTY", "2026-10-30");
await c.foFutures("RELIANCE", { from: "2026-01-01" });
await c.foContract("NIFTY", "2026-11-24", { strike: 23000, optionType: "CE", from: "2026-10-01" });
await c.foContract("NIFTY", "2026-11-24"); // without strike: the future

// An expired weekly option, day by day until it expired
await c.foContract("NIFTY", "2024-06-06", { strike: 22000, optionType: "PE" });

// Daily stats per expiry: pcr_oi, pcr_volume, max_pain, buildup, basis, rollover_pct, atm_iv, iv_skew
await c.foStats("NIFTY", { from: "2026-11-01" });
await c.foStats("RELIANCE", { from: "2026-01-01", expiry: "2026-11-24" });
```

## Unusual activity (Retail and Quant)

NSE stocks far outside their own previous 60 sessions on a day: volume, move, gap, delivery, fut_oi, high_52w, low_52w. Facts about the day, not forecasts.

```ts
const { data, meta } = await c.unusualEnvelope(); // latest day, strongest first
console.log(meta?.date, meta?.count);
for (const r of data.slice(0, 10)) console.log(r.symbol, r.signal, r.value, r.normal, r.z);

await c.unusual({ date: "2026-11-09", signal: "fut_oi" });
await c.unusualHistory("DIVISLAB", { from: "2015-01-01" }); // one stock's unusual days
```

## Shareholding (Retail and Quant)

NSE shareholding pattern summaries since December 2015: promoter, public, depository receipt and employee trust percent per filing. Use `submitted_on` as the point-in-time date, not `period_end`. Only the latest revision of each filing is kept; `is_revised` flags it.

```ts
const rows = await c.shareholding({ symbol: "INFY", quarterEndOnly: true }); // full history
for (const r of rows) console.log(r.period_end, r.submitted_on, r.promoter_pct, r.public_pct);

await c.shareholding({ from: "2026-04-01", to: "2026-06-30" }); // first 500 rows across all stocks, see Truncated results
await c.shareholdingLatest({ asOf: "2026-10-01" }); // newest pattern per stock filed by then
```

## Quarterly results

Quarterly and half-yearly results filed with NSE, consolidated and standalone. Works with a free key; paid plans go deeper:

| | Free | Retail (₹599 a month) | Quant (₹1,499 a month) |
| --- | --- | --- | --- |
| `results` | latest reported period | last 4 period ends | full history |
| `asOf`, `revisions: true` | no | no | yes |
| `resultsLatest` for the whole market | no | yes | yes, with `asOf` |

Retail and Quant are for personal use.

```ts
const rows = await c.results({ symbol: "INFY", nature: "consolidated" });
for (const r of rows) console.log(r.period_end, r.revenue_from_operations, r.profit_after_tax, r.basic_eps, r.flags);

const { meta } = await c.resultsEnvelope({ symbol: "INFY" });
console.log(meta?.history); // "latest", "last_4" or "full"
if (meta?.clipped) console.log(meta.hint, meta.upgrade_url); // older rows exist outside your plan

await c.resultsLatest({ symbol: "INFY" }); // newest period, one row per nature

// Whole market, Retail or Quant: page until truncated is false
const market: QuarterlyResult[] = []; // import type { QuarterlyResult } from "tejhq"
for (let more = true; more; ) {
  const page = await c.resultsLatestEnvelope({ limit: 2000, offset: market.length });
  market.push(...page.data);
  more = page.data.length > 0 && page.meta?.truncated === true;
}

await c.results({ symbol: "INFY", asOf: "2026-01-31" }); // as known that day, Quant
await c.results({ symbol: "INFY", revisions: true }); // every filed version, Quant
```

Values are as filed. `flags` lists what looks suspicious in a row, such as `scale_suspect` or `eps_mismatch`, and nothing is corrected. Any number can be `null`. Amounts are full rupees, EPS and face value rupees per share, ratios fractions. Banks report `interest_earned` instead of `revenue_from_operations`. Use `broadcast_at` as the point-in-time date, not `period_end`. `period: "ytd"` or `"all"` adds year-to-date rows.

## Truncated results

`shareholding`, `shareholdingLatest`, `results`, `resultsLatest`, `deals`, `insiderTrades`, `sast`, `pledges`, `indexChanges` and `indexMembership` return at most 500 rows unless you pass `limit` (up to 2000). `screener` returns 50 (up to 500). When more rows match than you got, the SDK calls `console.warn`, or your `onWarning`. It does not fetch further pages by itself, because each one is a call from your daily quota. There is no warning when you pass a smaller `limit` or an `offset`.

Every one of these methods has an `Envelope` variant whose `meta.truncated` is the server's flag (`meta.total` for the screener). The shareholding and results methods take `offset`, so you can page as shown for `resultsLatestEnvelope` above. The others have no `offset`: raise `limit` or split the date range.

## Disclosures (Retail and Quant)

NSE bulk and block deals since 2010, SEBI PIT insider trades and SAST Regulation 29 disclosures since December 2015, promoter pledges since 2014. Newest first, at most 2000 rows a call (default 500). Without `symbol` the range is capped: 366 days for deals, 31 for the rest.

```ts
await c.deals({ symbol: "INFY" }); // last 90 days
await c.deals({ date: "2026-12-18", type: "block", excludeProp: true });
await c.deals({ from: "2026-11-01", to: "2026-11-30", client: "kotak mahindra", side: "buy" });

await c.insiderTrades({ symbol: "RELIANCE", from: "2024-01-01", category: "Promoter" });
await c.sast({ from: "2026-12-01", to: "2026-12-18" });
await c.pledges({ symbol: "ADANIPORTS", from: "2020-01-01" });
```

## Index membership (Retail and Quant)

NSE index constituents through time, from NSE Indices press releases and the constituent files NSE publishes. Names work in any case, with spaces, hyphens or underscores; `banknifty` and `finnifty` also work.

```ts
await c.indices(); // names, size today, history_from, validation totals

const members = await c.indexMembers("NIFTY 50", { date: "2015-03-31" });
const changes = await c.indexChanges("nifty-bank", { from: "2020-01-01" }); // action: "in" | "out"
await c.indexMembership({ symbol: "ZOMATO" }); // every index a stock was in, former symbols work
await c.indexMembership({ isin: "INE002A01018" });
```

## Bulk parquet downloads (Quant)

Whole parquet files up to the latest session: prices, adjusted prices, delivery, metrics, corporate actions, symbol history, universe, F&O, Greeks, F&O stats, deals, insider trades, SAST, pledges, shareholding, index membership, unusual activity and quarterly results. Each link request is one call.

```ts
await c.bulkDatasets(); // names, exchanges, first years

// Node, Bun, Deno: saves ./prices_adjusted_nse_2025.parquet and returns the path
await c.download("prices_adjusted", { year: 2025 });
await c.download("fo", { year: 2026, dest: "data/" });

// Anywhere: the streaming Response
const res = await c.bulkFetch("prices_adjusted", { year: 2025 });
const bytes = await res.arrayBuffer();

const { url } = await c.bulkLink("fo", { year: 2026 }); // works 15 minutes, no key
```

`download` writes to a `.part` file beside the target and renames it only when every byte arrived. A download that is cut short is retried, then throws `NetworkError`; a file already at that path is left as it was. If a retry finds the 15-minute link expired, it asks for a new one, which is one more call. `bulkFetch` does not retry, but reading its body throws `NetworkError` when the file is cut short.

## API reference

| Method | Endpoint | Tier | Returns |
| --- | --- | --- | --- |
| `c.ohlcv(symbol, exchange, { from?, to? })` | `GET /v1/ohlcv/{exchange}/{symbol}` | keyless | `OHLCV[]` |
| `c.ohlcvEnvelope(symbol, exchange, { from?, to? })` | same, with `meta` | keyless | `Envelope<OHLCV[]>` |
| `c.snapshot(exchange, date)` | `GET /v1/snapshot/{exchange}?date=` | keyless | `SnapshotRow[]` |
| `c.actions(symbol)` | `GET /v1/actions/{symbol}` | keyless | `Action[]` |
| `c.status()` | `GET /v1/status` | keyless | `Status` |
| `c.adjusted(symbol, exchange, { from?, to? })` | `GET /v1/adjusted/{exchange}/{symbol}` | free key | `AdjustedRow[]` |
| `c.delivery(symbol, exchange?, { from?, to? })` | `GET /v1/delivery/{exchange}/{symbol}` | free key | `DeliveryRow[]` |
| `c.symbols(exchange, { symbol } \| { isin })` | `GET /v1/symbols/{exchange}` | free key | `SymbolInterval[]` |
| `c.me()` | `GET /v1/me` | free key | `Me` |
| `c.metrics(symbol, exchange, { from?, to? })` | `GET /v1/metrics/{exchange}/{symbol}` | retail | `MetricsRow[]` |
| `c.universe(name = "liquid500", exchange = "nse", asOf?)` | `GET /v1/universe/{name}` | retail | `UniverseMember[]` |
| `c.batch(symbols, exchange = "nse", { from?, to? })` | `GET /v1/batch` | retail | `Record<string, OHLCV[]>` |
| `c.resolve(q, { exchange?, limit? })` | `GET /v1/resolve` | retail | `ResolveHit[]` |
| `c.screener({ exchange?, date?, universe?, filters?, sort?, order?, limit?, offset? })` | `GET /v1/screener` | retail | `ScreenerRow[]` |
| `c.screenerEnvelope(...)` | same, with `meta.total` and `meta.date` | retail | `Envelope<ScreenerRow[]>` |
| `c.foChain(symbol, { date?, expiry? })` | `GET /v1/fo/chain/{symbol}` | retail | `FORow[]` |
| `c.foChainEnvelope(symbol, { date?, expiry? })` | same, with `meta.date`, `meta.expiry`, `meta.underlying` | retail | `Envelope<FORow[]>` |
| `c.foExpiries(symbol, date?)` | `GET /v1/fo/expiries/{symbol}` | retail | `FOExpiry[]` |
| `c.foFutures(symbol, { from?, to? })` | `GET /v1/fo/futures/{symbol}` | retail | `FORow[]` |
| `c.foContract(symbol, expiry, { strike?, optionType?, from?, to? })` | `GET /v1/fo/contract/{symbol}` | retail | `FORow[]` |
| `c.foStats(symbol, { from?, to?, expiry? })` | `GET /v1/fo/stats/{symbol}` | retail | `FOStatsRow[]` |
| `c.unusual({ date?, signal? })` | `GET /v1/unusual/nse` | retail | `UnusualRow[]` |
| `c.unusualEnvelope({ date?, signal? })` | same, with `meta.date` and `meta.count` | retail | `Envelope<UnusualRow[]>` |
| `c.unusualHistory(symbol, { from?, to?, signal? })` | `GET /v1/unusual/nse/{symbol}` | retail | `UnusualRow[]` |
| `c.shareholding({ symbol?, isin?, from?, to?, quarterEndOnly?, limit?, offset? })` | `GET /v1/shareholding` | retail | `Shareholding[]` |
| `c.shareholdingLatest({ symbol?, isin?, asOf?, quarterEndOnly?, limit?, offset? })` | `GET /v1/shareholding/latest` | retail | `Shareholding[]` |
| `c.results({ symbol?, isin?, nature?, period?, from?, to?, asOf?, revisions?, limit?, offset? })` | `GET /v1/results` | free key, more on retail and quant | `QuarterlyResult[]` |
| `c.resultsEnvelope(...)` | same, with `meta.history` and `meta.clipped` | free key, more on retail and quant | `Envelope<QuarterlyResult[]>` |
| `c.resultsLatest({ symbol?, isin?, nature?, asOf?, limit?, offset? })` | `GET /v1/results/latest` | free key for one company, retail for all | `QuarterlyResult[]` |
| `c.resultsLatestEnvelope(...)` | same, with `meta.truncated` and `meta.clipped` | free key for one company, retail for all | `Envelope<QuarterlyResult[]>` |
| `c.deals({ symbol?, date?, from?, to?, type?, side?, client?, excludeProp?, limit? })` | `GET /v1/deals` | retail | `Deal[]` |
| `c.insiderTrades({ symbol?, date?, from?, to?, category?, side?, mode?, limit? })` | `GET /v1/insider` | retail | `InsiderTrade[]` |
| `c.sast({ symbol?, date?, from?, to?, limit? })` | `GET /v1/sast` | retail | `SastDisclosure[]` |
| `c.pledges({ symbol?, date?, from?, to?, limit? })` | `GET /v1/pledges` | retail | `PledgeEvent[]` |
| `c.indices()` | `GET /v1/index` | retail | `IndexSummary[]` |
| `c.indexMembers(name, { date? })` | `GET /v1/index/{name}` | retail | `IndexMember[]` |
| `c.indexChanges(name, { from?, to?, limit? })` | `GET /v1/index/{name}/changes` | retail | `IndexChange[]` |
| `c.indexMembership({ symbol?, isin?, limit? })` | `GET /v1/index/membership` | retail | `IndexSpan[]` |
| `c.bulkDatasets()` | `GET /v1/bulk` | quant | `BulkDataset[]` |
| `c.bulkLink(name, { exchange?, year? })` | `GET /v1/bulk/{name}` | quant | `BulkLink` |
| `c.bulkFetch(name, { exchange?, year? })` | same, then fetches the file | quant | `Response` |
| `c.download(name, { dest?, exchange?, year? })` | same, then saves the file (Node, Bun, Deno) | quant | `string` (path) |
| `c.health()`, `c.ready()` | `GET /health`, `GET /ready` | keyless | `Record<string, unknown>` |

Every method listed under [Truncated results](#truncated-results) has an `Envelope` variant that returns `{ data, meta }`.

Symbols are uppercased and exchanges lowercased before the request. Dates must be `YYYY-MM-DD`. Every row type is exported, so `import type { OHLCV, MetricsRow } from "tejhq"` works.

## Configuration

```ts
import { Client } from "tejhq";

const c = new Client({
  baseUrl: "https://api.tejhq.dev",   // override for self-hosted or staging
  apiKey: undefined,                   // tej_live_... from https://tejhq.dev/keys
  timeoutMs: 30_000,                   // per request, via AbortController
  maxRetries: 3,                       // exponential backoff on 5xx/429/network; a 429 waits for Retry-After
  onWarning: console.warn,             // called when a list result was truncated
  userAgentSuffix: "my-app/1.0",       // for attribution
  defaultHeaders: { "X-My-Header": "hi" },
  fetch: globalThis.fetch,             // inject your own, e.g. undici or a test stub
});
```

Browsers ignore the `User-Agent` header; everything else works unchanged. The API sends permissive CORS headers, so a key can be used from a browser app, but treat it like any secret: a key in client-side code is visible to whoever opens dev tools.

## Errors

Every error extends `TejError` and carries `statusCode`, `errorCode` and `requestId` when the API supplied them.

| Class | When |
| --- | --- |
| `ValidationError` | Thrown locally before any request: bad exchange, symbol, date, or argument |
| `BadRequestError` | HTTP 400, bad path or query parameter |
| `AuthError` | HTTP 401, `key_required` when no key was sent to a gated endpoint, `invalid_key` when the key is malformed, unknown, or revoked |
| `PlanRequiredError` | HTTP 402, the key's plan is too low for this endpoint or option; Retail or Quant is needed. `ProRequiredError` is a deprecated alias |
| `NotFoundError` | HTTP 404 |
| `RateLimitError` | HTTP 429 after retries. `errorCode` is `quota_exceeded` when the daily quota is used up, thrown at once without a retry. `retryAfter` is the server's wait in seconds |
| `ServerError` | HTTP 5xx after retries, or a malformed success body |
| `NetworkError` | DNS, connection, TLS, abort, or timeout after retries |
| `TejError` | Anything else |

```ts
import { Client, AuthError, PlanRequiredError } from "tejhq";

try {
  await new Client().adjusted("RELIANCE", "nse");
} catch (e) {
  if (e instanceof AuthError) console.log(e.errorCode);     // 'key_required'
  if (e instanceof PlanRequiredError) console.log(e.requestId);
}
```

## Runtime notes

- **Node 18+** uses the built-in `fetch`. Node 16 and older: pass `{ fetch }` from `undici` or `node-fetch`.
- **Bun and Deno** work out of the box.
- **Cloudflare Workers, Vercel Edge** work; `AbortController` and `fetch` are native there.
- **Browsers** work for keyless endpoints and for keyed ones if you accept the key being visible.

## Why a separate package

The [TejHQ API](https://tejhq.dev/docs) is a Go service. [tej-sdk-py](https://github.com/tejhq/tej-sdk-py) is the Python client with the same surface. This package is the thin client that anyone can `npm install` and that releases on its own cadence as the API evolves.

## Coverage

- **NSE bhavcopy + corp actions**: 2010-01-04 to today, ~4,200 trading days, ~7.4M rows
- **BSE bhavcopy + corp actions**: 2024-07-08 to today, the SEBI CMTS cutover
- **NSE delivery %**: 2010-01-04 to today, from the security-wise delivery position (MTO) file (free key)
- **BSE delivery %**: 2024-07-08 to today, from the gross deliverables file (SCBSEALL) (free key)
- **NSE F&O end of day**: 2010 to today, futures and options (Retail and Quant)
- **NSE shareholding pattern**: December 2015 to today, per filing (Retail and Quant)
- **NSE quarterly results**: June 2018 to today, as filed, every version kept (free key for the latest period, last 4 on Retail, full history on Quant)
- **NSE bulk and block deals**: 2010 to today; insider trades and SAST: December 2015 to today; pledges: 2014 to today (Retail and Quant)
- **NSE index membership**: broad and sectoral NIFTY indices, start date per index from `indices()` (Retail and Quant)
- **Cron refresh**: weekdays 18:30 IST, 21:30 IST retry

Keyless endpoints are served at the Cloudflare edge from pre-rendered JSON, so most requests return in well under a second and repeat requests are cache hits. Keyed requests bypass the edge cache and carry `X-RateLimit-Limit-Day` and `X-RateLimit-Remaining-Day` headers: 1,000 a day and 300 a minute on a free key, shared by all keys of an account.

## License

The SDK code is MIT: use it, fork it, ship it. The licence covers this code only, not the data the API returns. Data use is covered by the [data terms](https://tejhq.dev/data-terms).

## Links

- API docs: [tejhq.dev/docs](https://tejhq.dev/docs)
- OpenAPI spec: [api.tejhq.dev/openapi.yaml](https://api.tejhq.dev/openapi.yaml)
- Python SDK: [pypi.org/project/tejhq](https://pypi.org/project/tejhq/)
- Bulk parquet to the end of the month before last, free: [huggingface.co/datasets/tejhq/indian-markets](https://huggingface.co/datasets/tejhq/indian-markets)
- Issues: [github.com/tejhq/tej-sdk-ts/issues](https://github.com/tejhq/tej-sdk-ts/issues)
