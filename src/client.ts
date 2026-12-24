import {
  DEFAULT_BASE_URL,
  DEFAULT_MAX_RETRIES,
  DEFAULT_TIMEOUT_MS,
  USER_AGENT,
  buildUrl,
  envelopeData,
  isRecord,
  normalizeExchange,
  normalizeSymbol,
  parseBody,
  raiseForStatus,
  requestJson,
  validateDate,
  type FetchLike,
  type Query,
  type Sleep,
} from "./http.js";
import { checkedResponse, destPath, downloadFile, fetchLink, nodeFs } from "./download.js";
import { ServerError, ValidationError } from "./errors.js";
import type {
  Action,
  AdjustedRow,
  BulkDataset,
  BulkLink,
  BulkOptions,
  Deal,
  DealsOptions,
  DeliveryRow,
  DateRange,
  DownloadOptions,
  Envelope,
  FOChainMeta,
  FOContractOptions,
  FOExpiry,
  FORow,
  FOStatsOptions,
  FOStatsRow,
  IndexChange,
  IndexChangesOptions,
  IndexMember,
  IndexMembershipOptions,
  IndexSpan,
  IndexSummary,
  InsiderOptions,
  InsiderTrade,
  ListMeta,
  Me,
  MetricsRow,
  OHLCV,
  PledgeEvent,
  PledgesOptions,
  QuarterlyResult,
  ResolveHit,
  ResultsLatestOptions,
  ResultsMeta,
  ResultsOptions,
  SastDisclosure,
  SastOptions,
  ScreenerMeta,
  ScreenerOptions,
  ScreenerRow,
  Shareholding,
  ShareholdingLatestOptions,
  ShareholdingOptions,
  SnapshotRow,
  Status,
  SymbolInterval,
  UniverseMember,
  UniverseName,
  UnusualHistoryOptions,
  UnusualMeta,
  UnusualOptions,
  UnusualRow,
} from "./types.js";

export interface ClientOptions {
  /** API base URL. Defaults to https://api.tejhq.dev. */
  baseUrl?: string;
  /** `tej_live_...` key, sent as `Authorization: Bearer`. Not needed for ohlcv, snapshot, actions. */
  apiKey?: string;
  /** Per-request timeout. Default 30000. */
  timeoutMs?: number;
  /** Retries on 429, 5xx and network errors with exponential backoff. A 429 waits for `Retry-After`. Default 3. */
  maxRetries?: number;
  /** Appended to the User-Agent for attribution. */
  userAgentSuffix?: string;
  /** Extra headers merged into every request. */
  defaultHeaders?: Record<string, string>;
  /** Custom fetch, for tests or a non-global implementation. Defaults to `globalThis.fetch`. */
  fetch?: FetchLike;
  /** Custom sleep between retries, for tests. */
  sleep?: Sleep;
  /** Called when a list method returned fewer rows than match. Defaults to `console.warn`, once per message. */
  onWarning?: (message: string) => void;
}

/**
 * Client for tej-api. Every method returns a promise of plain row objects
 * with the API's snake_case field names.
 *
 * ```ts
 * const c = new Client();
 * const rows = await c.ohlcv("RELIANCE", "nse", { from: "2025-01-01", to: "2025-01-31" });
 * ```
 */
export class Client {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxRetries: number;
  private readonly headers: Record<string, string>;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: Sleep | undefined;
  private readonly warn: (message: string) => void;

  constructor(opts: ClientOptions = {}) {
    this.baseUrl = opts.baseUrl ?? DEFAULT_BASE_URL;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = opts.maxRetries ?? DEFAULT_MAX_RETRIES;
    const headers: Record<string, string> = { ...(opts.defaultHeaders ?? {}) };
    if (opts.apiKey) headers["Authorization"] = `Bearer ${opts.apiKey}`;
    if (opts.userAgentSuffix) headers["User-Agent"] = `${USER_AGENT} ${opts.userAgentSuffix}`;
    this.headers = headers;
    const f = opts.fetch ?? (globalThis.fetch as FetchLike | undefined);
    if (!f) throw new ValidationError("no fetch available: pass { fetch } or run on Node 18+ / a modern browser");
    this.fetchImpl = f;
    this.sleep = opts.sleep;
    this.warn = opts.onWarning ?? warnOnce();
  }

  private async get(path: string, query?: Query): Promise<unknown> {
    const url = buildUrl(this.baseUrl, path, query);
    const res = await requestJson(url, {
      fetch: this.fetchImpl,
      headers: this.headers,
      timeoutMs: this.timeoutMs,
      maxRetries: this.maxRetries,
      ...(this.sleep ? { sleep: this.sleep } : {}),
    });
    return res.body;
  }

  /** Rows of a list reply. Warns when the server cut rows, unless the caller is paging or chose a smaller `limit`. */
  private rows<T>(method: string, body: unknown, page: { limit?: number; offset?: number }, advice: string): T[] {
    const rows = envelopeData<T>(body);
    const meta = isRecord(body) && isRecord(body.meta) ? body.meta : {};
    if (meta.truncated === true && page.offset === undefined && (page.limit === undefined || page.limit === 2000)) {
      this.warn(`tejhq: ${method}() returned ${rows.length} rows but more match. ${advice} ${method}Envelope() has meta.truncated.`);
    }
    return rows;
  }

