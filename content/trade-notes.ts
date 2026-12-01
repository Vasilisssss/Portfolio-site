/**
 * Notes shown with an instrument's trades (the Trades section: its card, and each of its tickets on the timeline).
 * Keyed by ticker. Unlike data/holdings.json, a note may quote amounts — only where the owner has chosen to publish
 * them for that one instrument.
 */
export const TRADE_NOTES: Record<string, string> = {
  VCSHA:
    "A test transaction, made to try the account before investing: 0.2623 units bought on 28 Sep 2026 for €4.00 and sold on 24 Nov 2026 for €4.02 (price +0.4%). " +
    "IBKR's minimum commission of €1.25 on each side (€2.50 in all) was larger than the price gain, so €5.25 paid and €2.77 received: −\u2060€2.48, the −\u206047% shown. " +
    "The size of the trade, not the investment, explains the result.",
};
