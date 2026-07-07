# Nifty 50 Daily Signals

A mobile-friendly dashboard that shows **technical signals and tagged news** for all Nifty 50
stocks. It does **not** predict prices or tell you what to buy — it surfaces patterns
(RSI, moving-average crossovers, volume spikes, 52-week highs/lows) in plain language, plus
market/geopolitical headlines tagged to the sectors they're most likely to affect, so you can
do faster, better-informed research.

Data sources are free and unofficial: Yahoo Finance's public chart endpoint (delayed quotes,
`.NS` tickers) and public RSS feeds (Economic Times, Moneycontrol, Livemint, Reuters). No
broker account, API key, or paid data feed required — and nothing here connects to your
Zerodha account.

## What it does

- Pulls ~1 year of daily price/volume history for all 50 Nifty constituents
- Computes RSI(14), SMA20/50/200, volume-vs-average, 52-week high/low proximity
- Flags notable signals per stock with a plain-English "why", e.g. *"14-day RSI is 27.4 —
  historically this zone has often preceded a bounce, but can also mean the downtrend is
  strong and continuing."*
- Pulls recent market news and geopolitical/macro headlines, tags each headline to the
  sector(s) it's most relevant to (keyword-based heuristic, not perfect)
- Renders as a mobile-first single page: today's top signals, full sortable list, per-stock
  detail sheet with a 60-day price chart, news feed
- Caches responses in the browser for 30 minutes so you're not hammering free data sources

## What it deliberately does NOT do

- No "buy this stock" or "best bet today" verdict — every signal is labeled with what it
  is and why it's flagged, not a recommendation
- No price prediction — chart patterns describe what already happened, not what will happen next
- No brokerage integration — this only reads public data

## Deploy to Netlify

The functions need `npm install` to run (for `fast-xml-parser`), so the easiest path is
connecting a GitHub repo rather than a drag-and-drop folder deploy:

1. Push this folder to a new GitHub repository:
   ```bash
   cd nifty-dashboard
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<you>/nifty-dashboard.git
   git push -u origin main
   ```
2. In Netlify: **Add new site → Import an existing project → GitHub** → pick the repo.
3. Build settings should auto-fill from `netlify.toml`:
   - Publish directory: `public`
   - Functions directory: `netlify/functions`
   - Build command: `npm install`
4. Deploy. Netlify will give you a URL like `https://your-site.netlify.app`.
5. On your phone, open that URL in the browser → menu → **Add to Home Screen**. It'll behave
   like an app icon (uses the included `manifest.json`).

No environment variables or API keys are needed for the free-tier setup described here.

## Local testing

```bash
npm install -g netlify-cli
cd nifty-dashboard
npm install
netlify dev
```
This runs the functions and static site together at `http://localhost:8888`.

## Known limitations (be aware of these)

- **Yahoo Finance's endpoint is unofficial.** It can change or rate-limit without notice.
  If `/api/quotes` starts failing, that's the most likely cause — the fix is usually just
  waiting, or swapping in a different free/paid data provider in `netlify/functions/quotes.js`.
- **RSS feed URLs can move.** If a feed in `netlify/functions/news.js` returns errors,
  check the publisher's current RSS URL and update it there.
- **News→sector tagging is a simple keyword match**, not real NLP. Treat it as a rough
  filter, not a precise classification.
- **Data is delayed**, not real-time — fine for a once-a-day research habit, not for
  intraday trading.
- The Nifty 50 constituent list in `netlify/functions/nifty50.js` is current as of this
  build and will need occasional manual updates when index constituents change.

## Nothing here is investment advice

This tool organizes public information. It doesn't know your risk tolerance, portfolio,
or goals, and it can't predict the market. Use it to speed up your own research, not to
replace your judgment.
