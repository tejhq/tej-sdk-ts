/**
 * Row shapes for tej-api responses. Field names are the API's snake_case
 * names, unchanged, so a row can be passed to a dataframe library or logged
 * without a mapping step. Dates are `YYYY-MM-DD` strings.
 */

export type Exchange = "nse" | "bse" | "NSE" | "BSE";
export type UniverseName = "liquid100" | "liquid250" | "liquid500";

export interface DateRange {
  /** Inclusive start, `YYYY-MM-DD`. Server default: `to` minus 90 days. */
  from?: string;
  /** Inclusive end, `YYYY-MM-DD`. Server default: today (UTC). */
  to?: string;
}

export interface OHLCV {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  last: number;
  prev_close: number;
  volume: number;
  turnover: number;
  trades: number;
}

export interface SnapshotRow {
  symbol: string;
  series: string;
  isin: string;
  name: string;
  open: number;
  high: number;
  low: number;
  close: number;
  last: number;
  prev_close: number;
  volume: number;
  turnover: number;
  trades: number;
}

export type ActionType =
  | "dividend"
  | "split"
  | "bonus"
  | "rights"
  | "buyback"
  | "demerger"
  | "merger"
  | "agm"
  | "other";

export interface Action {
  exchange: string;
  symbol: string;
  isin: string;
  company: string;
  ex_date: string;
  record_date?: string;
  type: ActionType | string;
  ratio_num?: number;
  ratio_den?: number;
  cash_amount?: number;
  face_value_from?: number;
  face_value_to?: number;
  raw_subject: string;
}

export interface AdjustedRow {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  turnover: number;
  adj_factor_cumulative: number;
  adj_close: number;
}

export interface DeliveryRow {
  date: string;
  volume: number;
  delivery_qty: number;
  delivery_pct: number;
}

export interface SymbolInterval {
  isin: string;
  symbol: string;
  valid_from: string;
  valid_to: string;
  trading_days: number;
}

/** Rolling fields are `null` until a full window of history exists. */
export interface MetricsRow {
  date: string;
  isin: string;
  adj_close: number;
  ret_1d: number | null;
  ret_5d: number | null;
  ret_21d: number | null;
  ret_63d: number | null;
  ret_126d: number | null;
  ret_252d: number | null;
  ret_ytd: number | null;
  high_52w: number | null;
  low_52w: number | null;
  pct_off_52w_high: number | null;
  pct_off_52w_low: number | null;
  avg_vol_20d: number | null;
  avg_vol_60d: number | null;
  avg_turnover_20d: number | null;
}

/** One instrument on one day with its metrics, from `/v1/screener`. */
export interface ScreenerRow extends MetricsRow {
  symbol: string;
}

export type ScreenerColumn =
  | "adj_close"
  | "ret_1d" | "ret_5d" | "ret_21d" | "ret_63d" | "ret_126d" | "ret_252d" | "ret_ytd"
  | "high_52w" | "low_52w" | "pct_off_52w_high" | "pct_off_52w_low"
  | "avg_vol_20d" | "avg_vol_60d" | "avg_turnover_20d";

export type ScreenerOp = "gt" | "gte" | "lt" | "lte";

export interface ScreenerOptions {
  /** `nse` (default) or `bse`. */
  exchange?: string;
  /** Trading day, `YYYY-MM-DD`. Defaults to today; snaps back to the latest trading day on or before it. */
  date?: string;
  /** Restrict to the point-in-time liquidN membership in force on that day. */
  universe?: UniverseName;
  /** `{ "ret_21d.gt": 0.05, "pct_off_52w_high.gte": -0.05 }`. At most ten, all ANDed. */
  filters?: Partial<Record<`${ScreenerColumn}.${ScreenerOp}`, number>>;
  /** A metrics column or `symbol`. Numeric sorts default to `desc`, nulls last. */
  sort?: ScreenerColumn | "symbol";
  order?: "asc" | "desc";
  /** 1 to 500, default 50. */
  limit?: number;
  offset?: number;
}