  private async listEnvelope<T>(path: string, query: Query): Promise<Envelope<T[]> & { meta?: ListMeta }> {
    const body = await this.get(path, query);
    return isRecord(body) ? (body as unknown as Envelope<T[]> & { meta?: ListMeta }) : { data: [] };
  }

  // ---- system probes -------------------------------------------------

  async health(): Promise<Record<string, unknown>> {
    const body = await this.get("/health");
    return isRecord(body) ? body : {};
  }

  async ready(): Promise<Record<string, unknown>> {
    const body = await this.get("/ready");
    return isRecord(body) ? body : {};
  }

  // ---- keyless -------------------------------------------------------

  /** Last nightly pipeline publish: `trading_date`, `stage` and timestamps. */
  async status(): Promise<Status> {
    const body = await this.get("/v1/status");
    if (!isRecord(body)) throw new ServerError("unexpected status response shape");
    return body as unknown as Status;
  }

  /** End-of-day OHLCV rows for one symbol over a date range. */
  async ohlcv(symbol: string, exchange: string, range: DateRange = {}): Promise<OHLCV[]> {
    const body = await this.get(`/v1/ohlcv/${normalizeExchange(exchange)}/${normalizeSymbol(symbol)}`, rangeQuery(range));
    return envelopeData<OHLCV>(body);
  }

  /** Same as `ohlcv` but returns the full `{ data, meta }` envelope. */
  async ohlcvEnvelope(symbol: string, exchange: string, range: DateRange = {}): Promise<Envelope<OHLCV[]>> {
    const body = await this.get(`/v1/ohlcv/${normalizeExchange(exchange)}/${normalizeSymbol(symbol)}`, rangeQuery(range));
    return isRecord(body) ? (body as unknown as Envelope<OHLCV[]>) : { data: [] };
  }

  /** Every symbol's bhavcopy line for one trading date on one exchange. */
  async snapshot(exchange: string, date: string): Promise<SnapshotRow[]> {
    const body = await this.get(`/v1/snapshot/${normalizeExchange(exchange)}`, { date: validateDate(date, "date") });
    return envelopeData<SnapshotRow>(body);
  }

  /** All corporate actions ever recorded for one symbol. */
  async actions(symbol: string): Promise<Action[]> {
    const body = await this.get(`/v1/actions/${normalizeSymbol(symbol)}`);
    return envelopeData<Action>(body);
  }

  // ---- free key ------------------------------------------------------

  /** Back-adjusted prices, continuous through splits, bonuses and dividends. Needs a free key. */
  async adjusted(symbol: string, exchange: string, range: DateRange = {}): Promise<AdjustedRow[]> {
    const body = await this.get(`/v1/adjusted/${normalizeExchange(exchange)}/${normalizeSymbol(symbol)}`, rangeQuery(range));
    return envelopeData<AdjustedRow>(body);
  }

  /** Delivery quantity and % per day. NSE since 2010-01-04, BSE since 2024-07-08. Dates outside coverage return no rows. Needs a free key. */
  async delivery(symbol: string, exchange = "nse", range: DateRange = {}): Promise<DeliveryRow[]> {
    const body = await this.get(`/v1/delivery/${normalizeExchange(exchange)}/${normalizeSymbol(symbol)}`, rangeQuery(range));
    return envelopeData<DeliveryRow>(body);
  }

  /** Symbol history by `symbol` or `isin`. Needs a free key. */
  async symbols(exchange: string, by: { symbol?: string; isin?: string }): Promise<SymbolInterval[]> {
    if (by.symbol === undefined && by.isin === undefined) throw new ValidationError("pass { symbol } or { isin }");
    const query: Query = {};
    if (by.symbol !== undefined) query.symbol = normalizeSymbol(by.symbol);
    if (by.isin !== undefined) query.isin = by.isin.trim().toUpperCase();
    const body = await this.get(`/v1/symbols/${normalizeExchange(exchange)}`, query);
    return envelopeData<SymbolInterval>(body);
  }

  /** Account, keys and today's usage for the calling key. */
  async me(): Promise<Me> {
    const body = await this.get("/v1/me");
    return (isRecord(body) ? body : {}) as unknown as Me;
  }

  // ---- retail --------------------------------------------------------

  /** Per-day derived metrics on adjusted close. Needs a Retail or Quant key. */
  async metrics(symbol: string, exchange: string, range: DateRange = {}): Promise<MetricsRow[]> {
    const body = await this.get(`/v1/metrics/${normalizeExchange(exchange)}/${normalizeSymbol(symbol)}`, rangeQuery(range));
    return envelopeData<MetricsRow>(body);
  }

