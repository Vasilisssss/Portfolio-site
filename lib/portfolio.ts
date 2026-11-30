import "server-only";
import type { AssetClass, CashFlow, Holding, PortfolioData } from "./types";
import { ASSET_CLASSES } from "./types";

/**
 * SINGLE SOURCE OF TRUTH for every financial figure on the site.
 * All amounts are in the base currency. Nothing is estimated: missing inputs stay missing.
 *
 * Definitions
 *  value(position)       = currentValue ?? quantity × currentPrice, converted at fx
 *  cost(position)        = invested ?? quantity × avgPrice, converted at fx (broker cost basis incl. commissions)
 *  totalValue            = Σ value
 *  investedCapital       = net deposits (deposits − withdrawals) from history, else Σ cost when there is no history
 *  totalPnl              = totalValue − investedCapital
 *  positionsPnl          = Σ (value − cost) over positions with a cost basis  (unrealised P/L)
 *  otherPnl              = totalPnl − positionsPnl  (fees, FX, interest and anything not in open positions)
 *  totalReturn           = totalPnl / investedCapital  (simple return on the money put in)
 *  mwr                   = money-weighted return (IRR of deposits/withdrawals and today's value), cumulative over
 *                          the whole period, and the same rate per year. The site shows only the annual rate, and
 *                          only after a year: over a shorter span, a small early deposit stretches it out of shape
 *  history               = broker month-end history; its final point is valued exactly like totalValue so every chart ends on the headline number
 */
export interface Position {
  holding: Holding;
  value: number;
  cost: number | null;
  pnl: number | null;
  returnPct: number | null;
  weight: number;
}

export interface Metrics {
  data: PortfolioData;
  positions: Position[];
  totalValue: number;
  costBasis: number;
  investedCapital: number;
  investedSource: "deposits" | "costBasis";
  totalPnl: number;
  positionsPnl: number;
  otherPnl: number;
  totalReturn: number | null;
  mwr: { cumulative: number; annual: number; days: number; exactDates: boolean } | null;
  byClass: { key: AssetClass; value: number; cost: number; weight: number; returnPct: number | null; count: number }[];
  breakdown: (keyOf: (h: Holding) => string | undefined) => { key: string; value: number; weight: number }[];
  history: { date: string; value: number; netContributions: number; twr?: number }[];
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const DAY = 86400000;

/**
 * Money-weighted return: the constant daily rate r that makes the deposits (−) and today's value (+) net to zero,
 * i.e. the IRR. Unlike TWR it weights each period by how much money was invested then, so a fee on a €10 account
 * barely counts once €300 is invested. Returned as the cumulative rate over the period and as an annual rate.
 */
export function moneyWeighted(flows: CashFlow[], endValue: number, endDate: string) {
  const t1 = Date.parse(endDate);
  const cf = flows.filter((f) => Math.abs(f.amount) > 1e-9 && Date.parse(f.date) <= t1);
  if (!cf.length || !(endValue > 0)) return null;
  const t0 = Math.min(...cf.map((f) => Date.parse(f.date)));
  const days = Math.max(1, (t1 - t0) / DAY);
  // NPV at the end date: Σ flow × (1+r)^(days until end) − endValue = 0
  const npv = (r: number) => sum(cf.map((f) => f.amount * Math.pow(1 + r, (t1 - Date.parse(f.date)) / DAY))) - endValue;
  let lo = -0.05, hi = 0.05; // daily rate bounds (±5 % per day is far beyond any real outcome)
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid; }
  const r = (lo + hi) / 2;
  return { cumulative: Math.pow(1 + r, days) - 1, annual: Math.pow(1 + r, 365.25) - 1, days };
}

/** deposits from the month-end history: each change in net deposits, dated mid-way between the two points */
function flowsFromHistory(history: { date: string; netContributions: number }[]): CashFlow[] {
  return history.map((p, i) => {
    const prev = history[i - 1];
    const amount = p.netContributions - (prev?.netContributions ?? 0);
    const date = prev ? new Date((Date.parse(prev.date) + Date.parse(p.date)) / 2).toISOString().slice(0, 10) : p.date;
    return { date, amount };
  });
}

let cached: Metrics | null = null;

export function computeMetrics(data: PortfolioData): Metrics {
  if (cached && cached.data === data) return cached;
  const fx = (c: string) => (c === data.baseCurrency ? 1 : data.fx[c] ?? 1);

  const raw = data.holdings.map((h) => {
    const v = h.currentValue ?? (h.quantity != null && h.currentPrice != null ? h.quantity * h.currentPrice : null);
    const c = h.invested ?? (h.quantity != null && h.avgPrice != null ? h.quantity * h.avgPrice : null);
    return { h, value: v == null ? 0 : v * fx(h.currency), cost: c == null ? null : c * fx(h.currency) };
  });
  const totalValue = sum(raw.map((r) => r.value));
  const denom = totalValue || 1;

  const positions: Position[] = raw
    .map((r) => ({
      holding: r.h,
      value: r.value,
      cost: r.cost,
      pnl: r.cost == null ? null : r.value - r.cost,
      returnPct: r.cost && r.cost > 0 ? r.value / r.cost - 1 : null,
      weight: r.value / denom,
    }))
    .sort((a, b) => b.value - a.value);

  const withCost = positions.filter((p) => p.cost != null);
  const costBasis = sum(withCost.map((p) => p.cost!));
  const positionsPnl = sum(withCost.map((p) => p.pnl!));

  // history: align the last point with today's valuation when it is the same day
  const history = data.history.map((p) => ({ ...p }));
  const last = history[history.length - 1];
  if (last && last.date === data.asOf) last.value = totalValue;

  const investedSource = last ? "deposits" : "costBasis";
  const investedCapital = last ? last.netContributions : costBasis;
  const totalPnl = totalValue - investedCapital;

  const byClass = ASSET_CLASSES.map((key) => {
    const ps = positions.filter((p) => p.holding.assetClass === key);
    const value = sum(ps.map((p) => p.value));
    const wc = ps.filter((p) => p.cost != null);
    const cost = sum(wc.map((p) => p.cost!));
    const cv = sum(wc.map((p) => p.value));
    return { key, value, cost, weight: value / denom, returnPct: cost > 0 ? cv / cost - 1 : null, count: ps.length };
  }).filter((c) => c.count > 0).sort((a, b) => b.value - a.value);

  const breakdown = (keyOf: (h: Holding) => string | undefined) => {
    const m = new Map<string, number>();
    positions.forEach((p) => { const k = keyOf(p.holding) || "Unspecified"; m.set(k, (m.get(k) ?? 0) + p.value); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([key, value]) => ({ key, value, weight: value / denom }));
  };

  // money-weighted: the broker's dated flows when they account for every deposit, otherwise the history's
  const exact = !!data.flows?.length && Math.abs(sum(data.flows.map((f) => f.amount)) - investedCapital) <= 0.01 * Math.max(1, investedCapital);
  const flows = exact ? data.flows! : last ? flowsFromHistory(history) : [];
  const mw = moneyWeighted(flows, totalValue, data.asOf);

  cached = {
    data, positions, totalValue, costBasis, investedCapital, investedSource,
    totalPnl, positionsPnl, otherPnl: totalPnl - positionsPnl,
    totalReturn: investedCapital > 0 ? totalPnl / investedCapital : null,
    mwr: mw && { cumulative: mw.cumulative, annual: mw.annual, days: mw.days, exactDates: exact },
    byClass, breakdown, history,
  };
  return cached;
}
