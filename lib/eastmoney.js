const { maybeScalePrice, safeNumber } = require("./util");

function toEastmoneySecid(symbol) {
  // A-share common formats: 600309.SH / 000001.SZ
  const m = String(symbol || "").trim().toUpperCase().match(/^(\d{6})\.(SH|SZ)$/);
  if (!m) return null;
  const code = m[1];
  const exch = m[2];
  const market = exch === "SH" ? "1" : "0";
  return `${market}.${code}`;
}

async function fetchJson(url, { timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { "User-Agent": "stock-monitor-web/1.0" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

function parseQuote(symbol, payload) {
  const data = payload?.data || null;
  if (!data) return null;

  // Eastmoney push2 common fields (observed):
  // f43: 最新价(×100), f169: 涨跌额(×100), f170: 涨跌幅(×100),
  // f60: 昨收(×100), f116: 总市值, f117: 流通市值, f162: 市盈率TTM(×100, 可能)
  const price = maybeScalePrice(data.f43);
  const change = maybeScalePrice(data.f169);

  const pctRaw = safeNumber(data.f170) ?? safeNumber(data.f3) ?? null;
  const pct = pctRaw !== null ? pctRaw / 100 : null;
  const peRaw = safeNumber(data.f162) ?? safeNumber(data.f9) ?? null;
  const pe = peRaw !== null ? peRaw / 100 : null;
  const marketCap = safeNumber(data.f116) ?? null;
  const floatCap = safeNumber(data.f117) ?? null;

  const open = maybeScalePrice(data.f17) ?? null;
  const high = maybeScalePrice(data.f15) ?? null;
  const low = maybeScalePrice(data.f16) ?? null;
  const prevClose = maybeScalePrice(data.f60) ?? maybeScalePrice(data.f18) ?? null;
  const ts = safeNumber(data.f124);
  const updatedAt = ts && ts > 0 ? new Date(ts * 1000).toISOString() : new Date().toISOString();

  return {
    symbol,
    name: data.f58 || null,
    price,
    change,
    pct,
    pe,
    marketCapCny: marketCap,
    floatMarketCapCny: floatCap,
    open,
    high,
    low,
    prevClose,
    updatedAt,
    source: "eastmoney",
    raw: data,
  };
}

async function getQuote(symbol) {
  const secid = toEastmoneySecid(symbol);
  if (!secid) throw new Error(`Unsupported symbol format: ${symbol} (expected 600309.SH / 000001.SZ)`);
  const fields = [
    "f43",
    "f169",
    "f170",
    "f15",
    "f16",
    "f47",
    "f48",
    "f58",
    "f60",
    "f116",
    "f117",
    "f162",
    "f3",
    "f17",
    "f18",
    "f124",
  ].join(",");
  const url = `https://push2.eastmoney.com/api/qt/stock/get?secid=${encodeURIComponent(secid)}&fields=${encodeURIComponent(
    fields,
  )}&_=${Date.now()}`;
  const payload = await fetchJson(url);
  const parsed = parseQuote(symbol, payload);
  if (!parsed) throw new Error("Failed to parse quote");
  return parsed;
}

function parseKlinePoints(payload) {
  const klines = payload?.data?.klines;
  if (!Array.isArray(klines)) return [];
  return klines
    .map((row) => {
      // Example: "2024-12-25,72.35,73.10,71.88,73.50,123456,789000000,1.02"
      const parts = String(row).split(",");
      const date = parts[0];
      const close = safeNumber(parts[2]);
      return date && close !== null ? { date, close } : null;
    })
    .filter(Boolean);
}

async function getHistory(symbol, { days = 365 } = {}) {
  const secid = toEastmoneySecid(symbol);
  if (!secid) throw new Error(`Unsupported symbol format: ${symbol}`);

  const klt = 101; // day
  const fqt = 1; // forward-adjust
  const fields1 = "f1,f2,f3,f4,f5";
  const fields2 = "f51,f52,f53,f54,f55,f56,f57";
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${encodeURIComponent(
    secid,
  )}&klt=${klt}&fqt=${fqt}&beg=0&end=20500101&fields1=${encodeURIComponent(fields1)}&fields2=${encodeURIComponent(
    fields2,
  )}`;

  const payload = await fetchJson(url);
  const pointsAll = parseKlinePoints(payload);
  const points = pointsAll.slice(Math.max(0, pointsAll.length - days));

  return {
    symbol,
    points,
    updatedAt: new Date().toISOString(),
    source: "eastmoney",
    raw: payload?.data ?? null,
  };
}

function normalizeKlt(interval) {
  // Eastmoney: 1/5/15/30/60(min), 101(day), 102(week), 103(month)
  const v = String(interval || "").trim().toLowerCase();
  if (!v) return 101;
  const map = {
    "1m": 1,
    "5m": 5,
    "15m": 15,
    "30m": 30,
    "60m": 60,
    "1h": 60,
    d: 101,
    day: 101,
    w: 102,
    week: 102,
    m: 103,
    mon: 103,
    month: 103,
  };
  if (map[v]) return map[v];
  const n = Number(v);
  if ([1, 5, 15, 30, 60, 101, 102, 103].includes(n)) return n;
  return 101;
}

function normalizeBegEnd({ beg, end }) {
  // Eastmoney accepts YYYYMMDD or YYYYMMDDHHmmss, also supports "0"/"20500101" style.
  const b = String(beg || "").trim();
  const e = String(end || "").trim();
  const ok = (s) => s && (/^\d{8}$/.test(s) || /^\d{14}$/.test(s) || s === "0" || s === "20500101" || s === "20500101000000");
  return {
    beg: ok(b) ? b : "0",
    end: ok(e) ? e : "20500101",
  };
}

function parseKlinePointsWithTime(payload) {
  const klines = payload?.data?.klines;
  if (!Array.isArray(klines)) return [];
  return klines
    .map((row) => {
      const parts = String(row).split(",");
      const time = parts[0]; // YYYY-MM-DD or YYYY-MM-DD HH:MM
      const close = safeNumber(parts[2]);
      if (!time || close === null) return null;
      return { time, close };
    })
    .filter(Boolean);
}

async function getHistoryFlex(symbol, { interval = "day", beg, end, limit } = {}) {
  const secid = toEastmoneySecid(symbol);
  if (!secid) throw new Error(`Unsupported symbol format: ${symbol}`);

  const klt = normalizeKlt(interval);
  const fqt = 1;
  const { beg: nbeg, end: nend } = normalizeBegEnd({ beg, end });
  const fields1 = "f1,f2,f3,f4,f5";
  const fields2 = "f51,f52,f53,f54,f55,f56,f57";
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${encodeURIComponent(
    secid,
  )}&klt=${encodeURIComponent(String(klt))}&fqt=${encodeURIComponent(String(fqt))}&beg=${encodeURIComponent(
    nbeg,
  )}&end=${encodeURIComponent(nend)}&fields1=${encodeURIComponent(fields1)}&fields2=${encodeURIComponent(fields2)}`;
  const urlNoCache = `${url}&_=${Date.now()}`;

  const payload = await fetchJson(urlNoCache);
  const pointsAll = parseKlinePointsWithTime(payload);
  const points = typeof limit === "number" && limit > 0 ? pointsAll.slice(Math.max(0, pointsAll.length - limit)) : pointsAll;

  return {
    symbol,
    interval: klt,
    beg: nbeg,
    end: nend,
    points,
    updatedAt: new Date().toISOString(),
    source: "eastmoney",
    raw: payload?.data ?? null,
  };
}

module.exports = {
  toEastmoneySecid,
  getQuote,
  getHistory,
  getHistoryFlex,
  normalizeKlt,
};