  /**
   * Point-in-time liquidity universe at the latest monthly rebalance on or
   * before `asOf` (default today). Needs a Retail or Quant key.
   */
  async universe(name: UniverseName = "liquid500", exchange = "nse", asOf?: string): Promise<UniverseMember[]> {
    const n = String(name).trim().toLowerCase();
    if (n !== "liquid100" && n !== "liquid250" && n !== "liquid500") {
      throw new ValidationError("name must be liquid100, liquid250 or liquid500");
    }
    const query: Query = { exchange: normalizeExchange(exchange) };
    if (asOf !== undefined) query.as_of = validateDate(asOf, "asOf");
    const body = await this.get(`/v1/universe/${n}`, query);
    return envelopeData<UniverseMember>(body);
  }

  /** OHLCV for up to 50 symbols in one request, keyed by symbol. Needs a Retail or Quant key. */
  async batch(symbols: Iterable<string>, exchange = "nse", range: DateRange = {}): Promise<Record<string, OHLCV[]>> {
    const syms = Array.from(symbols, normalizeSymbol);
    if (syms.length === 0) throw new ValidationError("symbols must not be empty");
    if (syms.length > 50) throw new ValidationError("at most 50 symbols per batch");
    const query: Query = { ...rangeQuery(range), symbols: syms.join(","), exchange: normalizeExchange(exchange) };
    const body = await this.get("/v1/batch", query);
    const data = isRecord(body) ? body.data : undefined;
    return isRecord(data) ? (data as Record<string, OHLCV[]>) : {};
  }

  /** Resolve free text to symbols, best match first. Needs a Retail or Quant key. */
  async resolve(q: string, opts: { exchange?: string; limit?: number } = {}): Promise<ResolveHit[]> {
    const text = q.trim();
    if (text.length < 2 || text.length > 80) throw new ValidationError("q must be 2 to 80 characters");
    const limit = opts.limit ?? 5;
    if (!Number.isInteger(limit) || limit < 1 || limit > 25) throw new ValidationError("limit must be an integer from 1 to 25");
    const ex = opts.exchange === undefined || opts.exchange.toLowerCase() === "both" ? "both" : normalizeExchange(opts.exchange);
    const body = await this.get("/v1/resolve", { q: text, exchange: ex, limit });
    return envelopeData<ResolveHit>(body);
  }

  /**
   * Screen the whole market on one trading day by derived metrics. Needs a
   * Retail or Quant key. Use `screenerEnvelope` for `meta.total` and the day used.
   */
  async screener(opts: ScreenerOptions = {}): Promise<ScreenerRow[]> {
    const body = await this.get("/v1/screener", screenerQuery(opts));
    const rows = envelopeData<ScreenerRow>(body);
    const total = isRecord(body) && isRecord(body.meta) ? body.meta.total : undefined;
    if (typeof total === "number" && total > rows.length && !opts.offset && (opts.limit === undefined || opts.limit === 500)) {
      this.warn(`tejhq: screener() returned ${rows.length} rows but ${total} match. Pass limit (max 500), and offset for the next page.`);
    }
    return rows;
  }

  /** `screener` with the `meta` block: `date` used, `total` matches before paging. */
  async screenerEnvelope(opts: ScreenerOptions = {}): Promise<Envelope<ScreenerRow[]> & { meta?: ScreenerMeta }> {
    const body = await this.get("/v1/screener", screenerQuery(opts));
    return isRecord(body) ? (body as unknown as Envelope<ScreenerRow[]> & { meta?: ScreenerMeta }) : { data: [] };
  }

  // ---- F&O (Retail and Quant) ----------------------------------------

  /**
   * NSE option chain for one expiry on one day. Needs a Retail or Quant key.
   * Defaults to the latest F&O day on or before `date` and the nearest
   * option expiry. Use `foChainEnvelope` for the resolved date, expiry and underlying.
   */
  async foChain(symbol: string, opts: { date?: string; expiry?: string } = {}): Promise<FORow[]> {
    return (await this.foChainEnvelope(symbol, opts)).data;
  }

  /** `foChain` with `meta`: date, expiry and underlying actually used. */
  async foChainEnvelope(symbol: string, opts: { date?: string; expiry?: string } = {}): Promise<Envelope<FORow[]> & { meta?: FOChainMeta }> {
    const query: Query = {};
    if (opts.date !== undefined) query.date = validateDate(opts.date, "date");
    if (opts.expiry !== undefined) query.expiry = validateDate(opts.expiry, "expiry");
    const body = await this.get(`/v1/fo/chain/${normalizeSymbol(symbol)}`, query);
    return isRecord(body) ? (body as unknown as Envelope<FORow[]> & { meta?: FOChainMeta }) : { data: [] };
  }

  /** Expiries traded for `symbol` on a day, per instrument. Retail or Quant. */
  async foExpiries(symbol: string, date?: string): Promise<FOExpiry[]> {
    const query: Query = date === undefined ? {} : { date: validateDate(date, "date") };
    const body = await this.get(`/v1/fo/expiries/${normalizeSymbol(symbol)}`, query);
    return envelopeData<FOExpiry>(body);
  }

  /** Every futures expiry of `symbol` per day. Same range semantics as `ohlcv`. Retail or Quant. */
  async foFutures(symbol: string, range: DateRange = {}): Promise<FORow[]> {
    const body = await this.get(`/v1/fo/futures/${normalizeSymbol(symbol)}`, rangeQuery(range));
    return envelopeData<FORow>(body);
  }

