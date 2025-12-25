const now = new Date();

function isoDateDaysAgo(days) {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function genHistory(days = 180, start = 70) {
  const points = [];
  let price = start;
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = isoDateDaysAgo(i);
    const drift = Math.sin((days - i) / 18) * 0.25;
    const noise = (Math.random() - 0.5) * 0.8;
    price = Math.max(1, price + drift + noise);
    points.push({ date, close: Number(price.toFixed(2)) });
  }
  return points;
}

module.exports = {
  quote: {
    symbol: "600309.SH",
    name: "万华化学",
    price: 72.35,
    change: -0.65,
    pct: -0.89,
    pe: 14.8,
    marketCapCny: 2260_0000_0000,
    updatedAt: now.toISOString(),
    source: "offline-sample",
    raw: null,
  },
  history: {
    symbol: "600309.SH",
    points: genHistory(240, 78),
    updatedAt: now.toISOString(),
    source: "offline-sample",
    raw: null,
  },
  events: {
    symbol: "600309.SH",
    query: "万华化学",
    updatedAt: now.toISOString(),
    source: "offline-sample",
    articles: [
      {
        title: "（示例）原材料价格波动或影响毛利率表现",
        url: "https://example.com",
        publishedAt: now.toISOString(),
        source: "offline",
      },
      {
        title: "（示例）装置检修与产能爬坡节奏值得跟踪",
        url: "https://example.com",
        publishedAt: now.toISOString(),
        source: "offline",
      },
      {
        title: "（示例）下游需求变化或导致销量与价格承压",
        url: "https://example.com",
        publishedAt: now.toISOString(),
        source: "offline",
      },
    ],
  },
  disclosures: {
    symbol: "600309.SH",
    updatedAt: now.toISOString(),
    source: "offline-sample",
    items: [
      {
        title: "（示例）关于股东部分股份解除质押公告",
        url: "https://example.com",
        publishedAt: now.toISOString(),
        source: "offline",
        kind: "disclosure",
      },
    ],
  },
};
