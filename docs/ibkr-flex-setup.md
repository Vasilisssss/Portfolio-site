# Daily IBKR data: one-time setup (about 10 minutes)

The site updates itself every weekday from an Interactive Brokers **Flex Query**: a free, read-only statement that
GitHub fetches with a token. No server, no login, no cost. The workflow is `.github/workflows/ibkr-daily.yml`, the
script `tools/ibkr/flex-update.mjs`.

IBKR renames menus from time to time; if a label below differs slightly, look for the closest match.

## 1. Create the Flex Query (IBKR Portal)

1. Log in to the IBKR Portal → **Performance & Reports** → **Flex Queries**.
2. Under **Activity Flex Query**, click **+** (Create).
3. **Query name:** `portfolio-site`.
4. Add these **sections**, each with the fields listed (ticking *Select All* is fine too):
   - **Open Positions**: Options **Summary**. Fields: Currency, FX Rate To Base, Asset Class, Symbol, Quantity,
     Mark Price, Cost Basis Price, Level of Detail, Report Date.
   - **Cash Report**: Options: tick **Currency Breakout** and **Base Currency Summary**. Fields: Currency, Ending Cash.
   - **Change in NAV**: Fields: From Date, To Date, Starting Value, Deposits & Withdrawals, Ending Value, **TWR**.
   - **Net Asset Value (NAV) in Base**: Fields: Report Date, Total.
   - **Cash Transactions** (for the money-weighted return): Options **Deposits & Withdrawals**, Level of detail
     **Detail**. Fields: Currency, FX Rate To Base, Date/Time, Amount, Type, Level of Detail. Optional: without it
     the site dates deposits from the month-end history, which is less precise.
   - **Trades** (for the Trades section): Options **Execution**. Fields: Currency, FX Rate To Base, Asset Class,
     Symbol, Description, Trade ID, Trade Date, Quantity, Trade Price, IB Commission, Realized P/L (FIFO), Buy/Sell,
     Level of Detail. Currency conversions are left out automatically.
5. **Delivery configuration**: Format **XML**, Period **Year to Date**.
6. **General configuration**: Date format **yyyyMMdd**; leave the rest as default.
7. **Save**. In the list of Flex Queries, note the **Query ID** (a number) next to `portfolio-site`.

## 2. Turn on the Flex Web Service (IBKR Portal)

1. Same page (**Performance & Reports → Flex Queries**), click the gear / **Flex Web Service Configuration**.
2. **Enable** it and **generate a token**. Choose the longest validity offered (up to 1 year) and put the expiry date
   in your calendar: the daily update stops (and the workflow fails visibly) when it expires.
3. Copy the **token**. Leave the IP restriction empty (GitHub's servers change address).

The token can only download statements for queries in your account. It cannot trade or move money.

## 3. Add both to GitHub (repository secrets)

1. github.com/Vasilisssss/Portfolio-site → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
2. Name `IBKR_FLEX_TOKEN`, value: the token. Save.
3. **New repository secret** again: name `IBKR_FLEX_QUERY_ID`, value: the Query ID. Save.

Secrets are encrypted and never shown in logs or on the site.

## 4. First run

**Actions** → **Daily IBKR data** → **Run workflow** (branch `cinematic-redesign`) → **Run workflow**. After a minute or two:

- **green**: the data was updated (or was already current) and the site redeploys a few minutes later;
- **red, with a new issue "needs review"**: the statement looked wrong (totals that do not add up, a large jump in
  return, the wrong period). Nothing was published; the issue says why. Once checked, run the workflow again with
  **publish anyway** ticked (a wrong period has to be fixed in IBKR instead).

Trades, deposits and withdrawals, and new or sold positions are **published automatically**. Each time, GitHub
notifies you with an issue (opened and closed at once) listing what changed, never amounts. New positions get their
name, class, currency and region from IBKR; give them a display name, industry and a note in `data/holdings.json`.

From then on it runs by itself the morning after each trading day: Tue–Sat 07:47, 10:47 and 14:47 UTC.
IBKR builds one statement per day, covering every market you hold, overnight: in a week of runs (25 Nov – 2 Dec 2026)
it appeared between 04:16 and 07:42 UTC the next morning. The first check that finds it publishes the day's closing
figures.
If IBKR has not finished the statement yet, the next run picks it up.

## Describing your positions: data/holdings.json

Each position's public description (display name, asset class, region, industry, a note, purchase date, the
`brand`, `accent` colour and `art` style (burst, rings, orbit, petals, facets, dots, waves) of its card, and `"public": false` to show it only as "Undisclosed")
lives in `data/holdings.json`, a plain file with **no amounts**.
Edit it on GitHub (open the file, ✏️, commit to `cinematic-redesign`); the site rebuilds by itself.
The amounts stay in the encrypted data file.

## What it changes

Only `data/portfolio.json`: mark prices, quantities and average cost, the USD→EUR rate, cash, and the latest history
point (NAV, cumulative net deposits, cumulative time-weighted return from the statement's TWR, chained across years).
At the start of a month the previous month's last business day stays as that month's point.
When a run changes anything it also records the time (`updatedAt`, UTC), shown on the front page under the total return as
"Updated …" in the visitor's own time zone.