  /**
   * One contract's daily history. Retail or Quant. With `strike` and
   * `optionType` it is that option; without both, the future for `expiry`.
   * `to` defaults to the expiry, `from` to six months before `to`.
   */
  async foContract(symbol: string, expiry: string, opts: FOContractOptions = {}): Promise<FORow[]> {
    const query: Query = { expiry: validateDate(expiry, "expiry") };
    if ((opts.strike === undefined) !== (opts.optionType === undefined)) {
      throw new ValidationError("pass strike and optionType together, or neither for the future");
    }
    if (opts.strike !== undefined && opts.optionType !== undefined) {
      if (!(opts.strike > 0)) throw new ValidationError("strike must be positive");
      const ot = String(opts.optionType).trim().toUpperCase();
      if (!["CE", "PE", "CA", "PA"].includes(ot)) throw new ValidationError("optionType must be CE or PE (CA, PA before 2011)");
      query.strike = opts.strike;
      query.option_type = ot;
    }
    Object.assign(query, rangeQuery(opts));
    const body = await this.get(`/v1/fo/contract/${normalizeSymbol(symbol)}`, query);
    return envelopeData<FORow>(body);
  }

  /** Daily F&O stats per expiry: PCR, max pain, buildup, basis, rollover. Same range semantics as `ohlcv`. Retail or Quant. */
  async foStats(symbol: string, opts: FOStatsOptions = {}): Promise<FOStatsRow[]> {
    const query = rangeQuery(opts);
    if (opts.expiry !== undefined) query.expiry = validateDate(opts.expiry, "expiry");
    const body = await this.get(`/v1/fo/stats/${normalizeSymbol(symbol)}`, query);
    return envelopeData<FOStatsRow>(body);
  }

  // ---- unusual activity (Retail and Quant) ---------------------------

  /**
   * NSE stocks far outside their own normal on one day, strongest first.
   * Defaults to the latest day. Use `unusualEnvelope` for the resolved date.
   */
  async unusual(opts: UnusualOptions = {}): Promise<UnusualRow[]> {
    return (await this.unusualEnvelope(opts)).data;
  }

  /** `unusual` with `meta`: date actually used and count. */
  async unusualEnvelope(opts: UnusualOptions = {}): Promise<Envelope<UnusualRow[]> & { meta?: UnusualMeta }> {
    const ex = unusualExchange(opts.exchange);
    const query: Query = {};
    if (opts.date !== undefined) query.date = validateDate(opts.date, "date");
    unusualSignal(opts.signal, query);
    const body = await this.get(`/v1/unusual/${ex}`, query);
    return isRecord(body) ? (body as unknown as Envelope<UnusualRow[]> & { meta?: UnusualMeta }) : { data: [] };
  }

  // ---- bulk parquet downloads (Retail and Quant) --------------------

  /** Datasets you can download whole, with exchanges and first years. Retail or Quant. */
  async bulkDatasets(): Promise<BulkDataset[]> {
    return envelopeData<BulkDataset>(await this.get("/v1/bulk"));
  }

  /**
   * A 15-minute link to one whole parquet file, up to the latest session. Retail or Quant.
   * Sets split by year need `year`. The link needs no key. One call.
   */
  async bulkLink(name: string, opts: BulkOptions = {}): Promise<BulkLink> {
    const body = await this.get(`/v1/bulk/${bulkName(name)}`, bulkQuery(opts));
    if (!isRecord(body) || !isRecord(body.data)) throw new ServerError("unexpected bulk response shape");
    const meta: Record<string, unknown> = isRecord(body.meta) ? { ...body.meta } : {};
    delete meta.note;
    delete meta.terms;
    return { ...meta, ...body.data } as unknown as BulkLink;
  }

  /**
   * Fetch one whole parquet file. Resolves to the streaming `Response` once
   * headers arrive; read `arrayBuffer()` or `body`. Sends no key. Reading
   * fails with `NetworkError` when the file is cut short. To save to disk use
   * `download`, which never leaves a partial file behind.
   */
  async bulkFetch(name: string, opts: BulkOptions = {}): Promise<Response> {
    const link = await this.bulkLink(name, opts);
    const res = await fetchLink(this.fetchImpl, link.url);
    if (!res.ok) raiseForStatus(res.status, parseBody(await res.text(), res.status, undefined), undefined, res.headers);
    return checkedResponse(res, link.bytes);
  }

  /**
   * Save one whole parquet file and return its path. Node, Bun and Deno.
   * Writes to a `.part` file beside it and renames only when every byte
   * arrived, so an existing file survives a failed download. A retry asks for
   * a new link, one more call, if the old one expired. Retail or Quant.
   */
  async download(name: string, opts: DownloadOptions = {}): Promise<string> {
    const fs = await nodeFs();
    const link = await this.bulkLink(name, opts);
    const dataset = link.dataset ?? bulkName(name);
    const file = link.file ?? `${dataset}.parquet`;
    const path = await destPath(fs, opts.dest, file.startsWith(dataset) ? file : `${dataset}_${file}`);
    await downloadFile(fs, link, path, {
      fetch: this.fetchImpl,
      maxRetries: this.maxRetries,
      sleep: this.sleep,
      refresh: () => this.bulkLink(name, opts),
    });
    return path;
  }

