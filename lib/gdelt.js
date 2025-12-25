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

function toIsoPublishedAt(seenDate) {
  // GDELT: "20240102153000"
  const s = String(seenDate || "");
  if (!/^\d{14}$/.test(s)) return null;
  const yyyy = s.slice(0, 4);
  const mm = s.slice(4, 6);
  const dd = s.slice(6, 8);
  const HH = s.slice(8, 10);
  const MM = s.slice(10, 12);
  const SS = s.slice(12, 14);
  return `${yyyy}-${mm}-${dd}T${HH}:${MM}:${SS}Z`;
}

async function searchNews({ query, max = 30, mode = "ArtList" }) {
  const q = String(query || "").trim();
  if (!q) return { query: q, articles: [], source: "gdelt" };

  const url =
    `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}` +
    `&mode=${encodeURIComponent(mode)}` +
    `&format=json&maxrecords=${encodeURIComponent(String(Math.max(1, Math.min(max, 250))))}`;

  const payload = await fetchJson(url);
  const articles = Array.isArray(payload?.articles)
    ? payload.articles.map((a) => ({
        title: a.title || a.seendate || "",
        url: a.url || "",
        publishedAt: toIsoPublishedAt(a.seendate) || null,
        source: a.sourceCountry || a.domain || "gdelt",
        raw: a,
      }))
    : [];

  return { query: q, articles, source: "gdelt", raw: payload };
}

module.exports = { searchNews };

