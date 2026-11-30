import "server-only";
import { privacy, type SectionKey } from "@/content/privacy";
import { loadPortfolio } from "./data";
import { computeMetrics } from "./portfolio";
import type { AssetClass, Holding, Trade } from "./types";
import fs from "node:fs";
import path from "node:path";

/**
 * The ONLY shape that leaves the server. It is derived from lib/portfolio.ts (the single source of truth)
 * and filtered by content/privacy.ts — hidden fields never reach HTML, client props or the page payload.
 */
export interface PublicHolding {
  id: string;
  name: string;
  ticker?: string;
  assetClass: AssetClass;
  currency: string;
  geography?: string;
  industry?: string;
  note?: string;
  brand?: string;
  accent?: string;
  /** URL of the company artwork (public/brand/<id>.svg), when there is one */
  artSrc?: string;
  purchaseDate?: string;
  weight: number;
  returnPct: number | null;
  quantity?: number;
  unit?: string;
  avgPrice?: number;
  currentPrice?: number;
  invested?: number;
  value?: number;
  pnl?: number;
}

export interface PublicTrade {
  id: string;
  /** YYYY-MM-DD, or YYYY-MM when purchase dates are private */
  date: string;
  ticker: string;
  name: string;
  /** link target when the position is on the site */
  holdingId?: string;
  side: "BUY" | "SELL";
  currency: string;
  price?: number;
  quantity?: number;
  /** quantity × price, in the trade's currency */
  value?: number;
  commission?: number;
  realizedPnl?: number;
  /** a sale's realised return on its cost (incl. commissions); a percentage, so shown even when amounts are private */
  realizedReturn?: number;
  /**
   * price move, before fees: a buy against today's price (still held) or against the price it was later sold at;
   * a sale against the average price paid for what it sold
   */
  priceReturn?: number;
  /** "open" = still held, "closed" = sold since (buys only) */
  status?: "open" | "closed";
  /** days the money was in: buy → today (open) or → sale (closed); for a sale, first buy → sale */
  days?: number;
  /** all costs as a share of the trade's size: commission + its share of the same day's currency-conversion costs */
  costPct?: number;
  commissionPct?: number;
  fxPct?: number;
  /** the same costs in the trade's currency (only when amounts are public) */
  cost?: number;
  /**
   * the trade's return in base currency with everything included: price, the currency move, and all costs — for a
   * closed buy and a sale the whole round trip (both sides' costs); for an open buy the buying costs so far
   */
  netReturn?: number;
  /** how the trade's currency moved against the base currency over the same period */
  currencyMove?: number;
  /** the two ends of the price move behind priceReturn (only when prices are public) */
  fromPrice?: number;
  toPrice?: number;
  /** brand colour of the position (data/holdings.json accent), for the monogram */
  accent?: string;
}

export interface Slice { key: string; label: string; weight: number; value?: number; undisclosed?: boolean }
export interface PerfPoint { date: string; index: number; value?: number; contributions?: number }

export interface PublicView {
  sample: boolean;
  source?: string;
  asOf: string;
  /** when the data last changed (ISO, UTC) */
  updatedAt?: string;
  baseCurrency: string;
  showAmounts: boolean;
  sections: Record<SectionKey, boolean>;
  summary: {
    value?: number;
    invested?: number;
    investedSource: "deposits" | "costBasis";
    pnl?: number;
    positionsPnl?: number;
    otherPnl?: number;
    returnPct: number | null;
    /**
     * annualised money-weighted return (IRR), only once the first deposit is a year old: over shorter spans a small
     * early deposit stretches the figure out of shape (e.g. €10 for 9 months, then €300 for 2 weeks)
     */
    mwrAnnualised: number | null;
    positions: number;
    classes: number;
  };
  holdings: PublicHolding[];
  trades: PublicTrade[];
  /** all trading costs as a share of everything traded (weighted by size, so a tiny trade's minimum fee doesn't dominate) */
  tradeCosts: { pct: number; commissionPct: number; fxPct: number } | null;
  classes: { key: AssetClass; weight: number; value?: number; returnPct: number | null; count: number }[];
  allocation: { assetClass: Slice[]; investment: Slice[]; geography: Slice[]; industry: Slice[]; currency: Slice[] };
  performance: null | {
    method: "broker" | "dietz";
    points: PerfPoint[];
    monthly: { date: string; r: number }[];
    yearly: { year: number; r: number }[];
    twr: number;
    /** only when at least a year of history exists — annualising shorter periods is misleading */
    annualised: number | null;
    best: { date: string; r: number };
    worst: { date: string; r: number };
    netDeposits?: number;
    marketGain?: number;
  };
}

const cache = new Map<boolean, PublicView>();
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/**
 * `reveal` is for the owner-only private view (app/private), which is published only encrypted
 * (tools/private/seal.mjs): it shows amounts, quantities and prices regardless of content/privacy.ts.
 */
