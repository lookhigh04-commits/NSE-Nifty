const { NIFTY50 } = require("./nifty50");

// ---- indicator helpers -----------------------------------------------

function sma(values, period) {
  if (values.length < period) return null;
  const slice = values.slice(values.length - period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

function rsi(closes, period = 14) {
  if (closes.length < period + 1) return null;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function avgVolume(volumes, period = 20) {
  if (volumes.length < period) return null;
  const slice = volumes.slice(volumes.length - period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

function pctChange(a, b) {
  if (a == null || b == null || b === 0) return null;
  return ((a - b) / b) * 100;
}

// ---- Yahoo Finance fetch ------------------------------------------------

async function fetchHistory(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=1y&interval=1d`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; NiftyDailySignals/1.0)" },
  });
  if (!res.ok) throw new Error(`Yahoo fetch failed for ${symbol}: ${res.status}`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error(`No data for ${symbol}`);

  const timestamps = result.timestamp || [];
  const quote = result.indicators?.quote?.[0] || {};
  const closes = (quote.close || []).map((v, i) => (v == null ? null : v));
  const volumes = quote.volume || [];

  // strip trailing/leading nulls (holidays, halts)
  const clean = [];
  for (let i = 0; i < timestamps.length; i++) {
    if (closes[i] != null) {
      clean.push({ t: timestamps[i], close: closes[i], volume: volumes[i] || 0 });
    }
  }
  return clean;
}

// ---- concurrency-limited batch runner -----------------------------------

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      try {
        results[current] = await fn(items[current], current);
      } catch (err) {
        results[current] = { error: String(err.message || err) };
      }
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, worker);
  await Promise.all(workers);
  return results;
}

// ---- signal builder ------------------------------------------------------

function buildSignals(stock, series) {
  const closes = series.map((p) => p.close);
  const volumes = series.map((p) => p.volume);
  const last = closes[closes.length - 1];
  const prev = closes[closes.length - 2];

  const sma20 = sma(closes, 20);
  const sma50 = sma(closes, 50);
  const sma200 = sma(closes, 200);
  const rsi14 = rsi(closes, 14);
  const vol20 = avgVolume(volumes, 20);
  const lastVolume = volumes[volumes.length - 1];
  const changePct = pctChange(last, prev);

  const high52 = Math.max(...closes.slice(-252));
  const low52 = Math.min(...closes.slice(-252));

  const signals = [];

  if (rsi14 != null) {
    if (rsi14 < 30) {
      signals.push({
        type: "momentum",
        label: "Oversold (RSI)",
        detail: `14-day RSI is ${rsi14.toFixed(1)}. Historically this zone (below 30) has often preceded a bounce, but it can also mean the downtrend is strong and continuing.`,
      });
    } else if (rsi14 > 70) {
      signals.push({
        type: "momentum",
        label: "Overbought (RSI)",
        detail: `14-day RSI is ${rsi14.toFixed(1)}. Historically this zone (above 70) has often preceded a pullback, but strong trends can stay overbought for a while.`,
      });
    }
  }

  if (sma20 != null && sma50 != null) {
    const prevCloses = closes.slice(0, -1);
    const prevSma20 = sma(prevCloses, 20);
    const prevSma50 = sma(prevCloses, 50);
    if (prevSma20 != null && prevSma50 != null) {
      if (prevSma20 <= prevSma50 && sma20 > sma50) {
        signals.push({
          type: "trend",
          label: "Golden cross (20/50)",
          detail: "20-day average just crossed above the 50-day average, a classic short-term uptrend signal.",
        });
      }
      if (prevSma20 >= prevSma50 && sma20 < sma50) {
        signals.push({
          type: "trend",
          label: "Death cross (20/50)",
          detail: "20-day average just crossed below the 50-day average, a classic short-term downtrend signal.",
        });
      }
    }
  }

  if (sma200 != null) {
    if (last > sma200 && prev <= sma200) {
      signals.push({
        type: "trend",
        label: "Crossed above 200-day average",
        detail: "Price moved above its 200-day average, often watched as a long-term trend-strength marker.",
      });
    }
    if (last < sma200 && prev >= sma200) {
      signals.push({
        type: "trend",
        label: "Crossed below 200-day average",
        detail: "Price moved below its 200-day average, often watched as a long-term trend-weakness marker.",
      });
    }
  }

  if (vol20 != null && lastVolume > vol20 * 1.8) {
    signals.push({
      type: "volume",
      label: "Volume spike",
      detail: `Today's volume is ~${(lastVolume / vol20).toFixed(1)}x the 20-day average, suggesting unusually high interest (news, results, or block deals).`,
    });
  }

  if (high52 && last >= high52 * 0.99) {
    signals.push({
      type: "range",
      label: "Near 52-week high",
      detail: "Trading within 1% of its 52-week high.",
    });
  }
  if (low52 && last <= low52 * 1.01) {
    signals.push({
      type: "range",
      label: "Near 52-week low",
      detail: "Trading within 1% of its 52-week low.",
    });
  }

  return {
    symbol: stock.symbol,
    name: stock.name,
    sector: stock.sector,
    last,
    changePct,
    rsi14,
    sma20,
    sma50,
    sma200,
    high52,
    low52,
    volumeRatio: vol20 ? lastVolume / vol20 : null,
    sparkline: closes.slice(-60),
    signals,
  };
}

exports.handler = async function (event) {
  try {
    const results = await mapLimit(NIFTY50, 8, async (stock) => {
      const series = await fetchHistory(stock.symbol);
      if (!series.length) throw new Error("empty series");
      return buildSignals(stock, series);
    });

    const ok = results.filter((r) => !r.error);
    const failed = results.filter((r) => r.error);

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=1800", // 30 min edge cache
      },
      body: JSON.stringify({
        generatedAt: new Date().toISOString(),
        count: ok.length,
        failedCount: failed.length,
        stocks: ok,
      }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: String(err.message || err) }),
    };
  }
};
