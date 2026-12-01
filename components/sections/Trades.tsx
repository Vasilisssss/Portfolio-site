"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { gsap, useGSAP, reducedMotion } from "@/components/motion/gsap";
import Assemble from "@/components/motion/Assemble";
import Ticker from "@/components/ui/Ticker";
import type { PublicTrade } from "@/lib/public";
import { TRADE_NOTES } from "@/content/trade-notes";
import { money, moneySigned, monthName, num, pct } from "@/lib/format";

type Filter = "ALL" | "BUY" | "SELL";
const FILTERS: { key: Filter; label: string }[] = [{ key: "ALL", label: "All" }, { key: "BUY", label: "Buys" }, { key: "SELL", label: "Sells" }];
const PAGE = 10;
const ZERO = 0.0005;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const tone = (r: number) => (r > ZERO ? "text-gain" : r < -ZERO ? "text-loss" : "text-graphite-2");
const span = (d: number) => (d >= 730 ? `${(d / 365.25).toFixed(1)} years` : d >= 60 ? `${Math.round(d / 30.44)} months` : `${d} day${d === 1 ? "" : "s"}`);
const pctFine = (r: number) => pct(r, false, r < 0.01 ? 2 : 1);
const initialOf = (name: string) => (name.match(/\p{L}|\p{N}/u)?.[0] ?? "·").toUpperCase();

/** the figure that tells a trade's story, and the line under it */
function outcome(t: PublicTrade): { r?: number; sub?: string } {
  const r = t.netReturn ?? t.realizedReturn ?? t.priceReturn;
  if (r == null) return {};
  const allIn = t.netReturn != null ? (t.side === "SELL" || t.status === "closed" ? "round trip, all costs" : "after costs") + (t.currencyMove != null ? " & FX" : "") : null;
  const parts = [
    allIn,
    t.priceReturn != null && t.netReturn != null ? `price ${pct(t.priceReturn, true)}${t.currencyMove != null ? ` in ${t.currency}` : ""}` : null,
    t.currencyMove != null ? `${t.currency} ${pct(t.currencyMove, true)}` : null,
    t.days != null ? (t.side === "SELL" ? `held ${span(t.days)}` : t.status === "open" ? `${span(t.days)} held` : `sold after ${span(t.days)}`) : null,
  ].filter(Boolean);
  return { r, sub: parts.join(" · ") };
}

/**
 * The price move as a bar centred on the entry price: it grows right for a gain, left for a loss, to a length
 * shared across every ticket so moves compare at a glance. The two prices sit at its ends when they are public.
 */