export function getPublicView({ reveal = false }: { reveal?: boolean } = {}): PublicView {
  const hit = cache.get(reveal);
  if (hit) return hit;
  const data = loadPortfolio();
  const m = computeMetrics(data);
  const amt = reveal || privacy.showAmounts;
  const showQuantities = reveal || privacy.showQuantities;
  const showPrices = reveal || privacy.showPrices;

  const isPublic = (h: Holding) =>
    privacy.showHoldings && h.public !== false && (privacy.holdingsMode === "all" || privacy.selected.includes(h.id));

  const holdings: PublicHolding[] = m.positions
    .filter((p) => isPublic(p.holding))
    .map((p) => {
      const h = p.holding;
      return clean<PublicHolding>({
        id: h.id, name: h.name, ticker: h.ticker, assetClass: h.assetClass, currency: h.currency,
        geography: h.geography, industry: h.industry, note: h.note, brand: h.brand,
        accent: h.accent && /^#[0-9a-f]{3,8}$/i.test(h.accent) ? h.accent : undefined,
        artSrc: fs.existsSync(path.join(process.cwd(), "public", "brand", `${h.id}.svg`)) ? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/brand/${h.id}.svg` : undefined,
        weight: p.weight, returnPct: p.returnPct,
        purchaseDate: privacy.showPurchaseDates ? h.purchaseDate : undefined,
        quantity: showQuantities ? h.quantity : undefined,
        unit: showQuantities ? h.unit : undefined,
        avgPrice: amt && showPrices ? h.avgPrice : undefined,
        currentPrice: amt && showPrices ? h.currentPrice : undefined,
        value: amt ? p.value : undefined,
        invested: amt && p.cost != null ? p.cost : undefined,
        pnl: amt && p.pnl != null ? p.pnl : undefined,
      });
    });

  // trades: named after the holding (or a data/holdings.json entry with the same ticker), else the broker's description
  const meta = (() => {
    const f = path.join(process.cwd(), "data", "holdings.json");
    if (!fs.existsSync(f)) return [] as { id: string; name?: string; ticker?: string; public?: boolean; accent?: string }[];
    return Object.entries(JSON.parse(fs.readFileSync(f, "utf8")) as Record<string, { name?: string; ticker?: string; public?: boolean; accent?: string }>)
      .filter(([, v]) => v && typeof v === "object").map(([id, v]) => ({ id, ...v }));
  })();
  const shownIds = new Set(holdings.map((h) => h.id));
  const titleCase = (d: string) => d.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  const all = data.trades ?? [];
  // costs in base currency: a trade's commission, plus a value-weighted share of that day's currency-conversion costs
  // (they bought the foreign currency the day's foreign-currency trades were paid with)
  const rateOf = (t: Trade) => (t.currency === data.baseCurrency ? 1 : t.fxRateToBase ?? data.fx[t.currency] ?? 1);
  const commRate = (t: Trade) => (t.commissionCurrency == null ? rateOf(t) : t.commissionCurrency === data.baseCurrency ? 1 : data.fx[t.commissionCurrency] ?? 1);
  const baseValue = (t: Trade) => t.quantity * t.price * rateOf(t);
  const fxOnDay = new Map<string, number>();
  (data.fxTrades ?? []).forEach((f) => fxOnDay.set(f.date, (fxOnDay.get(f.date) ?? 0) + f.cost));
  const foreignOnDay = new Map<string, number>();
  all.filter((t) => t.currency !== data.baseCurrency).forEach((t) => foreignOnDay.set(t.date, (foreignOnDay.get(t.date) ?? 0) + baseValue(t)));
  const costsOf = (t: Trade) => {
    const v = baseValue(t);
    const commission = (t.commission ?? 0) * commRate(t);
    const pool = fxOnDay.get(t.date) ?? 0, foreign = foreignOnDay.get(t.date) ?? 0;
    const fx = t.currency !== data.baseCurrency && pool > 0 && foreign > 0 ? pool * (v / foreign) : 0;
    return { v, commission, fx, total: commission + fx };
  };
  // returns in base currency, everything included: a lot costs what was paid for it plus its costs (commission and
  // currency conversion); a sale brings in its proceeds minus its own costs, at that day's exchange rate
  const paidBase = (b: Trade) => { const c = costsOf(b); return c.v + c.total; };
  const proceedsBase = (sl: Trade) => { const c = costsOf(sl); return c.v - c.total; };
  const fxNow = (cur: string) => (cur === data.baseCurrency ? 1 : data.fx[cur]);
  const trades: PublicTrade[] = !privacy.sections.trades ? [] : all.flatMap((t) => {
    const held = data.holdings.find((h) => h.ticker?.toUpperCase() === t.ticker.toUpperCase());
    const m = meta.find((x) => x.ticker?.toUpperCase() === t.ticker.toUpperCase());
    if (privacy.hiddenTrades.map((x) => x.toUpperCase()).includes(t.ticker.toUpperCase()) || held?.public === false || m?.public === false) return [];
    if (!reveal && !privacy.showHoldings) return [];
    const value = t.quantity * t.price;
    const c = costsOf(t);
    const cost = t.realizedPnl != null ? value - (t.commission ?? 0) - t.realizedPnl : null;
    const same = (all as Trade[]).filter((x) => x.ticker.toUpperCase() === t.ticker.toUpperCase());
    const dayDiff = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 86400000));
    let priceReturn: number | undefined, status: "open" | "closed" | undefined, days: number | undefined;
    let fromPrice: number | undefined, toPrice: number | undefined, netReturn: number | undefined, currencyMove: number | undefined;
    if (t.side === "BUY") {
      const sale = same.find((x) => x.side === "SELL" && x.date >= t.date);
      if (sale && sale.currency === t.currency && sale.quantity > 0) {
        // closed: the whole round trip, this lot's share of the sale's proceeds against everything paid for it
        priceReturn = sale.price / t.price - 1; status = "closed"; days = dayDiff(t.date, sale.date);
        fromPrice = t.price; toPrice = sale.price;
        netReturn = (proceedsBase(sale) * Math.min(1, t.quantity / sale.quantity)) / paidBase(t) - 1;
        if (t.currency !== data.baseCurrency) currencyMove = rateOf(sale) / rateOf(t) - 1;
      } else if (held && held.currentPrice != null && held.currency === t.currency && fxNow(t.currency) != null) {
        // still held: valued at the latest statement's price and exchange rate (no selling costs yet)
        priceReturn = held.currentPrice / t.price - 1; status = "open"; days = dayDiff(t.date, data.asOf);
        fromPrice = t.price; toPrice = held.currentPrice;
        netReturn = (t.quantity * held.currentPrice * fxNow(t.currency)!) / paidBase(t) - 1;
        if (t.currency !== data.baseCurrency) currencyMove = fxNow(t.currency)! / rateOf(t) - 1;
      }
    } else {
      const buys = same.filter((x) => x.side === "BUY" && x.date <= t.date && x.currency === t.currency);
      const q = buys.reduce((a, x) => a + x.quantity, 0);
      if (q > 0) {
        fromPrice = buys.reduce((a, x) => a + x.quantity * x.price, 0) / q; toPrice = t.price;
        priceReturn = toPrice / fromPrice - 1;
        days = dayDiff(buys[0].date, t.date);
        // what was sold cost its share of every lot bought before it, costs included
        const paid = buys.reduce((a, b) => a + paidBase(b), 0) * Math.min(1, t.quantity / q);
        netReturn = paid > 0 ? proceedsBase(t) / paid - 1 : undefined;
        if (t.currency !== data.baseCurrency) currencyMove = rateOf(t) / (buys.reduce((a, b) => a + b.quantity * rateOf(b), 0) / q) - 1;
      }
    }
    return [clean<PublicTrade>({
      id: t.id,
      date: reveal || privacy.showPurchaseDates ? t.date : t.date.slice(0, 7),
      ticker: t.ticker,
      name: held?.name ?? m?.name ?? (t.description ? titleCase(t.description) : t.ticker),
      holdingId: held && shownIds.has(held.id) ? held.id : undefined,
      side: t.side, currency: t.currency,
      price: showPrices ? t.price : undefined,
      quantity: showQuantities ? t.quantity : undefined,
      value: amt ? value : undefined,
      commission: amt ? t.commission : undefined,
      realizedPnl: amt ? t.realizedPnl : undefined,
      realizedReturn: cost != null && cost > 0 ? t.realizedPnl! / cost : undefined,
      priceReturn, status, days,
      costPct: c.v > 0 && c.total > 0 ? c.total / c.v : undefined,
      commissionPct: c.v > 0 && c.commission > 0 ? c.commission / c.v : undefined,
      fxPct: c.v > 0 && c.fx > 0 ? c.fx / c.v : undefined,
      cost: amt && c.total > 0 ? c.total / rateOf(t) : undefined,
      netReturn, currencyMove,
      fromPrice: showPrices ? fromPrice : undefined,
      toPrice: showPrices ? toPrice : undefined,
      accent: [held?.accent, (m as { accent?: string } | undefined)?.accent].find((a) => a && /^#[0-9a-f]{3,8}$/i.test(a)),
    })];
  }).reverse();
  const shownIds2 = new Set(trades.map((t) => t.id));
  const tc = all.filter((t) => shownIds2.has(t.id)).map(costsOf).reduce((a, c) => ({ v: a.v + c.v, commission: a.commission + c.commission, fx: a.fx + c.fx }), { v: 0, commission: 0, fx: 0 });
  const tradeCosts = tc.v > 0 && tc.commission + tc.fx > 0 ? { pct: (tc.commission + tc.fx) / tc.v, commissionPct: tc.commission / tc.v, fxPct: tc.fx / tc.v } : null;

  const slice = (key: string, label: string, weight: number, value: number, extra: Partial<Slice> = {}): Slice =>
    clean<Slice>({ key, label, weight, value: amt ? value : undefined, ...extra });

  const hiddenValue = m.positions.filter((p) => !isPublic(p.holding)).reduce((s, p) => s + p.value, 0);
  const investment: Slice[] = privacy.showHoldings
    ? [
        ...m.positions.filter((p) => isPublic(p.holding)).map((p) => slice(p.holding.id, p.holding.name, p.weight, p.value)),
        ...(hiddenValue > 0 ? [slice("undisclosed", "Undisclosed", hiddenValue / (m.totalValue || 1), hiddenValue, { undisclosed: true })] : []),
      ]
    : [];

  // performance — broker TWR when provided, otherwise monthly Modified Dietz, chained
  let performance: PublicView["performance"] = null;
  const hist = m.history;
  if (hist.length >= 2) {
    const brokerTwr = hist.every((h) => typeof h.twr === "number");
    const monthly: { date: string; r: number }[] = [];
    const points: PerfPoint[] = [];
    let idx = 100;
    hist.forEach((h, i) => {
      if (i > 0) {
        const prev = hist[i - 1];
        const flow = h.netContributions - prev.netContributions;
        const base = prev.value + flow / 2;
        const r = brokerTwr ? (1 + h.twr!) / (1 + prev.twr!) - 1 : base > 0 ? (h.value - prev.value - flow) / base : 0;
        monthly.push({ date: h.date, r });
        idx *= 1 + r;
      }
      points.push(clean<PerfPoint>({ date: h.date, index: idx, value: amt ? h.value : undefined, contributions: amt ? h.netContributions : undefined }));
    });
    const years = new Map<number, number>();
    monthly.forEach((x) => { const y = +x.date.slice(0, 4); years.set(y, (years.get(y) ?? 1) * (1 + x.r)); });
    const twr = idx / 100 - 1;
    const span = (Date.parse(hist[hist.length - 1].date) - Date.parse(hist[0].date)) / (365.25 * 86400000);
    const sorted = [...monthly].sort((a, b) => b.r - a.r);
    performance = clean({
      method: brokerTwr ? ("broker" as const) : ("dietz" as const),
      points, monthly,
      yearly: [...years.entries()].map(([year, g]) => ({ year, r: g - 1 })),
      twr,
      annualised: span >= 1 ? Math.pow(1 + twr, 1 / span) - 1 : null,
      best: sorted[0], worst: sorted[sorted.length - 1],
      // the same figures as the overview — one definition, see lib/portfolio.ts
      netDeposits: amt ? m.investedCapital : undefined,
      marketGain: amt ? m.totalPnl : undefined,
    });
  }

  const view: PublicView = {
    sample: data.sample,
    source: data.source,
    asOf: data.asOf,
    updatedAt: data.updatedAt,
    baseCurrency: data.baseCurrency,
    showAmounts: amt,
    sections: { ...privacy.sections, investments: privacy.sections.investments && privacy.showHoldings, trades: privacy.sections.trades && trades.length > 0 },
    summary: clean({
      value: amt ? m.totalValue : undefined,
      invested: amt ? m.investedCapital : undefined,
      investedSource: m.investedSource,
      pnl: amt ? m.totalPnl : undefined,
      positionsPnl: amt ? m.positionsPnl : undefined,
      otherPnl: amt ? m.otherPnl : undefined,
      returnPct: m.totalReturn,
      mwrAnnualised: m.mwr && m.mwr.days >= 365 ? m.mwr.annual : null,
      positions: privacy.showHoldings ? m.positions.length : 0,
      classes: m.byClass.length,
    }),
    holdings,
    trades,
    tradeCosts,
    classes: m.byClass.map((c) => clean({ key: c.key, weight: c.weight, value: amt ? c.value : undefined, returnPct: c.returnPct, count: c.count })),
    allocation: {
      assetClass: m.byClass.map((c) => slice(c.key, c.key, c.weight, c.value)),
      investment,
      geography: m.breakdown((h) => h.geography).map((b) => slice(b.key, b.key, b.weight, b.value)),
      industry: m.breakdown((h) => h.industry).map((b) => slice(b.key, b.key, b.weight, b.value)),
      currency: m.breakdown((h) => h.currency).map((b) => slice(b.key, b.key, b.weight, b.value)),
    },
    performance,
  };
  cache.set(reveal, view);
  return view;
}

export const getPublicHolding = (id: string) => getPublicView().holdings.find((h) => h.id === id);
