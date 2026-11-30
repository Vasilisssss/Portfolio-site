"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { gsap, useGSAP, reducedMotion } from "@/components/motion/gsap";
import Assemble from "@/components/motion/Assemble";
import type { PublicTrade } from "@/lib/public";
import { money, moneySigned, monthName, num, pct } from "@/lib/format";

type Filter = "ALL" | "BUY" | "SELL";
const FILTERS: { key: Filter; label: string }[] = [{ key: "ALL", label: "All" }, { key: "BUY", label: "Buys" }, { key: "SELL", label: "Sells" }];
const PAGE = 12;
const ZERO = 0.0005;
const tone = (r: number) => (r > ZERO ? "text-gain" : r < -ZERO ? "text-loss" : "text-graphite-2");
const monthLabel = (d: string) => `${monthName(+d.slice(5, 7) - 1)} ${d.slice(0, 4)}`;

function Row({ t }: { t: PublicTrade }) {
  const buy = t.side === "BUY";
  const day = t.date.length >= 10 ? String(+t.date.slice(8, 10)) : "";
  const detail = [
    t.quantity != null ? `${num(t.quantity)} ×` : null,
    t.price != null ? money(t.price, t.currency) : null,
    t.value != null ? `= ${money(t.value, t.currency)}` : null,
  ].filter(Boolean).join(" ");
  const name = (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-[15px] text-graphite transition-colors group-hover:text-lavender-deep">{t.name}</span>
      <span className="tnum truncate text-[11px] uppercase tracking-[0.16em] text-mute">
        <span className={`md:hidden ${buy ? "text-gain" : "text-loss"}`}>{buy ? "Buy" : "Sell"} · </span>
        {t.ticker}{t.commission != null && ` · fee ${money(t.commission, t.currency)}`}
      </span>
    </span>
  );
  const body = (
    <>
      <span className="tnum font-serif text-[26px] leading-none text-graphite-2">{day || "·"}</span>
      <span className={`hidden justify-self-start rounded-full px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] ring-1 ring-inset md:inline-block ${buy ? "text-gain ring-gain/35" : "text-loss ring-loss/35"}`}>
        {buy ? "Buy" : "Sell"}
      </span>
      {name}
      {/* phones: price and result stacked on the right; from md up they are columns of their own */}
      <span className="flex flex-col items-end gap-1 md:contents">
        <span className="tnum text-right text-[13px] text-graphite-2">{detail}</span>
        <span className="tnum text-right text-[13px]">
          {t.realizedReturn != null && (
            <span className={tone(t.realizedReturn)}>
              {pct(t.realizedReturn, true)}{t.realizedPnl != null && <span className="text-mute"> · {moneySigned(t.realizedPnl, t.currency)}</span>}
            </span>
          )}
        </span>
      </span>
    </>
  );
  const cls = "group grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-x-4 rounded-2xl px-3 py-4 transition-colors hover:bg-white/[0.035] md:grid-cols-[48px_72px_minmax(0,1.4fr)_minmax(0,1fr)_140px]";
  return (
    <li data-row>
      {t.holdingId ? <Link href={`/investments/${t.holdingId}`} data-cursor="View" className={cls}>{body}</Link> : <div className={cls}>{body}</div>}
    </li>
  );
}

/**
 * The trade log: every buy and sell, newest first, grouped by month.
 * Choreography: the summary tiles rise in; rows arrive in sequence as the ledger enters, and again (quickly) after a
 * filter change or "show all", so the list visibly re-sorts rather than jumping.
 */
export default function Trades({ trades }: { trades: PublicTrade[] }) {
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

  const buys = trades.filter((t) => t.side === "BUY").length;
  const sells = trades.length - buys;
  const instruments = new Set(trades.map((t) => t.ticker)).size;
  const closed = trades.filter((t) => t.realizedReturn != null);
  const stats = [
    { label: "Trades", v: String(trades.length) },
    { label: "Buys · sells", v: `${buys} · ${sells}` },
    { label: "Instruments", v: String(instruments) },
    { label: "Sales in profit", v: closed.length ? `${closed.filter((t) => t.realizedReturn! > 0).length} of ${closed.length}` : "—" },
  ];

  useGSAP(() => {
    const el = root.current;
    if (!el || reducedMotion()) return;
    const rows = el.querySelectorAll<HTMLElement>("[data-row], [data-month]");
    if (first.current) {
      // like the monthly-returns table: each row fades up as it enters, the month rule draws from the left
      first.current = false;
      rows.forEach((r) => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: r, start: "top 92%", once: true } });
        tl.from(r, { autoAlpha: 0, y: 14, duration: 0.9, ease: "expo.out" });
        const rule = r.querySelector("[data-rule]");
        if (rule) tl.from(rule, { scaleX: 0, transformOrigin: "0% 50%", duration: 1.2, ease: "expo.out" }, 0.1);
      });
    } else {
      gsap.from(rows, { y: 10, autoAlpha: 0, duration: 0.5, ease: "power3.out", stagger: 0.02 });
    }
  }, { scope: root, dependencies: [filter, all] });

  return (
    <div ref={root} className="flex flex-col gap-6">
      <Assemble as="dl" className="grid grid-cols-2 gap-px md:grid-cols-4 overflow-hidden rounded-[28px] bg-white/[0.06]">
        {stats.map((s) => (
          <div key={s.label} data-tile className="flex flex-col gap-2 bg-[#0e1012] p-6">
            <dt className="label">{s.label}</dt>
            <dd className="tnum font-serif text-[clamp(26px,2.4vw,34px)] leading-none">{s.v}</dd>
          </div>
        ))}
      </Assemble>

      <div className="glass flex flex-col gap-4 rounded-[28px] p-4 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 px-1">
          <h3 className="label">Trade log · newest first</h3>
          <div role="group" aria-label="Filter trades" className="flex gap-1 rounded-full bg-white/[0.04] p-1 ring-1 ring-inset ring-white/[0.06]">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setAll(false); }}
                className={`h-9 rounded-full px-4 text-[11px] uppercase tracking-[0.14em] transition-colors ${filter === f.key ? "bg-graphite text-pearl" : "text-mute hover:text-graphite"}`}>
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div data-ledger className="flex flex-col gap-2">
          {months.length === 0 && <p className="px-3 py-8 text-mute">No {filter === "BUY" ? "buys" : "sells"} yet.</p>}
          {months.map(([month, rows]) => (
            <section key={month} aria-label={monthLabel(month)}>
              <h4 data-month className="tnum relative px-3 pb-2 pt-5 text-[11px] uppercase tracking-[0.22em] text-ice-deep">
                {monthLabel(month)}
                <span data-rule aria-hidden className="absolute inset-x-3 bottom-0 h-px bg-white/[0.08]" />
              </h4>
              <ul className="flex flex-col divide-y divide-white/[0.04]">
                {rows.map((t) => <Row key={t.id} t={t} />)}
              </ul>
            </section>
          ))}
        </div>

        {shown.length > PAGE && (
          <button type="button" onClick={() => setAll((a) => !a)}
            className="mx-auto mt-2 h-10 rounded-full px-5 text-[11px] uppercase tracking-[0.18em] text-graphite-2 ring-1 ring-inset ring-white/[0.1] transition-colors hover:text-lavender-deep">
            {all ? "Show fewer" : `Show all ${shown.length} trades`}
          </button>
        )}
      </div>
      <p className="max-w-[720px] px-1 text-[13px] leading-[1.7] text-mute">
        Executed trades from my broker, updated daily. A sale&apos;s result is its realised return on cost, after commissions on both sides. Currency conversions are left out.
      </p>
    </div>
  );
}