  /** One stock's unusual days over a range, back to 2010. Retail or Quant. */
  async unusualHistory(symbol: string, opts: UnusualHistoryOptions = {}): Promise<UnusualRow[]> {
    const ex = unusualExchange(opts.exchange);
    const query = rangeQuery(opts);
    unusualSignal(opts.signal, query);
    const body = await this.get(`/v1/unusual/${ex}/${normalizeSymbol(symbol)}`, query);
    return envelopeData<UnusualRow>(body);
  }

  // ---- shareholding (Retail and Quant) -------------------------------

  /**
   * NSE shareholding pattern summaries since December 2015, by symbol then
   * `period_end`. `from` and `to` match `period_end`. With `symbol` or `isin`
   * the default is all history; without, at most 184 days. Retail or Quant.
   */
  async shareholding(opts: ShareholdingOptions = {}): Promise<Shareholding[]> {
    const query = { ...shareholdingQuery(opts), ...rangeQuery(opts) };
    return this.rows("shareholding", await this.get("/v1/shareholding", query), opts, PAGE_ADVICE);
  }

  /** `shareholding` with `meta`, including `truncated`. */
  async shareholdingEnvelope(opts: ShareholdingOptions = {}): Promise<Envelope<Shareholding[]> & { meta?: ListMeta }> {
    return this.listEnvelope("/v1/shareholding", { ...shareholdingQuery(opts), ...rangeQuery(opts) });
  }

  /**
   * Newest `period_end` per symbol. With `asOf` only filings submitted on or
   * before it count. Retail or Quant.
   */
  async shareholdingLatest(opts: ShareholdingLatestOptions = {}): Promise<Shareholding[]> {
    const body = await this.get("/v1/shareholding/latest", shareholdingLatestQuery(opts));
    return this.rows("shareholdingLatest", body, opts, PAGE_ADVICE);
  }

  /** `shareholdingLatest` with `meta`, including `truncated`. */
  async shareholdingLatestEnvelope(opts: ShareholdingLatestOptions = {}): Promise<Envelope<Shareholding[]> & { meta?: ListMeta }> {
    return this.listEnvelope("/v1/shareholding/latest", shareholdingLatestQuery(opts));
  }

  // ---- quarterly results (free key, more on Retail and Quant) --------

  /**
   * Results one company filed with NSE, newest period first. Needs a free
   * key and exactly one of `symbol` or `isin`. A Free key gets the latest
   * reported period per nature, Retail the last 4 period ends, Quant
   * everything. `asOf` and `revisions` need Quant. Values are as filed;
   * `flags` marks suspicious ones, nothing is corrected. Use
   * `resultsEnvelope` to see whether the plan cut rows.
   */
  async results(opts: ResultsOptions): Promise<QuarterlyResult[]> {
    return this.rows("results", await this.resultsEnvelope(opts), opts, PAGE_ADVICE);
  }

  /**
   * `results` with `meta`: `plan`, `history` and `truncated`, plus `clipped`,
   * `hint` and `upgrade_url` when older rows exist outside the plan.
   */
  async resultsEnvelope(opts: ResultsOptions): Promise<Envelope<QuarterlyResult[]> & { meta?: ResultsMeta }> {
    if (opts.symbol === undefined && opts.isin === undefined) {
      throw new ValidationError("pass { symbol } or { isin }; resultsLatest covers the whole market");
    }
    const query: Query = { ...resultsQuery(opts), ...rangeQuery(opts) };
    if (opts.period !== undefined) {
      const p = String(opts.period).trim().toLowerCase();
      if (p !== "reporting" && p !== "ytd" && p !== "all") throw new ValidationError("period must be reporting, ytd or all");
      query.period = p;
    }
    if (opts.revisions) query.revisions = "true";
    const body = await this.get("/v1/results", query);
    return isRecord(body) ? (body as unknown as Envelope<QuarterlyResult[]> & { meta?: ResultsMeta }) : { data: [] };
  }

  /**
   * Newest reporting period per company and nature, by symbol. Needs a free
   * key. A Free key must pass `symbol` or `isin`; without either it covers
   * the whole market, on Retail or Quant. `asOf` needs Quant. Values are as
   * filed; `flags` marks suspicious ones, nothing is corrected.
   */
  async resultsLatest(opts: ResultsLatestOptions = {}): Promise<QuarterlyResult[]> {
    return this.rows("resultsLatest", await this.resultsLatestEnvelope(opts), opts, PAGE_ADVICE);
  }

  /**
   * `resultsLatest` with `meta`, same keys as `resultsEnvelope`. To page the
   * whole market, raise `offset` by the rows received while `meta.truncated`.
   */
  async resultsLatestEnvelope(opts: ResultsLatestOptions = {}): Promise<Envelope<QuarterlyResult[]> & { meta?: ResultsMeta }> {
    const body = await this.get("/v1/results/latest", resultsQuery(opts));
    return isRecord(body) ? (body as unknown as Envelope<QuarterlyResult[]> & { meta?: ResultsMeta }) : { data: [] };
  }

