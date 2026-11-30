"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { gsap, useGSAP, reducedMotion } from "@/components/motion/gsap";
import Assemble from "@/components/motion/Assemble";
import Ticker from "@/components/ui/Ticker";
import type { PublicTrade } from "@/lib/public";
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

/**
 * TRADES — every buy and sell as a ticket on a timeline, newest first.
 * Choreography: the KPI tiles assemble; the timeline's spine draws downward with the scroll; as each ticket enters,
 * its node pops on the spine, the ticket slides in from the right, its move bar grows out from the entry price with
 * the end dot riding it, and the return counts up. A filter change re-deals the tickets quickly.
 */
export default function Trades({ trades, asOf, costs: total = null }: { trades: PublicTrade[]; asOf: string; costs?: { pct: number; commissionPct: number; fxPct: number } | null }) {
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
  }, { scope: root, dependencies: [filter, all] });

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
        <span className="label">The ledger · newest first</span>
        <div role="group" aria-label="Filter trades" className="flex gap-1 rounded-full bg-white/[0.04] p-1 ring-1 ring-inset ring-white/[0.06]">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setAll(false); }}
              className={`h-9 rounded-full px-4 text-[11px] uppercase tracking-[0.14em] transition-colors ${filter === f.key ? "bg-graphite text-pearl" : "text-mute hover:text-graphite"}`}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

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
                    <div data-card><Ticket t={t} scale={scale} asOf={asOf} /></div>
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
    </div>
  );
}
