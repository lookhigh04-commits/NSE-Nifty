const CACHE_KEY = "nifty-signals-cache-v2";
const CACHE_MS = 30 * 60 * 1000;

let state = { stocks: [], news: [], generatedAt: null, tab: "signals" };
let sparkCharts = [];
let detailChart = null;

// ---- utilities ----

function cacheGet() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.savedAt > CACHE_MS) return null;
    return parsed;
  } catch { return null; }
}

function cacheSet(data) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...data, savedAt: Date.now() }));
  } catch { /* ignore */ }
}

function fmtNum(n, digits = 2) {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

function fmtTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function pillHtml(value, lg) {
  if (value == null) return "";
  const up = value >= 0;
  return `<span class="pill ${up ? "up" : "down"}${lg ? " lg" : ""}">
    <span class="tri">${up ? "▲" : "▼"}</span>${fmtNum(Math.abs(value))}%</span>`;
}

// ---- data ----

async function loadData(force) {
  const cached = !force && cacheGet();
  if (cached) {
    Object.assign(state, { stocks: cached.stocks, news: cached.news, generatedAt: cached.generatedAt });
    render();
    return;
  }
  try {
    const [quotesRes, newsRes] = await Promise.all([
      fetch("/api/quotes").then((r) => r.json()),
      fetch("/api/news").then((r) => r.json()),
    ]);
    state.stocks = quotesRes.stocks || [];
    state.news = newsRes.items || [];
    state.generatedAt = quotesRes.generatedAt;
    cacheSet({ stocks: state.stocks, news: state.news, generatedAt: state.generatedAt });
    render();
  } catch (err) {
    document.getElementById("lastUpdated").textContent = "Couldn't load — retry";
    console.error(err);
  }
}

// ---- index chips (computed from constituents as a proxy summary) ----

function renderIndexChips() {
  const el = document.getElementById("indexChips");
  if (!state.stocks.length) return;

  const withChange = state.stocks.filter((s) => s.changePct != null);
  const avgChange = withChange.reduce((a, s) => a + s.changePct, 0) / (withChange.length || 1);
  const advancing = withChange.filter((s) => s.changePct >= 0).length;
  const declining = withChange.length - advancing;

  const sectors = {};
  withChange.forEach((s) => {
    (sectors[s.sector] = sectors[s.sector] || []).push(s.changePct);
  });
  const sectorAvgs = Object.entries(sectors)
    .map(([name, arr]) => ({ name, avg: arr.reduce((a, b) => a + b, 0) / arr.length }))
    .sort((a, b) => b.avg - a.avg);
  const best = sectorAvgs[0];
  const worst = sectorAvgs[sectorAvgs.length - 1];

  el.innerHTML = `
    <div class="chip"><span class="chip-name">Nifty 50 avg</span>${pillHtml(avgChange)}</div>
    <div class="chip"><span class="chip-name">Advance / Decline</span><span class="chip-value">${advancing} / ${declining}</span></div>
    ${best ? `<div class="chip"><span class="chip-name">Best: ${best.name}</span>${pillHtml(best.avg)}</div>` : ""}
    ${worst ? `<div class="chip"><span class="chip-name">Worst: ${worst.name}</span>${pillHtml(worst.avg)}</div>` : ""}
  `;
}

// ---- trends list ----

function getTabData() {
  const s = state.stocks;
  if (state.tab === "gainers")
    return [...s].filter((x) => x.changePct != null).sort((a, b) => b.changePct - a.changePct).slice(0, 10);
  if (state.tab === "losers")
    return [...s].filter((x) => x.changePct != null).sort((a, b) => a.changePct - b.changePct).slice(0, 10);
  if (state.tab === "all")
    return [...s].sort((a, b) => a.name.localeCompare(b.name));
  // signals
  return [...s].filter((x) => x.signals && x.signals.length).sort((a, b) => b.signals.length - a.signals.length);
}

function renderStockList() {
  const container = document.getElementById("stockList");
  sparkCharts.forEach((c) => c.destroy());
  sparkCharts = [];

  const data = getTabData();
  if (!data.length) {
    container.innerHTML = `<div class="empty-note">${
      state.tab === "signals" ? "No notable technical signals right now — quiet day." : "No data yet."
    }</div>`;
    return;
  }

  container.innerHTML = data
    .map((s, i) => {
      const initials = s.symbol.replace(".NS", "").slice(0, 2);
      const signalNote =
        state.tab === "signals" && s.signals?.length
          ? `<span class="signal-count">${s.signals.length} signal${s.signals.length > 1 ? "s" : ""}</span>`
          : "";
      return `
      <button class="stock-row" data-symbol="${s.symbol}">
        <div class="avatar">${initials}</div>
        <div class="stock-id">
          <div class="stock-name">${s.name}</div>
          <div class="stock-meta">${s.symbol.replace(".NS", "")} · ${s.sector}${signalNote}</div>
        </div>
        <div class="spark"><canvas id="spark-${i}"></canvas></div>
        <div class="stock-figures">
          <div class="stock-price">₹${fmtNum(s.last)}</div>
          ${pillHtml(s.changePct)}
        </div>
      </button>`;
    })
    .join("");

  // draw sparklines
  data.forEach((s, i) => {
    const ctx = document.getElementById(`spark-${i}`);
    if (!ctx || !s.sparkline?.length) return;
    const up = (s.changePct || 0) >= 0;
    const color = up ? "#137333" : "#a50e0e";
    const bg = up ? "rgba(19,115,51,0.08)" : "rgba(165,14,14,0.08)";
    sparkCharts.push(
      new Chart(ctx, {
        type: "line",
        data: {
          labels: s.sparkline.map((_, j) => j),
          datasets: [{ data: s.sparkline, borderColor: color, backgroundColor: bg, fill: true, tension: 0.3, pointRadius: 0, borderWidth: 1.4 }],
        },
        options: {
          responsive: false,
          animation: false,
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
          scales: { x: { display: false }, y: { display: false } },
        },
      })
    );
  });

  container.querySelectorAll(".stock-row").forEach((el) => {
    el.addEventListener("click", () => openDetail(el.dataset.symbol));
  });
}

// ---- news ----

function renderNews() {
  const container = document.getElementById("newsList");
  if (!state.news.length) {
    container.innerHTML = `<div class="empty-note">News unavailable right now.</div>`;
    return;
  }
  container.innerHTML = state.news
    .slice(0, 25)
    .map(
      (n) => `
    <div class="news-item">
      <a href="${n.link}" target="_blank" rel="noopener">${n.title}</a>
      <div class="news-meta">
        <span>${n.source}</span>
        ${n.sectors.map((s) => `<span class="tag-sector">${s}</span>`).join("")}
      </div>
    </div>`
    )
    .join("");
}

// ---- detail sheet ----

function openDetail(symbol) {
  const s = state.stocks.find((x) => x.symbol === symbol);
  if (!s) return;

  const content = document.getElementById("detailContent");
  const signalsHtml = s.signals?.length
    ? s.signals
        .map(
          (sig) => `
      <div class="signal-card">
        <div class="label">${sig.label}</div>
        <div class="desc">${sig.detail}</div>
      </div>`
        )
        .join("")
    : `<div class="empty-note" style="padding:0;">No notable technical signals today — nothing unusual to flag.</div>`;

  content.innerHTML = `
    <div class="sheet-head">
      <div>
        <div class="sheet-title">${s.name}</div>
        <div class="sheet-sub">${s.symbol.replace(".NS", "")} · NSE · ${s.sector}</div>
      </div>
      <button class="sheet-close" id="sheetClose" aria-label="Close">×</button>
    </div>
    <div class="sheet-price-row">
      <span class="sheet-price">₹${fmtNum(s.last)}</span>
      ${pillHtml(s.changePct, true)}
    </div>
    <div class="sheet-chart"><canvas id="detailChart"></canvas></div>
    <div class="rsi-block">
      <div class="rsi-labels"><span>RSI (14-day)</span><span>${s.rsi14 != null ? fmtNum(s.rsi14, 1) : "—"}</span></div>
      <div class="rsi-track">
        <div class="rsi-mark30"></div>
        <div class="rsi-mark70"></div>
        ${s.rsi14 != null ? `<div class="rsi-dot" style="left:${Math.max(2, Math.min(98, s.rsi14))}%"></div>` : ""}
      </div>
      <div class="rsi-scale"><span>0 · oversold &lt;30</span><span>overbought &gt;70 · 100</span></div>
    </div>
    <div class="sheet-signals">
      <h3>Why it's flagged</h3>
      ${signalsHtml}
      <div class="signal-footnote">These describe what already happened in the price data. They are context for your decision — not a prediction or a recommendation.</div>
    </div>
  `;

  document.getElementById("detailSheet").classList.remove("hidden");
  document.getElementById("sheetClose").addEventListener("click", closeDetail);

  if (detailChart) detailChart.destroy();
  const up = (s.changePct || 0) >= 0;
  detailChart = new Chart(document.getElementById("detailChart"), {
    type: "line",
    data: {
      labels: s.sparkline.map((_, i) => i),
      datasets: [
        {
          data: s.sparkline,
          borderColor: up ? "#137333" : "#a50e0e",
          backgroundColor: up ? "rgba(19,115,51,0.08)" : "rgba(165,14,14,0.08)",
          fill: true,
          tension: 0.25,
          pointRadius: 0,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { display: false },
        y: { ticks: { color: "#9aa0a6", font: { size: 10 } }, grid: { color: "#f1f3f4" } },
      },
    },
  });
}

function closeDetail() {
  document.getElementById("detailSheet").classList.add("hidden");
}

document.getElementById("detailSheet").addEventListener("click", (e) => {
  if (e.target.id === "detailSheet") closeDetail();
});

// ---- tabs ----

document.getElementById("trendTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  state.tab = btn.dataset.tab;
  document.querySelectorAll("#trendTabs .tab").forEach((t) => t.classList.toggle("active", t === btn));
  renderStockList();
});

document.getElementById("refreshBtn").addEventListener("click", () => loadData(true));

// ---- render ----

function render() {
  document.getElementById("lastUpdated").textContent = state.generatedAt
    ? `Updated ${fmtTime(state.generatedAt)} · delayed`
    : "";
  renderIndexChips();
  renderStockList();
  renderNews();
}

loadData(false);
setInterval(() => loadData(false), 5 * 60 * 1000);