  // ---- disclosures (Retail and Quant) --------------------------------

  /**
   * NSE bulk and block deals since 2010, newest first. Pass `symbol`, or
   * `date`, or `from` and `to`. Without `symbol` the range is at most 366
   * days; with it and no dates, the last 90 days. Retail or Quant.
   */
  async deals(opts: DealsOptions): Promise<Deal[]> {
    return this.rows("deals", await this.get("/v1/deals", dealsQuery(opts)), opts, EVENT_ADVICE);
  }

  /** `deals` with `meta`, including `truncated`. */
  async dealsEnvelope(opts: DealsOptions): Promise<Envelope<Deal[]> & { meta?: ListMeta }> {
    return this.listEnvelope("/v1/deals", dealsQuery(opts));
  }

  /**
   * SEBI PIT Regulation 7 insider trades since December 2015, newest
   * broadcast first. `from` and `to` match `broadcast_at`. With `symbol` the
   * default is the last 90 days; without, the last 7 and at most 31. Retail or Quant.
   */
  async insiderTrades(opts: InsiderOptions = {}): Promise<InsiderTrade[]> {
    return this.rows("insiderTrades", await this.get("/v1/insider", insiderQuery(opts)), opts, EVENT_ADVICE);
  }

  /** `insiderTrades` with `meta`, including `truncated`. */
  async insiderTradesEnvelope(opts: InsiderOptions = {}): Promise<Envelope<InsiderTrade[]> & { meta?: ListMeta }> {
    return this.listEnvelope("/v1/insider", insiderQuery(opts));
  }

  /** SAST Regulation 29 disclosures since December 2015. Same range rules as `insiderTrades`. Retail or Quant. */
  async sast(opts: SastOptions = {}): Promise<SastDisclosure[]> {
    return this.rows("sast", await this.get("/v1/sast", eventQuery(opts)), opts, EVENT_ADVICE);
  }

  /** `sast` with `meta`, including `truncated`. */
  async sastEnvelope(opts: SastOptions = {}): Promise<Envelope<SastDisclosure[]> & { meta?: ListMeta }> {
    return this.listEnvelope("/v1/sast", eventQuery(opts));
  }

  /** SAST Regulation 31 promoter pledge events since 2014. Same range rules as `insiderTrades`. Retail or Quant. */
  async pledges(opts: PledgesOptions = {}): Promise<PledgeEvent[]> {
    return this.rows("pledges", await this.get("/v1/pledges", eventQuery(opts)), opts, EVENT_ADVICE);
  }

  /** `pledges` with `meta`, including `truncated`. */
  async pledgesEnvelope(opts: PledgesOptions = {}): Promise<Envelope<PledgeEvent[]> & { meta?: ListMeta }> {
    return this.listEnvelope("/v1/pledges", eventQuery(opts));
  }

  // ---- index membership (Retail and Quant) ---------------------------

  /** NSE indices with membership history: size today, `history_from`, validation totals. Retail or Quant. */
  async indices(): Promise<IndexSummary[]> {
    return envelopeData<IndexSummary>(await this.get("/v1/index"));
  }

  /**
   * Members of one index on `date` (default today). `name` in any case, with
   * spaces, hyphens or underscores: `NIFTY 50`, `nifty-next-50`, `banknifty`. Retail or Quant.
   */
  async indexMembers(name: string, opts: { date?: string } = {}): Promise<IndexMember[]> {
    const query: Query = {};
    if (opts.date !== undefined) query.date = validateDate(opts.date, "date");
    return envelopeData<IndexMember>(await this.get(`/v1/index/${indexSlug(name)}`, query));
  }

  /**
   * Inclusions and exclusions of one index effective between `from` (default
   * 365 days before `to`) and `to` (default today), newest first. Retail or Quant.
   */
  async indexChanges(name: string, opts: IndexChangesOptions = {}): Promise<IndexChange[]> {
    const body = await this.get(`/v1/index/${indexSlug(name)}/changes`, indexChangesQuery(opts));
    return this.rows("indexChanges", body, opts, EVENT_ADVICE);
  }

  /** `indexChanges` with `meta`, including `truncated`. */
  async indexChangesEnvelope(name: string, opts: IndexChangesOptions = {}): Promise<Envelope<IndexChange[]> & { meta?: ListMeta }> {
    return this.listEnvelope(`/v1/index/${indexSlug(name)}/changes`, indexChangesQuery(opts));
  }

  /** Every index a stock was in, and when, by `symbol` (former ones work) or `isin`. Retail or Quant. */
  async indexMembership(opts: IndexMembershipOptions): Promise<IndexSpan[]> {
    const body = await this.get("/v1/index/membership", indexMembershipQuery(opts));
    return this.rows("indexMembership", body, opts, "Raise limit (max 2000).");
  }

  /** `indexMembership` with `meta`, including `truncated`. */
  async indexMembershipEnvelope(opts: IndexMembershipOptions): Promise<Envelope<IndexSpan[]> & { meta?: ListMeta }> {
    return this.listEnvelope("/v1/index/membership", indexMembershipQuery(opts));
  }
}

