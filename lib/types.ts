/** Raw portfolio data (server-only). Optional fields are simply not shown when absent. */

export const ASSET_CLASSES = [
  "Stocks", "ETFs", "Cryptocurrency", "Real Estate", "Bonds", "Cash", "Precious Metals", "Private Investments", "Other Assets",
] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

export interface Holding {
  /** url-safe id, used in /investments/<id> */
  id: string;
  name: string;
  assetClass: AssetClass;
  ticker?: string;
  quantity?: number;
  unit?: string;
  /** per unit, in the holding's currency */
  avgPrice?: number;
  currentPrice?: number;
  /** total cost, in the holding's currency. Derived from quantity × avgPrice when omitted. */
  invested?: number;
  /** current value, in the holding's currency. Derived from quantity × currentPrice when omitted. */
  currentValue?: number;
  currency: string;
  purchaseDate?: string;
  geography?: string;
  industry?: string;
  /** your own note on why you hold it */
  note?: string;
  /** brand shown on the position card (default: the first word of the name), e.g. "iShares" */
  brand?: string;
  /** accent colour for the position card, e.g. "#76B900" (default: the asset-class colour) */
  accent?: string;
  /** false = never shown individually (still counted in totals and allocation, as "Undisclosed") */
  public?: boolean;
}

export interface HistoryPoint {
  /** YYYY-MM-DD (month end) */
  date: string;
  /** total portfolio value in base currency */
  value: number;
  /** cumulative net deposits (deposits − withdrawals) in base currency */
  netContributions: number;
  /** optional cumulative time-weighted return from your broker (e.g. -0.05 = −5%). When present it is used as-is. */
  twr?: number;
}

export interface PortfolioData {
  /** true while using generated development data */
  sample: boolean;
  /** where the figures come from, e.g. "Interactive Brokers" */
  source?: string;
  baseCurrency: string;
  /** units of base currency per 1 unit of each other currency */
  fx: Record<string, number>;
  asOf: string;
  /** when the daily IBKR update last published a change (ISO time, UTC); set by tools/ibkr/flex-update.mjs */
  updatedAt?: string;
  holdings: Holding[];
  /** month-end history; leave empty if you don't have it — performance charts then show an empty state */
  history: HistoryPoint[];
  /**
   * optional dated deposits (+) and withdrawals (−) in base currency, for the money-weighted return.
   * Filled by tools/ibkr/flex-update.mjs. Without it, flows are dated from the history's month-end points.
   */
  flows?: CashFlow[];
  /** executed trades (stocks, ETFs, …; not currency conversions), oldest first. Filled by tools/ibkr/flex-update.mjs */
  trades?: Trade[];
  /** the cost of each currency conversion (commission, in base currency); charged to the same day's trades */
  fxTrades?: FxCost[];
}

export interface FxCost {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** e.g. "EUR.USD" */
  pair?: string;
  /** commission, base currency */
  cost: number;
}

export interface Trade {
  /** broker trade id */
  id: string;
  /** YYYY-MM-DD */
  date: string;
  ticker: string;
  /** the broker's description, e.g. "ALPHABET INC-CL C" (the site prefers the holding's own name) */
  description?: string;
  side: "BUY" | "SELL";
  /** units, always positive */
  quantity: number;
  /** per unit, in the trade's currency */
  price: number;
  currency: string;
  /** commission paid, positive, in the trade's currency (or commissionCurrency) */
  commission?: number;
  /** when the commission was charged in another currency than the trade's */
  commissionCurrency?: string;
  /** realised profit/loss of a sale (incl. commissions), in the trade's currency */
  realizedPnl?: number;
  /** units of base currency per 1 unit of the trade's currency, on the trade date */
  fxRateToBase?: number;
}

export interface CashFlow {
  /** YYYY-MM-DD */
  date: string;
  /** base currency; deposits positive, withdrawals negative */
  amount: number;
}

export type JournalKind = "Observation" | "Decision" | "Research" | "Lesson" | "Portfolio update";

export interface JournalEntry {
  slug: string;
  kind: JournalKind;
  title: string;
  dek: string;
  date: string;
  body: string[];
  /** link the entry to holdings by id */
  holdings?: string[];
  sample?: boolean;
}
