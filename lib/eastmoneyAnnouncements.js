async function fetchJson(url, { timeoutMs = 9000 } = {}) {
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

function normalizeAshareCode(symbol) {
  const m = String(symbol || "")
    .trim()
    .toUpperCase()
    .match(/^(\d{6})\.(SH|SZ)$/);
  return m ? m[1] : null;
}

function toDetailUrl(code, artCode) {
  if (!code || !artCode) return null;
  return `https://data.eastmoney.com/notices/detail/${encodeURIComponent(code)}/${encodeURIComponent(artCode)}.html`;
}

function toIso(s) {
  const t = String(s || "").trim();
  if (!t) return null;
  // "2025-12-25 15:32:48:434" -> keep first 19
  const base = t.replace(/\//g, "-").slice(0, 19);
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(base)) return null;
  return base.replace(" ", "T") + "+08:00";
}

async function getAnnouncements(symbol, { pageIndex = 1, pageSize = 20 } = {}) {
  const code = normalizeAshareCode(symbol);
  if (!code) throw new Error(`Unsupported symbol format: ${symbol}`);

  const url =
    `https://np-anotice-stock.eastmoney.com/api/security/ann?sr=-1` +
    `&page_size=${encodeURIComponent(String(Math.max(1, Math.min(pageSize, 50))))}` +
    `&page_index=${encodeURIComponent(String(Math.max(1, pageIndex)))}` +
    `&ann_type=A&client_source=web&stock_list=${encodeURIComponent(code)}&f_node=0&s_node=0&_=${Date.now()}`;

  const payload = await fetchJson(url);
  const list = payload?.data?.list;
  const items = Array.isArray(list)
    ? list.map((it) => {
        const artCode = it.art_code || it.infocode || null;
        const title = it.title_ch || it.title || "";
        const displayTime = it.display_time || it.eiTime || it.notice_date || null;
        return {
          title,
          url: toDetailUrl(code, artCode),
          publishedAt: toIso(displayTime),
          source: "eastmoney-notice",
          kind: "disclosure",
          raw: it,
        };
      })
    : [];

  return {
    symbol,
    code,
    updatedAt: new Date().toISOString(),
    source: "eastmoney-notice",
    items,
    raw: payload?.data ?? null,
  };
}

module.exports = { getAnnouncements };