const PAGE_ADVICE = "Pass limit: 2000 and raise offset by the rows received.";
const EVENT_ADVICE = "Raise limit (max 2000) or split the range with from and to.";

function warnOnce(): (message: string) => void {
  const seen = new Set<string>();
  return (message) => {
    if (seen.has(message)) return;
    seen.add(message);
    console.warn(message);
  };
}

function dealsQuery(o: DealsOptions): Query {
  if (o.symbol === undefined && o.date === undefined && o.from === undefined && o.to === undefined) {
    throw new ValidationError("pass symbol, or date, or from and to");
  }
  const q = eventQuery(o);
  if (o.type !== undefined) {
    const t = String(o.type).trim().toLowerCase();
    if (t !== "bulk" && t !== "block") throw new ValidationError("type must be bulk or block");
    q.type = t;
  }
  eventSide(o.side, q);
  eventText(o.client, "client", q);
  if (o.excludeProp !== undefined) q.exclude_prop = o.excludeProp ? "true" : "false";
  return q;
}

function insiderQuery(o: InsiderOptions): Query {
  const q = eventQuery(o);
  eventText(o.category, "category", q);
  eventSide(o.side, q);
  eventText(o.mode, "mode", q);
  return q;
}

function shareholdingLatestQuery(o: ShareholdingLatestOptions): Query {
  const q = shareholdingQuery(o);
  if (o.asOf !== undefined) q.as_of = validateDate(o.asOf, "asOf");
  return q;
}

function indexChangesQuery(o: IndexChangesOptions): Query {
  const q = rangeQuery(o);
  eventLimit(o.limit, q);
  return q;
}

function indexMembershipQuery(o: IndexMembershipOptions): Query {
  if (o.symbol !== undefined && o.isin !== undefined) throw new ValidationError("pass symbol or isin, not both");
  if (o.symbol === undefined && o.isin === undefined) throw new ValidationError("pass { symbol } or { isin }");
  const q: Query = {};
  if (o.symbol !== undefined) q.symbol = normalizeSymbol(o.symbol);
  if (o.isin !== undefined) q.isin = validIsin(o.isin);
  eventLimit(o.limit, q);
  return q;
}

function eventQuery(o: SastOptions): Query {
  const q: Query = {};
  if (o.symbol !== undefined) q.symbol = normalizeSymbol(o.symbol);
  if (o.date !== undefined) {
    if (o.from !== undefined || o.to !== undefined) throw new ValidationError("pass date, or from and to, not both");
    q.date = validateDate(o.date, "date");
  }
  Object.assign(q, rangeQuery(o));
  eventLimit(o.limit, q);
  return q;
}

function eventLimit(limit: number | undefined, q: Query): void {
  if (limit === undefined) return;
  if (!Number.isInteger(limit) || limit < 1 || limit > 2000) throw new ValidationError("limit must be an integer from 1 to 2000");
  q.limit = limit;
}

function eventSide(side: string | undefined, q: Query): void {
  if (side === undefined) return;
  const s = String(side).trim().toLowerCase();
  if (s !== "buy" && s !== "sell") throw new ValidationError("side must be buy or sell");
  q.side = s;
}

