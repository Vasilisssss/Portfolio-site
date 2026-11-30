# Personal investment portfolio: Inside the Investment Headquarters

My own investments: what I own, how my capital is allocated, how it has performed, and how I think about investing.
A scroll-driven journey: scrolling walks you up to a headquarters at blue hour, through its doors, onto the trading
floor and on through four photographic rooms. Every section on the page moves with the scroll.

| Chapter | Where | Real content |
|---|---|---|
| I · Headquarters | The walk: plaza → portal → doors → trading floor (scroll is the playhead, both ways) | Headline, portfolio value |
| II · The Capital Engine | Market screens reflected in dark glass | Invested capital, value, P/L, overview |
| III · The Investment Gallery | Steel monoliths on a black stone plinth | Holdings, allocation |
| IV · The Performance Gallery | A line of light on a walnut wall | Performance |
| V · The Final Reveal | The skyline above the clouds, then **The Window** — the whole journey replayed through one frame | Strategy, experience, about |

How it is made:
- `public/media/journey/` — the walk: 131 WebP frames (full size and 854×480) cut from two approved video clips,
  with `manifest.json` (frames, the join, the frame where the doors are passed). The source clips and the script that
  cut them (`media-src/`, `tools/media/frames.mjs`) were removed from the working tree; restore them with
  `git checkout 736b429 -- media-src tools/media docs/headquarters-media-handoff.md`.
- `public/scenes/` — the four rooms and the closing shot, each wide/tall at two sizes; `manifest.json` gives each
  room's fly-in point (`zoomOrigin`) and subject position for portrait crops (`focusX`).
- `components/journey/` — one fixed WebGL2 stage behind the page (`stage.ts`: cover-fit, push, radial blur, aperture,
  grade, vignette, grain; Canvas2D fallback), the frame loader (`sequence.ts`), the conductor that maps scroll to the
  walk and the rooms (`Journey.tsx`), the chapter cards (`Chapter.tsx`) and **The Window** (`ViewingWindow.tsx`).
- `components/motion/` — the shared motion system (masked headlines with drift and velocity skew, fade-rise,
  clip reveals, assembling grids, stacked sheets, drifting type, text-roll links) on GSAP + ScrollTrigger + Lenis.
- `?qa` exposes deterministic test hooks (`window.__journey`).

Live at **https://vasilisssss.github.io/Portfolio-site/**

Next.js 16 (App Router, **static export**) · TypeScript · Tailwind CSS 4 · WebGL2 · GSAP + ScrollTrigger + SplitText · Framer Motion · Lenis · Geist / Geist Mono / Instrument Serif

## Sections

01 Overview · 02 My investments (one page per holding) · 03 Asset allocation · 04 Performance · 05 Trades · Investment strategy · Experience · About

## Where things live

| What | File |
|---|---|
| Portfolio data (holdings, FX, month-end history) | `data/portfolio.json` (committed and **public**) |
| What the site reveals (amounts, quantities, prices, dates, holdings, sections) | `content/privacy.ts` |
| **All financial calculations, the single source of truth** | `lib/portfolio.ts` |
| Privacy filter (the only data that reaches the browser) | `lib/public.ts` |
| Name, hero text, strategy, about, contact | `content/profile.ts` |

## How figures are defined (`lib/portfolio.ts`)

- **Total portfolio value**: the sum of every position at current price × FX.
- **Invested capital**: net deposits (deposits − withdrawals) from the history; cost basis is used only when there is no history.
- **Profit / loss**: total value − invested capital. It splits into *open positions* (Σ value − cost basis) and *fees, FX & cash*.
- **Total return**: profit / loss ÷ invested capital.
- **Money-weighted return**: the IRR of the deposits/withdrawals and today's value, per year. Shown only once the first
  deposit is a year old: over a shorter span a small early deposit stretches it out of shape. Uses the dated `flows` written by the IBKR update when they add up
  to net deposits; otherwise deposits are dated mid-way between the month-end history points.
- **Time-weighted return**: from the broker (`twr` on history points); otherwise Modified Dietz. Deposits never count as performance.
- The last history point is valued exactly like the headline total, so every chart ends on the same number.

Every section reads these values. Nothing is estimated, and fields that aren't in the data are not shown.

## Updating the data

**Automatic (daily, free):** `.github/workflows/ibkr-daily.yml` reads an IBKR Flex Query, checking five times a night
after New York closes (the day's closing figures, every market), updates `data/portfolio.json` with `tools/ibkr/flex-update.mjs` and
redeploys. Trades, deposits and anything that does not add up are never published automatically: the run opens an
issue instead. One-time setup: `docs/ibkr-flex-setup.md`.

**Private view and encrypted data:** amounts are hidden on the public site; the full figures are in an encrypted,
password-protected private view, and the data file is stored encrypted. See `docs/private-view.md`.

**By hand:** edit `data/portfolio.json` (format in `data/README.md`) and merge it into `cinematic-redesign`. The site
redeploys automatically.

**Keeping data out of the public repo (optional):** store the JSON in a repository secret named `PORTFOLIO_JSON`.
A build that is given it uses it instead of `data/portfolio.json` (the release workflow would need to pass it to `npm run build:pages`). For local builds, `data/portfolio.private.json` does the same
(it is git-ignored).

## Deployment: GitHub Pages

The live site is built from the **`cinematic-redesign`** branch. `.github/workflows/cinematic-redesign-checks.yml` runs on
every push to it (and on manual dispatch): `npm ci`, typecheck, `npm run build:pages` (static export under `/Portfolio-site`),
then publishes `out/` to the `gh-pages` branch. Changes arrive as pull requests into `cinematic-redesign`.
Pages serves that branch (Settings › Pages › Deploy from a branch › `gh-pages` / root). No server is involved.

```bash
npm install
npm run dev            # http://localhost:3000
npm run build:pages    # the exact build CI runs → out/
```

## Performance and accessibility

- The walk is a sequence of small WebP frames (full size on desktop, 854×480 on phones and Save-Data), fetched
  nearest-the-playhead first; only a window of frames around the playhead is decoded. The opening curtain stays up
  until the first stretch of the walk is fetched, decoded and drawn (at least 1.6 s, at most 5 s), so the first
  scroll never waits on the network.
- The stage redraws only when something changes, caps its pixel density (≤ 2×, ≤ 4.5 MP) and hides itself where no
  chapter window is on screen. The poster is server-rendered as the first frame.
- `prefers-reduced-motion`: no curtain, no smooth scrolling, no scrubbing; the hero shows its still poster.
- No WebGL2: the same stage runs on Canvas2D.
- The stage receives images only; figures come from the privacy-filtered view, so the privacy settings still hold.
- Server-rendered text, semantic landmarks, keyboard-operable charts and tabs, and visible focus.