export interface ScreenerMeta {
  exchange: string;
  /** Trading day actually used. */
  date: string;
  /** Date requested. */
  as_of: string;
  universe: string;
  filters: string[];
  sort: string;
  order: string;
  limit: number;
  offset: number;
  /** Rows in this page. */
  count: number;
  /** Matches before paging. */
  total: number;
}

export interface UniverseMember {
  rank: number;
  symbol: string;
  isin: string;
  name: string;
  avg_turnover_63d: number;
}

export type MatchedOn = "symbol" | "former_symbol" | "name" | "symbol_prefix" | "name_prefix" | "fuzzy";

export interface ResolveHit {
  exchange: string;
  symbol: string;
  isin: string;
  name: string;
  score: number;
  matched_on: MatchedOn | string;
  former_symbols?: string[];
}

export interface KeyInfo {
  id: string;
  prefix: string;
  tier: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface Me {
  email: string;
  tier: string;
  usage_today: { used: number; limit: number; per_minute: number };
  keys: KeyInfo[];
}

/** One F&O contract on one day. `strike`/`option_type` are null for futures; `underlying`/`lot_size` are null before 2024-07-08. */
export interface FORow {
  date: string;
  instrument: "FUTIDX" | "FUTSTK" | "OPTIDX" | "OPTSTK" | "FUTIVX";
  expiry: string;
  strike: number | null;
  option_type: "CE" | "PE" | "CA" | "PA" | null;
  open: number;
  high: number;
  low: number;
  close: number;
  settle_price: number;
  contracts: number;
  turnover: number;
  open_interest: number;
  oi_change: number;
  underlying: number | null;
  lot_size: number | null;
  /** Options that traded that day only. Black-76 on the same-expiry forward; annualised (0.14 = 14%). */
  iv: number | null;
  /** With respect to the forward. */
  delta: number | null;
  gamma: number | null;
  /** Price change per calendar day. */
  theta: number | null;
  /** Price change per volatility point. */
  vega: number | null;
}

export interface FOExpiry {
  expiry: string;
  instrument: string;
  contracts: number;
  open_interest: number;
  strikes: number;
}

export interface FOChainMeta {
  symbol: string;
  /** Trading day actually used. */
  date: string;
  /** Expiry actually used. */
  expiry: string;
  count: number;
  /** Underlying price, from 2024-07-08. */
  underlying?: number;
}

export interface FOContractOptions extends DateRange {
  /** With `optionType`, selects that option; without both, the future. */
  strike?: number;
  optionType?: "CE" | "PE" | "CA" | "PA";
}

export interface FOStatsRow {
  date: string;
  /** "index" or "stock". */
  kind: string;
  expiry: string;
  is_nearest: boolean;
  ce_oi: number | null;
  pe_oi: number | null;
  ce_oi_change: number | null;
  pe_oi_change: number | null;
  ce_contracts: number | null;
  pe_contracts: number | null;
  pcr_oi: number | null;
  pcr_volume: number | null;
  max_pain: number | null;
  strikes: number | null;
  fut_settle: number | null;
  fut_settle_change: number | null;
  fut_oi: number | null;
  fut_oi_change: number | null;
  fut_contracts: number | null;
  /** long_buildup, short_buildup, short_covering or long_unwinding. */
  buildup: string | null;
  underlying: number | null;
  basis: number | null;
  rollover_pct: number | null;
  /** IV at the strike nearest the forward (0.14 = 14%). */
  atm_iv: number | null;
  /** IV of the ~25-delta put minus the ~25-delta call. */
  iv_skew: number | null;
}

export interface FOStatsOptions extends DateRange {
  /** Only this expiry. */
  expiry?: string;
}

export type UnusualSignal = "volume" | "move" | "gap" | "delivery" | "fut_oi" | "high_52w" | "low_52w";

export interface UnusualRow {
  date: string;
  symbol: string;
  isin: string | null;
  signal: UnusualSignal;
  /** What happened: return, gap, volume multiple, delivery %, OI change % or close. */
  value: number | null;
  /** What is usual for this stock. */
  normal: number | null;
  /** Distance from normal in standard deviations. */
  z: number | null;
  close: number | null;
  ret_1d: number | null;
  volume_ratio: number | null;
  turnover: number | null;
}

export interface UnusualOptions {
  /** Trading day; defaults to the latest. */
  date?: string;
  signal?: UnusualSignal;
  exchange?: "nse" | "NSE";
}

export interface UnusualHistoryOptions extends DateRange {
  signal?: UnusualSignal;
  exchange?: "nse" | "NSE";
}

export interface UnusualMeta {
  exchange: string;
  /** Trading day actually used. */
  date?: string;
  count: number;
  signal?: string;
}

export interface BulkDataset {
  name: string;
  description: string;
  exchanges: string[];
  /** First year per exchange; absent for sets that are one file. */
  first_year?: Record<string, number>;
}

export interface BulkOptions {
  /** `nse` (default) or `bse`; `all` for corporate actions. */
  exchange?: string;
  /** Needed by sets split by year. */
  year?: number;
}

export interface DownloadOptions extends BulkOptions {
  /** File path, or a directory (existing, or ending in `/`). Default: `<dataset>_<file>` in the current directory. */
  dest?: string;
}

export interface BulkLink {
  /** Works for 15 minutes and needs no key. */
  url: string;
  expires_at: string;
  bytes: number;
  updated_at: string;
  format: "parquet";
  dataset: string;
  exchange: string;
  year?: number;
  /** File name on the server, e.g. `nse_2025.parquet`. */
  file: string;
}

export interface Shareholding {
  /** Current NSE symbol. */
  symbol: string;
  /** From TejHQ symbol history. */
  isin: string | null;
  /** ISIN as reported in the filing; can be a placeholder or an older ISIN. */
  isin_reported: string | null;
  company: string | null;
  /** Date the pattern is as of. */
  period_end: string;
  is_quarter_end: boolean;
  /** Exchange dissemination time, IST, e.g. `2026-07-14T18:02:11+05:30`. */
  broadcast_at: string | null;
  /** Filing date. Use this, not `period_end`, as the point-in-time date. */
  submitted_on: string | null;
  promoter_pct: number | null;
  public_pct: number | null;
  dr_pct: number | null;
  employee_trust_pct: number | null;
  /** The row holds a revised filing, whose values were not known on the original `submitted_on`. */
  is_revised: boolean;
  revised_on: string | null;
  revision_remark: string | null;
  record_id: string | null;
  xbrl_url: string | null;
  source: string | null;
}

interface ShareholdingQuery {
  /** NSE symbol, current or former. Not with `isin`. */
  symbol?: string;
  /** Matches the first nine characters of `isin`, or `isin_reported` exactly. */
  isin?: string;
  /** Only calendar quarter ends. */
  quarterEndOnly?: boolean;
  /** 1 to 2000, default 500. */
  limit?: number;
  /** 0 to 100000. */
  offset?: number;
}

export interface ShareholdingOptions extends ShareholdingQuery, DateRange {}

export interface ShareholdingLatestOptions extends ShareholdingQuery {
  /** Only filings submitted on or before this date. */
  asOf?: string;
}

export type ResultNature = "consolidated" | "standalone";
export type ResultPeriod = "reporting" | "ytd" | "all";
export type ResultFormat = "indas" | "bank" | "nbfc" | "nonindas";

/**
 * One period of one NSE results filing. Values are as filed and nothing is
 * corrected; `flags` marks suspicious ones. Amounts are full rupees, EPS and
 * face value rupees per share, ratios fractions (0.0111 is 1.11%).
 */
export interface QuarterlyResult {
  isin: string;
  isin_reported: string | null;
  symbol: string;
  company: string | null;
  nature: ResultNature;
  format: ResultFormat;
  period_start: string | null;
  period_end: string;
  period_months: number | null;
  is_reporting_period: boolean;
  audited: boolean | null;
  /** Exchange dissemination time, IST. Use this, not `period_end`, as the point-in-time date. */
  broadcast_at: string | null;
  is_revision: boolean;
  revenue_from_operations: number | null;
  other_income: number | null;
  total_income: number | null;
  total_expenses: number | null;
  finance_costs: number | null;
  depreciation: number | null;
  exceptional_items: number | null;
  profit_before_tax: number | null;
  tax_expense: number | null;
  profit_after_tax: number | null;
  /** Null when `flags` has `owners_pat_zero`. */
  pat_attributable_to_owners: number | null;
  basic_eps: number | null;
  diluted_eps: number | null;
  paid_up_equity_capital: number | null;
  face_value: number | null;
  /** Banks report this instead of `revenue_from_operations`. */
  interest_earned: number | null;
  interest_expended: number | null;
  operating_profit_before_provisions: number | null;
  provisions: number | null;
  impairment_on_financial_instruments: number | null;
  gross_npa: number | null;
  net_npa: number | null;
  gross_npa_ratio: number | null;
  net_npa_ratio: number | null;
  cet1_ratio: number | null;
  additional_tier1_ratio: number | null;
  return_on_assets: number | null;
  /** Empty when nothing looks wrong. */
  flags: string[];
  xbrl_url: string | null;
}

export interface ResultsLatestOptions {
  /** NSE symbol. Not with `isin`. */
  symbol?: string;
  isin?: string;
  /** Default both. */
  nature?: ResultNature;
  /** Only versions broadcast on or before this IST day. Needs Quant. */
  asOf?: string;
  /** 1 to 2000. */
  limit?: number;
  /** 0 to 100000. */
  offset?: number;
}

export interface ResultsOptions extends ResultsLatestOptions {
  /** `reporting` (server default), `ytd` or `all`. */
  period?: ResultPeriod;
  /** Inclusive start on `period_end`, `YYYY-MM-DD`. */
  from?: string;
  /** Inclusive end on `period_end`, `YYYY-MM-DD`. */
  to?: string;
  /** Every filed version, not only the newest per period. Needs Quant. */
  revisions?: boolean;
}

export interface ListMeta {
  count: number;
  limit?: number;
  offset?: number;
  /** True when more rows match than were returned. */
  truncated?: boolean;
  hint?: string;
}

export interface ResultsMeta {
  count: number;
  limit?: number;
  offset?: number;
  truncated?: boolean;
  plan?: "free" | "retail" | "quant";
  /** What the plan covers: `latest` on Free, `last_4` on Retail, `full` on Quant. */
  history?: "latest" | "last_4" | "full";
  /** True when older rows exist outside the plan. */
  clipped?: boolean;
  upgrade_url?: string;
  hint?: string;
}

export interface Status {
  /** Last trading date the pipeline published. A stale date means a run was missed. */
  trading_date: string;
  stage: "prices" | "derived";
  prices_published_at: string;
  derived_published_at: string | null;
  run_url: string | null;
  generated_at: string;
}

interface EventQuery extends DateRange {
  /** NSE symbol. Without it the range is capped, see each method. */
  symbol?: string;
  /** One date, `YYYY-MM-DD`. Not with `from` or `to`. */
  date?: string;
  /** 1 to 2000, default 500. Rows are newest first. */
  limit?: number;
}

export type EventSide = "buy" | "sell" | "BUY" | "SELL";

export interface DealsOptions extends EventQuery {
  type?: "bulk" | "block";
  side?: EventSide;
  /** Part of the client name, case and punctuation ignored. */
  client?: string;
  /** Drop clients on the known high frequency and proprietary trading list. */
  excludeProp?: boolean;
}

export interface InsiderOptions extends EventQuery {
  /** Matches the start of the category: `Promoter` matches `Promoters` and `Promoter Group`. */
  category?: string;
  side?: EventSide;
  /** Matches part of the mode, e.g. `Market`. */
  mode?: string;
}

export type SastOptions = EventQuery;
export type PledgesOptions = EventQuery;

export interface Deal {
  /** Trade date. */
  date: string;
  symbol: string;
  isin: string | null;
  deal_type: "bulk" | "block";
  /** As published. */
  client: string;
  /** Upper case, punctuation stripped, LTD/LIMITED/PVT/PRIVATE unified. */
  client_norm: string | null;
  side: "BUY" | "SELL";
  qty: number;
  /** Trade or weighted average price. */
  price: number;
  /** qty times price, rupees. */
  value: number | null;
  remarks: string | null;
  /** Client is on the known high frequency or proprietary trading list. */
  is_prop: boolean;
}

export interface InsiderTrade {
  /** Exchange dissemination time, IST, e.g. `2026-12-12T18:45:10+05:30`. */
  broadcast_at: string;
  symbol: string;
  isin: string | null;
  person: string | null;
  /** Promoters, Promoter Group, Director, KMP, Designated Employees, Immediate relative, Other, as published. */
  category: string | null;
  security_type: string | null;
  /** As filed: Buy, Sell, Pledge, Revoke, Invoke, ... */
  txn_type: string | null;
  side: "BUY" | "SELL" | null;
  mode: string | null;
  qty: number | null;
  /** Rupees. */
  value: number | null;
  /** value / qty. */
  price: number | null;
  pre_qty: number | null;
  pre_pct: number | null;
  post_qty: number | null;
  post_pct: number | null;
  trade_from: string | null;
  trade_to: string | null;
  intimated_on: string | null;
  /** Where executed. */
  exchange: string | null;
  filing_id: string | null;
  record_id: string | null;
  submission: "Original" | "Revision" | null;
  source: "pit" | "pit_xbrl" | null;
}

export interface SastDisclosure {
  /** Exchange dissemination time, IST. */
  broadcast_at: string;
  symbol: string;
  isin: string | null;
  acquirer: string | null;
  is_promoter: boolean | null;
  /** e.g. `29(1)`, `29(2)`. */
  regulation: string | null;
  mode: string | null;
  side: "BUY" | "SELL" | null;
  /** Shares acquired or disposed. */
  qty: number | null;
  /** Percent acquired or disposed. */
  pct: number | null;
  post_qty: number | null;
  post_pct: number | null;
  trade_from: string | null;
  trade_to: string | null;
  filing_id: string | null;
  source: "reg29" | "sdd" | null;
}

export interface PledgeEvent {
  /** Exchange dissemination time, IST. */
  broadcast_at: string;
  symbol: string;
  isin: string | null;
  promoter: string | null;
  lender: string | null;
  /** Creation, Release, Invocation or as published. */
  event: string | null;
  encumbrance_type: string | null;
  /** Shares in this event. */
  qty: number | null;
  /** Promoter holding encumbered before, percent. */
  pre_pct: number | null;
  post_pct: number | null;
  event_date: string | null;
  filing_id: string | null;
}

export interface IndexSummary {
  /** e.g. `NIFTY 50`. */
  index: string;
  /** e.g. `nifty-50`. */
  slug: string;
  /** Members today. */
  size: number;
  history_from: string;
  /** Archived constituent lists checked. */
  validation_captures: number;
  validation_matched: number;
  validation_expected: number;
  /** matched / expected, null without captures. */
  validation_rate: number | null;
  /** Known accuracy limit. */
  note: string | null;
}

export interface IndexMember {
  /** Symbol at the time. */
  symbol: string;
  isin: string | null;
  valid_from: string;
  /** Last day as a member, inclusive. Null while current. */
  valid_to: string | null;
}

export interface IndexChange {
  /** First day the change applies. */
  date: string;
  action: "in" | "out";
  symbol: string;
  isin: string | null;
}

export interface IndexSpan {
  index: string;
  /** Symbol during this stretch. */
  symbol: string;
  isin: string | null;
  valid_from: string;
  /** Inclusive, null while current. */
  valid_to: string | null;
}

export interface IndexChangesOptions extends DateRange {
  /** 1 to 2000, default 500. */
  limit?: number;
}

export interface IndexMembershipOptions {
  /** NSE symbol, current or former. Not with `isin`. */
  symbol?: string;
  /** Matches on the first nine characters, so face value changes are followed. */
  isin?: string;
  /** 1 to 2000, default 500. */
  limit?: number;
}

export interface Envelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}