function eventText(value: string | undefined, field: string, q: Query): void {
  if (value === undefined) return;
  const v = String(value).trim().split(/\s+/).join(" ");
  if (!/^[A-Za-z0-9 .,&()'/-]{1,60}$/.test(v)) {
    throw new ValidationError(`${field} must be 1 to 60 letters, digits, spaces or . , & ( ) ' / -`);
  }
  q[field] = v;
}

function indexSlug(name: string): string {
  const n = typeof name === "string" ? name.trim() : "";
  if (!/^[A-Za-z0-9 _-]{1,60}$/.test(n)) throw new ValidationError(`index name must be like 'nifty-50', got ${JSON.stringify(name)}`);
  return n.toLowerCase().replace(/[\s_]+/g, "-");
}

function validIsin(isin: string): string {
  const v = String(isin).trim().toUpperCase();
  if (!/^[A-Z0-9]{12}$/.test(v)) throw new ValidationError(`isin must be 12 letters or digits, got ${JSON.stringify(isin)}`);
  return v;
}

function shareholdingQuery(o: ShareholdingLatestOptions): Query {
  if (o.symbol !== undefined && o.isin !== undefined) throw new ValidationError("pass symbol or isin, not both");
  const q: Query = {};
  if (o.symbol !== undefined) q.symbol = normalizeSymbol(o.symbol);
  if (o.isin !== undefined) q.isin = validIsin(o.isin);
  if (o.quarterEndOnly !== undefined) q.quarter_end_only = o.quarterEndOnly ? "true" : "false";
  pageQuery(o, q);
  return q;
}

function pageQuery(o: { limit?: number; offset?: number }, q: Query): void {
  eventLimit(o.limit, q);
  if (o.offset !== undefined) {
    if (!Number.isInteger(o.offset) || o.offset < 0 || o.offset > 100000) throw new ValidationError("offset must be an integer from 0 to 100000");
    q.offset = o.offset;
  }
}

function resultsQuery(o: ResultsLatestOptions): Query {
  if (o.symbol !== undefined && o.isin !== undefined) throw new ValidationError("pass symbol or isin, not both");
  const q: Query = {};
  if (o.symbol !== undefined) q.symbol = normalizeSymbol(o.symbol);
  if (o.isin !== undefined) q.isin = validIsin(o.isin);
  if (o.nature !== undefined) {
    const n = String(o.nature).trim().toLowerCase();
    if (n !== "consolidated" && n !== "standalone") throw new ValidationError("nature must be consolidated or standalone");
    q.nature = n;
  }
  if (o.asOf !== undefined) q.as_of = validateDate(o.asOf, "asOf");
  pageQuery(o, q);
  return q;
}

function bulkName(name: string): string {
  const n = typeof name === "string" ? name.trim().toLowerCase() : "";
  if (!/^[a-z_]{2,40}$/.test(n)) throw new ValidationError(`dataset name must be like 'prices_adjusted', got ${JSON.stringify(name)}`);
  return n;
}

function bulkQuery(o: BulkOptions): Query {
  const q: Query = {};
  if (o.exchange !== undefined) q.exchange = String(o.exchange).trim().toLowerCase();
  if (o.year !== undefined) {
    if (!Number.isInteger(o.year)) throw new ValidationError(`year must be an integer, got ${JSON.stringify(o.year)}`);
    q.year = o.year;
  }
  return q;
}

const UNUSUAL_SIGNALS = ["volume", "move", "gap", "delivery", "fut_oi", "high_52w", "low_52w"];

function unusualExchange(exchange: string | undefined): string {
  const ex = (exchange ?? "nse").trim().toLowerCase();
  if (ex !== "nse") throw new ValidationError("unusual activity is NSE only");
  return ex;
}

function unusualSignal(signal: string | undefined, query: Query): void {
  if (signal === undefined) return;
  const s = String(signal).trim().toLowerCase();
  if (!UNUSUAL_SIGNALS.includes(s)) throw new ValidationError(`signal must be one of ${UNUSUAL_SIGNALS.join(", ")}`);
  query.signal = s;
}

const SCREENER_COLUMNS = new Set([
  "adj_close",
  "ret_1d", "ret_5d", "ret_21d", "ret_63d", "ret_126d", "ret_252d", "ret_ytd",
  "high_52w", "low_52w", "pct_off_52w_high", "pct_off_52w_low",
  "avg_vol_20d", "avg_vol_60d", "avg_turnover_20d",
]);
const SCREENER_OPS = new Set(["gt", "gte", "lt", "lte"]);

function screenerQuery(o: ScreenerOptions): Query {
  const q: Query = { exchange: normalizeExchange(o.exchange ?? "nse") };
  if (o.date !== undefined) q.date = validateDate(o.date, "date");
  if (o.universe !== undefined) {
    const u = String(o.universe).trim().toLowerCase();
    if (u !== "liquid100" && u !== "liquid250" && u !== "liquid500") {
      throw new ValidationError("universe must be liquid100, liquid250 or liquid500");
    }
    q.universe = u;
  }
  const entries = Object.entries(o.filters ?? {});
  if (entries.length > 10) throw new ValidationError("at most 10 filters per screen");
  for (const [key, value] of entries) {
    if (value === undefined) continue;
    const dot = key.indexOf(".");
    const col = dot < 0 ? key : key.slice(0, dot).trim().toLowerCase();
    const op = dot < 0 ? "" : key.slice(dot + 1).trim().toLowerCase();
    if (!SCREENER_COLUMNS.has(col) || !SCREENER_OPS.has(op)) {
      throw new ValidationError(`filter ${JSON.stringify(key)} must be '<column>.<op>' with op in gt, gte, lt, lte`);
    }
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new ValidationError(`filter ${JSON.stringify(key)} value must be a finite number`);
    }
    q[`${col}.${op}`] = value;
  }
  if (o.sort !== undefined) {
    const s = String(o.sort).trim().toLowerCase();
    if (s !== "symbol" && !SCREENER_COLUMNS.has(s)) throw new ValidationError("sort must be 'symbol' or a metrics column");
    q.sort = s;
  }
  if (o.order !== undefined) {
    if (o.order !== "asc" && o.order !== "desc") throw new ValidationError("order must be 'asc' or 'desc'");
    q.order = o.order;
  }
  if (o.limit !== undefined) {
    if (!Number.isInteger(o.limit) || o.limit < 1 || o.limit > 500) throw new ValidationError("limit must be an integer from 1 to 500");
    q.limit = o.limit;
  }
  if (o.offset !== undefined) {
    if (!Number.isInteger(o.offset) || o.offset < 0) throw new ValidationError("offset must be an integer, 0 or more");
    q.offset = o.offset;
  }
  return q;
}

function rangeQuery(range: DateRange): Query {
  const q: Query = {};
  if (range.from !== undefined) q.from = validateDate(range.from, "from");
  if (range.to !== undefined) q.to = validateDate(range.to, "to");
  return q;
}
