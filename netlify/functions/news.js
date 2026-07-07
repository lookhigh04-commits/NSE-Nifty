const { XMLParser } = require("fast-xml-parser");
const { SECTOR_KEYWORDS } = require("./nifty50");

const FEEDS = [
  { url: "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms", source: "Economic Times Markets" },
  { url: "https://www.moneycontrol.com/rss/marketreports.xml", source: "Moneycontrol" },
  { url: "https://www.livemint.com/rss/markets", source: "Livemint Markets" },
  { url: "http://feeds.reuters.com/Reuters/worldNews", source: "Reuters World" },
];

const parser = new XMLParser({ ignoreAttributes: false });

function tagSectors(headline) {
  const lower = headline.toLowerCase();
  const tags = [];
  for (const [sector, keywords] of Object.entries(SECTOR_KEYWORDS)) {
    if (keywords.some((k) => lower.includes(k))) tags.push(sector);
  }
  return tags;
}

async function fetchFeed(feed) {
  const res = await fetch(feed.url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; NiftyDailySignals/1.0)" },
  });
  if (!res.ok) throw new Error(`Feed fetch failed for ${feed.source}: ${res.status}`);
  const xml = await res.text();
  const parsed = parser.parse(xml);
  const items = parsed?.rss?.channel?.item || [];
  const arr = Array.isArray(items) ? items : [items];
  return arr.slice(0, 12).map((item) => {
    const title = typeof item.title === "string" ? item.title : item.title?.["#text"] || "";
    const link = typeof item.link === "string" ? item.link : item.link?.["#text"] || "";
    const pubDate = item.pubDate || item.pubdate || null;
    return {
      source: feed.source,
      title,
      link,
      pubDate,
      sectors: tagSectors(title),
    };
  });
}

exports.handler = async function () {
  const settled = await Promise.allSettled(FEEDS.map(fetchFeed));
  const items = [];
  const errors = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") items.push(...r.value);
    else errors.push(`${FEEDS[i].source}: ${r.reason?.message || r.reason}`);
  });

  items.sort((a, b) => new Date(b.pubDate || 0) - new Date(a.pubDate || 0));

  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=1800",
    },
    body: JSON.stringify({
      generatedAt: new Date().toISOString(),
      count: items.length,
      items: items.slice(0, 40),
      feedErrors: errors,
    }),
  };
};