function MoveBar({ t, scale, asOf }: { t: PublicTrade; scale: number; asOf: string }) {
  const r = t.priceReturn;
  if (r == null) return <span className="text-[12px] text-mute">Price move not available</span>;
  const w = Math.min(50, (Math.abs(r) / scale) * 50);
  const up = r >= 0;
  const sold = t.side === "SELL" || t.status === "closed";
  return (
    <div className="flex w-full flex-col gap-2.5">
      <div className="relative h-5">
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/[0.08]" />
        <span aria-hidden className="absolute left-1/2 top-1/2 h-3 w-px -translate-y-1/2 bg-graphite/40" />
        <span data-bar aria-hidden className={`absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full ${up ? "origin-left bg-gradient-to-r from-[#6f6252] to-[#d9c09b]" : "origin-right bg-gradient-to-l from-[#5e3f3b] to-[#d99a91]"}`}
          style={up ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
        <span data-dot aria-hidden className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${up ? 50 + w : 50 - w}%` }}>
          <span className={`block h-[18px] w-[18px] rounded-full ${up ? "bg-[#d9c09b]/15" : "bg-[#d99a91]/15"}`} />
          <span className={`absolute left-1/2 top-1/2 h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#0e1012] ${up ? "bg-[#d9c09b]" : "bg-[#d99a91]"}`} />
        </span>
      </div>
      <div className="tnum flex flex-wrap justify-between gap-x-3 gap-y-1 text-[11px] tracking-[0.04em] text-mute">
        {t.fromPrice != null && t.toPrice != null ? (
          <span>{t.side === "SELL" ? "Avg cost" : "Paid"} <span className="text-graphite-2">{money(t.fromPrice, t.currency)}</span> → {sold ? "sold" : `on ${+asOf.slice(8, 10)} ${monthName(+asOf.slice(5, 7) - 1)}`} <span className="text-graphite-2">{money(t.toPrice, t.currency)}</span></span>
        ) : (
          <span>Price {pct(r, true)}</span>
        )}
        <Costs t={t} />
      </div>
    </div>
  );
}

/** every cost of the trade, as a share of its size: the commission, and the currency conversion that paid for it */
function Costs({ t }: { t: PublicTrade }) {
  if (t.costPct == null) return <span>No costs</span>;
  const parts = [t.commissionPct != null && `commission ${pctFine(t.commissionPct)}`, t.fxPct != null && `FX ${pctFine(t.fxPct)}`].filter(Boolean);
  return (
    <span>
      Costs <span className="text-graphite-2">{pctFine(t.costPct)}</span>
      {t.cost != null && <> ({money(t.cost, t.currency)})</>}
      {parts.length > 1 && <> · {parts.join(" + ")}</>}
      {parts.length === 1 && <> · {String(parts[0]).split(" ")[0]}</>}
    </span>
  );
}

function Ticket({ t, scale, asOf }: { t: PublicTrade; scale: number; asOf: string }) {
  const buy = t.side === "BUY";
  const o = outcome(t);
  const hasDay = t.date.length >= 10;
  const weekday = hasDay ? WEEKDAYS[new Date(`${t.date}T12:00:00Z`).getUTCDay()] : "";
  const accent = t.accent ?? "#d9c09b";
  const size = [t.quantity != null ? `${num(t.quantity)} ${t.quantity === 1 ? "share" : "shares"}` : null, t.value != null ? money(t.value, t.currency) : null].filter(Boolean).join(" · ");

  const chip = (
    <span className={`rounded-full px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] ring-1 ring-inset ${buy ? "text-gain ring-gain/35" : "text-loss ring-loss/35"}`}>{buy ? "Buy" : "Sell"}</span>
  );
  const result = o.r != null && (
    <div className="flex flex-col items-end gap-1 text-right">
      <Ticker value={o.r} kind="pctSigned" className={`font-serif text-[clamp(30px,2.6vw,40px)] leading-none ${tone(o.r)}`} />
      {t.realizedPnl != null && <span className="tnum text-[12px] text-mute">{moneySigned(t.realizedPnl, t.currency)}</span>}
      {o.sub && <span className="text-[11px] leading-snug tracking-[0.04em] text-mute">{o.sub}</span>}
    </div>
  );
  const body = (
    <>
      {/* stub: the day, the weekday and the side */}
      <div className="hidden flex-col items-center justify-center gap-2 px-6 py-6 md:flex">
        <span className="tnum font-serif text-[44px] leading-none text-graphite">{hasDay ? +t.date.slice(8, 10) : "·"}</span>
        <span className="text-[10px] uppercase tracking-[0.22em] text-mute">{weekday}</span>
        {chip}
      </div>
      {/* perforation, with notches cut out of the ticket's edges */}
      <div aria-hidden className="relative hidden md:block">
        <span className="absolute inset-y-4 left-0 border-l border-dashed border-white/[0.1]" />
        <span className="absolute -top-[9px] left-0 h-[18px] w-[18px] -translate-x-1/2 rounded-full bg-pearl ring-1 ring-inset ring-white/[0.06]" />
        <span className="absolute -bottom-[9px] left-0 h-[18px] w-[18px] -translate-x-1/2 rounded-full bg-pearl ring-1 ring-inset ring-white/[0.06]" />
      </div>
      {/* the trade */}
      <div className="flex min-w-0 flex-col gap-5 p-5 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_200px] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_230px] md:items-center md:gap-8 md:p-7">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-serif text-[20px]"
            style={{ color: accent, background: `radial-gradient(circle at 30% 25%, ${accent}33, ${accent}0d 70%)`, boxShadow: `inset 0 0 0 1px ${accent}55` }}>
            {initialOf(t.name)}
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-[16px] text-graphite transition-colors group-hover:text-lavender-deep">{t.name}</span>
            <span className="tnum truncate text-[11px] uppercase tracking-[0.16em] text-mute">
              <span className={`md:hidden ${buy ? "text-gain" : "text-loss"}`}>{buy ? "Buy" : "Sell"} · {hasDay ? `${+t.date.slice(8, 10)} ${monthName(+t.date.slice(5, 7) - 1)} · ` : ""}</span>
              {t.ticker}{size && <> · {size}</>}
            </span>
          </span>
        </div>
        {/* phones: the result gets a line of its own, so the name is never cut short */}
        {o.r != null && (
          <div className="flex items-end justify-between gap-4 md:hidden">
            <Ticker value={o.r} kind="pctSigned" className={`font-serif text-[34px] leading-none ${tone(o.r)}`} />
            <span className="flex flex-col items-end gap-0.5 text-right text-[11px] leading-snug tracking-[0.04em] text-mute">
              {t.realizedPnl != null && <span className="tnum text-[12px]">{moneySigned(t.realizedPnl, t.currency)}</span>}
              {o.sub}
            </span>
          </div>
        )}
        <MoveBar t={t} scale={scale} asOf={asOf} />
        <span className="hidden md:block">{result}</span>
      </div>
    </>
  );
  const cls = "group relative grid grid-cols-1 rounded-[22px] border border-white/[0.07] bg-[linear-gradient(135deg,rgba(255,255,255,0.035),rgba(255,255,255,0.01))] transition-[border-color,background-color,box-shadow] duration-500 hover:border-ice-deep/35 hover:shadow-[0_28px_80px_-46px_rgba(217,192,155,.35)] md:grid-cols-[112px_1px_minmax(0,1fr)]";
  return t.holdingId
    ? <Link href={`/investments/${t.holdingId}`} data-cursor="View" className={cls}>{body}</Link>
    : <div className={cls}>{body}</div>;
}

type View = "INSTRUMENT" | "TIMELINE";
const VIEWS: { key: View; label: string }[] = [{ key: "INSTRUMENT", label: "By instrument" }, { key: "TIMELINE", label: "Timeline" }];

/** one asset's trades taken together */
interface Instrument {
  key: string; ticker: string; name: string; holdingId?: string; accent?: string; currency: string;
  trades: PublicTrade[]; buys: number; sells: number; first: string; last: string; held: boolean;
  /** amounts and prices: only when every trade carries them (public view keeps them private) */
  bought?: number; boughtQty?: number; avgPrice?: number; realizedPnl?: number;
  costPct?: number; r?: number; rNote: string;
}
/** a value-weighted mean when every item has a weight, else a plain mean */
function mean(xs: { v: number; w?: number }[]) {
  if (!xs.length) return undefined;
  const weighted = xs.every((x) => x.w != null && x.w > 0);
  const W = weighted ? xs.reduce((a, x) => a + x.w!, 0) : xs.length;
  return xs.reduce((a, x) => a + x.v * (weighted ? x.w! : 1), 0) / W;
}
function instruments(trades: PublicTrade[], positionReturn: Record<string, number | null>): Instrument[] {
  const by = new Map<string, PublicTrade[]>();
  trades.forEach((t) => { const k = t.holdingId ?? t.ticker; by.set(k, [...(by.get(k) ?? []), t]); });
  return [...by.entries()].map(([key, ts]) => {
    const list = [...ts].sort((a, b) => b.date.localeCompare(a.date));
    const buys = list.filter((t) => t.side === "BUY"), sells = list.filter((t) => t.side === "SELL");
    const t0 = list[0];
    const held = buys.some((t) => t.status === "open") || (t0.holdingId != null && positionReturn[t0.holdingId] != null);
    const all = <K extends keyof PublicTrade>(xs: PublicTrade[], k: K) => xs.length > 0 && xs.every((t) => t[k] != null);
    const bought = all(buys, "value") ? buys.reduce((a, t) => a + t.value!, 0) : undefined;
    const boughtQty = all(buys, "quantity") ? buys.reduce((a, t) => a + t.quantity!, 0) : undefined;
    const avgPrice = all(buys, "price") && all(buys, "quantity") && boughtQty ? buys.reduce((a, t) => a + t.price! * t.quantity!, 0) / boughtQty : undefined;
    const realizedPnl = all(sells, "realizedPnl") ? sells.reduce((a, t) => a + t.realizedPnl!, 0) : undefined;
    const costPct = mean(list.filter((t) => t.costPct != null).map((t) => ({ v: t.costPct!, w: t.value })));
    // the asset's return: still held → the position's own return (the same figure as its card in Investments);
    // sold → its sales, all costs and the currency move included
    let r: number | undefined, rNote: string;
    const pos = t0.holdingId != null ? positionReturn[t0.holdingId] : null;
    if (held && pos != null) { r = pos; rNote = "Position return, still held"; }
    else if (held) { r = mean(buys.filter((t) => (t.netReturn ?? t.priceReturn) != null).map((t) => ({ v: (t.netReturn ?? t.priceReturn)!, w: t.value }))); rNote = "Buys to date, after costs"; }
    else { r = mean(sells.filter((t) => (t.netReturn ?? t.realizedReturn) != null).map((t) => ({ v: (t.netReturn ?? t.realizedReturn)!, w: t.value }))); rNote = "Round trip, all costs"; }
    return { key, ticker: t0.ticker, name: t0.name, holdingId: t0.holdingId, accent: t0.accent, currency: t0.currency, trades: list,
      buys: buys.length, sells: sells.length, first: list[list.length - 1].date, last: t0.date, held, bought, boughtQty, avgPrice, realizedPnl, costPct, r, rNote };
  }).sort((a, b) => Number(b.held) - Number(a.held) || b.last.localeCompare(a.last));
}
const monthYear = (d: string) => `${monthName(+d.slice(5, 7) - 1).slice(0, 3)} ${d.slice(0, 4)}`;
const dayMonth = (d: string) => (d.length >= 10 ? `${+d.slice(8, 10)} ${monthName(+d.slice(5, 7) - 1).slice(0, 3)} ${d.slice(0, 4)}` : monthYear(d));

/** an instrument's note (content/trade-notes.ts), e.g. why a test trade's return looks the way it does */
function Note({ ticker, className = "" }: { ticker: string; className?: string }) {
  const text = TRADE_NOTES[ticker];
  if (!text) return null;
  return (
    <p className={`flex gap-3 text-[12px] leading-relaxed text-mute ${className}`}>
      <span aria-hidden className="mt-[3px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-serif text-[11px] italic text-ice-deep ring-1 ring-inset ring-ice-deep/40">i</span>
      <span><span className="text-graphite-2">Note · </span>{text}</span>
    </p>
  );
}

/** one asset: its trades taken together, and — opened — each of them in a compact list */
function InstrumentCard({ it }: { it: Instrument }) {
  const [open, setOpen] = useState(false);
  const accent = it.accent ?? "#d9c09b";
  const period = it.first.slice(0, 7) === it.last.slice(0, 7) ? monthYear(it.last) : `${monthYear(it.first)} – ${monthYear(it.last)}`;
  const facts = [
    { k: "Trades", v: `${it.buys} buy${it.buys === 1 ? "" : "s"}${it.sells ? ` · ${it.sells} sell${it.sells === 1 ? "" : "s"}` : ""}` },
    { k: "Period", v: period },
    ...(it.bought != null ? [{ k: "Bought", v: money(it.bought, it.currency) }] : []),
    ...(it.avgPrice != null ? [{ k: "Avg price paid", v: money(it.avgPrice, it.currency) }] : []),
    ...(it.costPct != null ? [{ k: "Costs", v: pctFine(it.costPct) }] : []),
    ...(it.realizedPnl != null && it.sells ? [{ k: "Realised", v: moneySigned(it.realizedPnl, it.currency) }] : []),
  ];
  const panel = `trades-${it.key}`;
  return (
    <article data-instrument className="overflow-hidden rounded-[22px] border border-white/[0.07] bg-[linear-gradient(135deg,rgba(255,255,255,0.035),rgba(255,255,255,0.01))] transition-[border-color,box-shadow] duration-500 hover:border-ice-deep/35 hover:shadow-[0_28px_80px_-46px_rgba(217,192,155,.35)]">
      <div className="flex flex-col gap-5 p-5 md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_200px] md:items-center md:gap-8 md:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_230px]">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-serif text-[20px]"
            style={{ color: accent, background: `radial-gradient(circle at 30% 25%, ${accent}33, ${accent}0d 70%)`, boxShadow: `inset 0 0 0 1px ${accent}55` }}>
            {initialOf(it.name)}
          </span>
          <span className="flex min-w-0 flex-col gap-1.5">
            {it.holdingId
              ? <Link href={`/investments/${it.holdingId}`} data-cursor="View" className="truncate text-[16px] text-graphite transition-colors hover:text-lavender-deep">{it.name}</Link>
              : <span className="truncate text-[16px] text-graphite">{it.name}</span>}
            <span className="flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-mute">
              {it.ticker}
              <span className={`rounded-full px-2 py-0.5 text-[9px] tracking-[0.18em] ring-1 ring-inset ${it.held ? "text-gain ring-gain/35" : "text-mute ring-white/15"}`}>{it.held ? "Held" : "Sold"}</span>
            </span>
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
          {facts.map((f) => (
            <div key={f.k} className="flex min-w-0 flex-col gap-1">
              <dt className="text-[10px] uppercase tracking-[0.18em] text-mute">{f.k}</dt>
              <dd className="tnum truncate text-[13px] text-graphite-2">{f.v}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-end justify-between gap-4 md:flex-col md:items-end md:justify-center md:gap-1 md:text-right">
          {it.r != null
            ? <Ticker value={it.r} kind="pctSigned" className={`font-serif text-[clamp(30px,2.6vw,40px)] leading-none ${tone(it.r)}`} />
            : <span className="text-[12px] text-mute">Return not available</span>}
          <span className="text-[11px] tracking-[0.04em] text-mute">{it.rNote}</span>
        </div>
      </div>
      <Note ticker={it.ticker} className="border-t border-white/[0.06] px-5 py-4 md:px-7" />
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between border-t border-white/[0.06] px-5 py-3 text-[11px] uppercase tracking-[0.18em] text-mute transition-colors hover:text-graphite md:px-7">
        <span>{open ? "Hide" : "Show"} the {it.trades.length} trade{it.trades.length === 1 ? "" : "s"}</span>
        <span aria-hidden className={`transition-transform duration-300 ${open ? "rotate-180" : ""}`}>↓</span>
      </button>
      {open && (
        <ul id={panel} className="flex flex-col border-t border-white/[0.06]">
          {it.trades.map((t) => {
            const o = outcome(t);
            const size = [t.quantity != null ? `${num(t.quantity)} ${t.quantity === 1 ? "share" : "shares"}` : null, t.price != null ? `at ${money(t.price, t.currency)}` : null, t.value != null ? money(t.value, t.currency) : null].filter(Boolean).join(" · ");
            return (
              <li key={t.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-white/[0.04] px-5 py-3 last:border-b-0 md:grid-cols-[120px_70px_minmax(0,1fr)_120px] md:px-7">
                <span className="tnum text-[13px] text-graphite-2">{dayMonth(t.date)}</span>
                <span className={`order-first text-[10px] uppercase tracking-[0.18em] md:order-none ${t.side === "BUY" ? "text-gain" : "text-loss"}`}>{t.side === "BUY" ? "Buy" : "Sell"}</span>
                <span className="tnum order-last col-span-3 truncate text-[12px] text-mute md:order-none md:col-span-1">{size || (t.costPct != null ? `Costs ${pctFine(t.costPct)}` : "")}</span>
                <span className={`tnum text-right text-[14px] ${o.r == null ? "text-mute" : tone(o.r)}`}>{o.r == null ? "—" : pct(o.r, true)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

/**
 * TRADES — every buy and sell, in two views behind a switch:
 *   By instrument (default)  one card per asset: its buys and sells together, the period, amounts and average price
 *                            when public, costs, and its return (the position's own return while held; the round trip
 *                            once sold); each card opens to list its trades
 *   Timeline                 every trade as a ticket on a timeline, newest first, filterable by side
 * Choreography: the KPI tiles assemble; the timeline's spine draws downward with the scroll; as each ticket enters,
 * its node pops on the spine, the ticket slides in from the right, its move bar grows out from the entry price with
 * the end dot riding it, and the return counts up. A filter change re-deals the tickets quickly.
 */
export default function Trades({ trades, asOf, costs: total = null, positionReturn = {} }: { trades: PublicTrade[]; asOf: string; costs?: { pct: number; commissionPct: number; fxPct: number } | null; positionReturn?: Record<string, number | null> }) {
  const [view, setView] = useState<View>("INSTRUMENT");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [all, setAll] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  const shown = useMemo(() => trades.filter((t) => filter === "ALL" || t.side === filter), [trades, filter]);
  const visible = all ? shown : shown.slice(0, PAGE);
  const months = useMemo(() => {
    const m = new Map<string, PublicTrade[]>();
    visible.forEach((t) => { const k = t.date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), t]); });
    return [...m.entries()];
  }, [visible]);
  const assets = useMemo(() => instruments(trades, positionReturn), [trades, positionReturn]);
  // a note shows once on the timeline: under that instrument's newest ticket in view
  const noted = useMemo(() => { const seen = new Set<string>(), ids = new Set<string>(); shown.forEach((t) => { if (!seen.has(t.ticker)) { seen.add(t.ticker); ids.add(t.id); } }); return ids; }, [shown]);
  const scale = Math.max(0.1, ...trades.map((t) => Math.abs(t.priceReturn ?? 0)));

  const buys = trades.filter((t) => t.side === "BUY");
  const sells = trades.length - buys.length;
  const scored = trades.map((t) => ({ t, r: outcome(t).r })).filter((x): x is { t: PublicTrade; r: number } => x.r != null);
  const best = [...scored].sort((a, b) => b.r - a.r)[0];
  const priced = buys.filter((t) => t.priceReturn != null);

  const stats: { label: string; v: string; hint?: string; r?: number }[] = [
    { label: "Trades", v: String(trades.length), hint: `${buys.length} buy${buys.length === 1 ? "" : "s"} · ${sells} sell${sells === 1 ? "" : "s"} · ${new Set(trades.map((t) => t.ticker)).size} instruments` },
    ...(priced.length ? [{ label: "Buys in profit", v: `${priced.filter((t) => (t.netReturn ?? t.priceReturn!) > 0).length} of ${priced.length}`, hint: "After costs, today or when sold" }] : []),
    ...(best ? [{ label: "Best trade", v: `${best.t.ticker} ${pct(best.r, true)}`, hint: best.t.side === "BUY" ? (best.t.status === "open" ? "Still held" : "Since sold") : "Sale, after costs", r: best.r }] : []),
    ...(total ? [{ label: "Trading costs", v: pctFine(total.pct), hint: total.fxPct > 0 ? `of all traded · commission ${pctFine(total.commissionPct)} + FX ${pctFine(total.fxPct)} · excl. FX spread` : "of all traded · commissions · excl. FX spread" }] : []),
  ];

  useGSAP(() => {
    const el = root.current;
    if (!el || reducedMotion()) return;
    const tickets = gsap.utils.toArray<HTMLElement>("[data-ticket]", el);
    const months = gsap.utils.toArray<HTMLElement>("[data-month]", el);
    const animateTicket = (tk: HTMLElement, tl: gsap.core.Timeline, at = 0) => {
      tl.from(tk.querySelector("[data-node]"), { scale: 0, duration: 0.6, ease: "back.out(2.4)" }, at)
        .from(tk.querySelector("[data-card]"), { x: 48, autoAlpha: 0, duration: 1.1, ease: "expo.out" }, at)
        .from(tk.querySelectorAll("[data-bar]"), { scaleX: 0, duration: 1.3, ease: "expo.out" }, at + 0.25)
        .from(tk.querySelectorAll("[data-dot]"), { autoAlpha: 0, duration: 0.4 }, at + 0.35);
    };
    const cards = gsap.utils.toArray<HTMLElement>("[data-instrument]", el);
    if (cards.length) gsap.from(cards, { y: 24, autoAlpha: 0, duration: 0.9, ease: "expo.out", stagger: 0.07, scrollTrigger: first.current ? { trigger: cards[0], start: "top 90%", once: true } : undefined });
    if (view === "INSTRUMENT") { first.current = false; return; }
    if (first.current) {
      first.current = false;
      const spine = el.querySelector("[data-spine-fill]");
      if (spine) gsap.fromTo(spine, { scaleY: 0 }, { scaleY: 1, ease: "none", scrollTrigger: { trigger: el.querySelector("[data-timeline]"), start: "top 75%", end: "bottom 60%", scrub: 0.4 } });
      months.forEach((m) => gsap.from(m, { y: 16, autoAlpha: 0, duration: 1, ease: "expo.out", scrollTrigger: { trigger: m, start: "top 90%", once: true } }));
      tickets.forEach((tk) => animateTicket(tk, gsap.timeline({ scrollTrigger: { trigger: tk, start: "top 90%", once: true } })));
    } else {
      const tl = gsap.timeline();
      gsap.from(months, { autoAlpha: 0, duration: 0.4 });
      tickets.forEach((tk, i) => animateTicket(tk, tl, i * 0.06));
    }
  }, { scope: root, dependencies: [view, filter, all] });

  return (
    <div ref={root} className="flex flex-col gap-10">
      <Assemble as="dl" className={`grid grid-cols-2 gap-px ${["md:grid-cols-1", "md:grid-cols-2", "md:grid-cols-3", "md:grid-cols-4"][stats.length - 1]} overflow-hidden rounded-[28px] bg-white/[0.06]`}>
        {stats.map((s, i) => (
          <div key={s.label} data-tile className={`flex flex-col gap-2 bg-[#0e1012] p-6 ${i === stats.length - 1 && stats.length % 2 ? "col-span-2 md:col-span-1" : ""}`}>
            <dt className="label">{s.label}</dt>
            <dd className={`tnum font-serif text-[clamp(26px,2.4vw,34px)] leading-none ${s.r == null ? "" : tone(s.r)}`}>{s.v}</dd>
            {s.hint && <dd className="text-[12px] text-mute">{s.hint}</dd>}
          </div>
        ))}
      </Assemble>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="group" aria-label="Show trades" className="flex gap-1 rounded-full bg-white/[0.04] p-1 ring-1 ring-inset ring-white/[0.06]">
          {VIEWS.map((v) => (
            <button key={v.key} type="button" aria-pressed={view === v.key} onClick={() => { setView(v.key); setAll(false); }}
              className={`h-9 rounded-full px-4 text-[11px] uppercase tracking-[0.14em] transition-colors ${view === v.key ? "bg-graphite text-pearl" : "text-mute hover:text-graphite"}`}>
              {v.label}
            </button>
          ))}
        </div>
        {view === "TIMELINE" && <div role="group" aria-label="Filter trades" className="flex gap-1 rounded-full bg-white/[0.04] p-1 ring-1 ring-inset ring-white/[0.06]">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setAll(false); }}
              className={`h-9 rounded-full px-4 text-[11px] uppercase tracking-[0.14em] transition-colors ${filter === f.key ? "bg-graphite text-pearl" : "text-mute hover:text-graphite"}`}>
              {f.label}
            </button>
          ))}
        </div>}
      </div>

      {view === "INSTRUMENT" && (
        <div className="flex flex-col gap-4">
          {assets.length === 0 && <p className="py-10 text-mute">No trades yet.</p>}
          {assets.map((it) => <InstrumentCard key={it.key} it={it} />)}
        </div>
      )}

      {view === "TIMELINE" && <>
      <div data-timeline className="relative">
        {/* the spine: a faint rail, and a champagne line drawn over it by the scroll */}
        <span aria-hidden className="absolute bottom-0 left-[7px] top-2 w-px bg-white/[0.07] md:left-[139px]" />
        <span data-spine-fill aria-hidden className="absolute bottom-0 left-[7px] top-2 w-px origin-top bg-gradient-to-b from-[#d9c09b] via-[#d9c09b]/60 to-[#d9c09b]/10 md:left-[139px]" />

        {months.length === 0 && <p className="py-10 pl-8 text-mute md:pl-[176px]">No {filter === "BUY" ? "buys" : "sells"} yet.</p>}
        <div className="flex flex-col gap-12">
          {months.map(([month, rows]) => (
            <section key={month} aria-label={`${monthName(+month.slice(5, 7) - 1)} ${month.slice(0, 4)}`} className="relative flex flex-col gap-4 md:flex-row md:gap-0">
              <h4 data-month className="flex items-baseline gap-3 pl-8 md:sticky md:top-28 md:w-[112px] md:shrink-0 md:flex-col md:items-start md:gap-1 md:self-start md:pl-0">
                <span className="font-serif text-[30px] italic leading-none text-graphite md:text-[40px]">{monthName(+month.slice(5, 7) - 1)}</span>
                <span className="tnum text-[11px] uppercase tracking-[0.22em] text-ice-deep">{month.slice(0, 4)}</span>
              </h4>
              <ul className="flex min-w-0 flex-1 flex-col gap-4 md:pl-[64px]">
                {rows.map((t) => (
                  <li key={t.id} data-ticket className="relative pl-8 md:pl-0">
                    <span data-node aria-hidden className="absolute left-[7px] top-1/2 -translate-x-1/2 -translate-y-1/2 md:left-[-37px]">
                      <span className={`block h-[11px] w-[11px] rounded-full ring-4 ring-pearl ${t.side === "BUY" ? "bg-[#d9c09b]" : "bg-[#d99a91]"}`} />
                    </span>
                    <div data-card><Ticket t={t} scale={scale} asOf={asOf} />{noted.has(t.id) && <Note ticker={t.ticker} className="px-2 pt-3" />}</div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>

      {shown.length > PAGE && (
        <button type="button" onClick={() => setAll((a) => !a)}
          className="mx-auto h-11 rounded-full px-6 text-[11px] uppercase tracking-[0.18em] text-graphite-2 ring-1 ring-inset ring-white/[0.1] transition-colors hover:text-lavender-deep">
          {all ? "Show fewer" : `Show all ${shown.length} trades`}
        </button>
      )}
      </>}
    </div>
  );
}
