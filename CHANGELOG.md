# Changelog

## 0.7.2

- Documentation only: the README says where to find expired options, past index members, delisted stocks and results history, with new examples. No code changes.

## 0.7.1

- Fixed: reading the body of `bulkFetch` now throws `NetworkError` when the file is cut short, on every runtime.
- `download(name, { dest?, exchange?, year? })` for Node, Bun and Deno: saves a bulk file through a `.part` file and renames it only when complete, retries, and leaves a file already at that path untouched on failure. A retry gets a new link when the old one has expired. The README example that piped `bulkFetch` straight to the target could leave a partial file there.
- Fixed: a 429 now waits for the server's `Retry-After`, at most 60 seconds per request, within `maxRetries`. When the daily quota is used up `RateLimitError` is thrown at once with the server's message. `RateLimitError.retryAfter` is new.
- List methods and `screener` now warn when more rows match than were returned, through `console.warn` or the new `onWarning` client option. No warning when you pass a smaller `limit` or an `offset`.
- `shareholdingEnvelope`, `shareholdingLatestEnvelope`, `dealsEnvelope`, `insiderTradesEnvelope`, `sastEnvelope`, `pledgesEnvelope`, `indexChangesEnvelope` and `indexMembershipEnvelope`, with `meta.truncated`.
- `ListMeta` and `DownloadOptions` types.
- README: bulk parquet downloads are part of the Quant plan.

## 0.7.0

- NSE quarterly results: `results({ symbol? | isin?, nature?, period?, from?, to?, asOf?, revisions?, limit?, offset? })`, `resultsEnvelope(...)`, `resultsLatest({ symbol?, isin?, nature?, asOf?, limit?, offset? })` and `resultsLatestEnvelope(...)`. The envelope methods return `meta`, so you can page on `truncated` and see `clipped` and `hint`. A Free key gets the latest reported period of one company, Retail the last 4 period ends and the whole market's latest, Quant full history, `asOf` and `revisions`. Values are as filed; `flags` marks suspicious ones.
- `QuarterlyResult`, `ResultsOptions`, `ResultsLatestOptions`, `ResultsMeta`, `ResultNature`, `ResultPeriod`, `ResultFormat` types.
- `PlanRequiredError` for HTTP 402. `ProRequiredError` is now a deprecated alias of the same class, so `instanceof` checks still work; the error's `name` is now `PlanRequiredError`. `errorCode` stays `pro_required`.
- Docs: the paid plans are Retail and Quant. Pro is retired. Metrics, universe, batch, resolve and screener work on Retail too.

## 0.6.0

- NSE shareholding pattern summaries since December 2015, Retail and Pro: `shareholding({ symbol?, isin?, from?, to?, quarterEndOnly?, limit?, offset? })` for history and `shareholdingLatest({ symbol?, isin?, asOf?, quarterEndOnly?, limit?, offset? })` for the newest period per stock, optionally as filed by `asOf`.
- `Shareholding`, `ShareholdingOptions`, `ShareholdingLatestOptions` types.
- NSE disclosures, Retail and Pro: `deals({ symbol?, date?, from?, to?, type?, side?, client?, excludeProp?, limit? })` for bulk and block deals since 2010, `insiderTrades({ symbol?, date?, from?, to?, category?, side?, mode?, limit? })` for SEBI PIT trades and `sast(...)` for SAST Regulation 29 disclosures since December 2015, `pledges(...)` for promoter pledges since 2014.
- NSE index membership, Retail and Pro: `indices()`, `indexMembers(name, { date? })`, `indexChanges(name, { from?, to?, limit? })` and `indexMembership({ symbol? | isin?, limit? })`.
- `status()`: last nightly pipeline publish, keyless.
- `Deal`, `DealsOptions`, `InsiderTrade`, `InsiderOptions`, `SastDisclosure`, `SastOptions`, `PledgeEvent`, `PledgesOptions`, `EventSide`, `IndexSummary`, `IndexMember`, `IndexChange`, `IndexChangesOptions`, `IndexSpan`, `IndexMembershipOptions`, `Status` types.

## 0.5.0

- Bulk parquet downloads, Retail and Pro: `bulkDatasets()`, `bulkLink(name, { exchange?, year? })` and `bulkFetch(name, { exchange?, year? })`, which returns the streaming `Response` for the whole file up to the latest session. The link needs no key and lasts 15 minutes.
- `BulkDataset`, `BulkLink`, `BulkOptions` types.

## 0.4.0

- `FORow` gains `iv`, `delta`, `gamma`, `theta`, `vega` (options that traded that day), returned by `foChain` and `foContract`.
- `FOStatsRow` gains `atm_iv` and `iv_skew`.
- `foStats(symbol, { from?, to?, expiry? })`: daily F&O figures per expiry (put-call ratio by OI and volume, max pain, futures buildup, basis, rollover %) since 2010. Retail and Pro.
- Unusual activity, NSE, Retail and Pro: `unusual({ date?, signal? })` and `unusualEnvelope` for one day, strongest first, and `unusualHistory(symbol, { from?, to?, signal? })` for one stock since 2010.
- `FOStatsRow`, `FOStatsOptions`, `UnusualRow`, `UnusualSignal`, `UnusualOptions`, `UnusualHistoryOptions`, `UnusualMeta` types.

## 0.3.0

- F&O (NSE futures and options, end of day, since 2010), Retail and Pro: `foChain`, `foChainEnvelope`, `foExpiries`, `foFutures`, `foContract`.
- `FORow`, `FOExpiry`, `FOChainMeta`, `FOContractOptions` types.

## 0.2.0

- `delivery(symbol, exchange?, { from?, to? })`: NSE delivery quantity and % per day since 2010. Free key.
- `DeliveryRow` type.

## 0.1.0

First release. Feature parity with tej-sdk-py 0.3.0.

- `Client` with `ohlcv`, `ohlcvEnvelope`, `snapshot`, `actions` (keyless), `adjusted`, `symbols`, `me` (free key), `metrics`, `universe`, `batch`, `resolve`, `screener`, `screenerEnvelope` (Pro), `health`, `ready`.
- Typed rows with the API's snake_case field names.
- Typed errors: `ValidationError`, `BadRequestError`, `AuthError`, `ProRequiredError`, `NotFoundError`, `RateLimitError`, `ServerError`, `NetworkError`, all extending `TejError`.
- Retry with exponential backoff on 429, 5xx and transport failures. Per-request timeout via `AbortController`.
- ESM and CommonJS builds, zero runtime dependencies, Node 18+, Bun, Deno, browsers.
