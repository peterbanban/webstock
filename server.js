const http = require("http");
const fs = require("fs");
const path = require("path");

const { getQuote, getHistory } = require("./lib/eastmoney");
const { getHistoryFlex } = require("./lib/eastmoney");
const { searchNews } = require("./lib/gdelt");
const { getAnnouncements } = require("./lib/eastmoneyAnnouncements");
const { enrichArticlesAsEvents, aggregateEventScore } = require("./lib/events");
const { computeSignal } = require("./lib/signal");
const symbols = require("./lib/symbols");
const sample = require("./lib/sampleData");

const PUBLIC_DIR = path.join(__dirname, "public");
const OFFLINE = String(process.env.STOCK_MONITOR_OFFLINE || "") === "1";

function sendJson(res, statusCode, obj) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function sendText(res, statusCode, text) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(text);
}

function safePathJoin(baseDir, requestPath) {
  const full = path.normalize(path.join(baseDir, requestPath));
  if (!full.startsWith(baseDir)) return null;
  return full;
}

function contentTypeByExt(ext) {
  switch (ext) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
      return "application/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".png":
      return "image/png";
    case ".svg":
      return "image/svg+xml";
    default:
      return "application/octet-stream";
  }
}

async function handleApi(req, res, parsedUrl) {
  const { pathname, query } = parsedUrl;
  if (pathname === "/api/health") {
    return sendJson(res, 200, { ok: true, offline: OFFLINE, now: new Date().toISOString() });
  }

  if (pathname === "/api/symbols") {
    return sendJson(res, 200, { symbols });
  }

  if (pathname === "/api/quote") {
    const symbol = String(query.symbol || "").trim();
    try {
      if (OFFLINE) return sendJson(res, 200, sample.quote);
      const data = await getQuote(symbol);
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 500, { error: String(e?.message || e), symbol });
    }
  }

  if (pathname === "/api/history") {
    const symbol = String(query.symbol || "").trim();
    try {
      if (OFFLINE) return sendJson(res, 200, sample.history);
      const interval = String(query.interval || "day").trim();
      const beg = query.beg ? String(query.beg).trim() : undefined;
      const end = query.end ? String(query.end).trim() : undefined;
      const limit = query.limit ? Number(query.limit) : undefined;

      // Backward compatible: days -> limit for day interval
      const days = query.days ? Math.max(30, Math.min(2000, Number(query.days || 365))) : null;
      const effectiveLimit = Number.isFinite(limit) ? Math.max(10, Math.min(5000, limit)) : days ? days : undefined;

      const data = await getHistoryFlex(symbol, { interval, beg, end, limit: effectiveLimit });
      return sendJson(res, 200, data);
    } catch (e) {
      return sendJson(res, 500, { error: String(e?.message || e), symbol });
    }
  }

  if (pathname === "/api/events") {
    const symbol = String(query.symbol || "").trim();
    const max = Math.max(5, Math.min(100, Number(query.max || 30)));
    const explicitQuery = String(query.query || "").trim();
    const defaultQuery = symbols?.[symbol]?.defaultQuery || symbol;
    const q = explicitQuery || defaultQuery;
    try {
      if (OFFLINE) {
        const enriched = enrichArticlesAsEvents(sample.events.articles);
        const eventScore = aggregateEventScore(enriched);
        return sendJson(res, 200, { ...sample.events, articles: enriched, eventScore });
      }
      const news = await searchNews({ query: q, max });
      const enriched = enrichArticlesAsEvents(news.articles);
      const eventScore = aggregateEventScore(enriched);
      return sendJson(res, 200, {
        symbol,
        query: q,
        updatedAt: new Date().toISOString(),
        source: news.source,
        eventScore,
        articles: enriched,
      });
    } catch (e) {
      return sendJson(res, 500, { error: String(e?.message || e), symbol, query: q });
    }
  }

  if (pathname === "/api/disclosures") {
    const symbol = String(query.symbol || "").trim();
    const pageSize = Math.max(5, Math.min(50, Number(query.max || 20)));
    try {
      if (OFFLINE) {
        const enriched = enrichArticlesAsEvents(sample.disclosures.items);
        const eventScore = aggregateEventScore(enriched);
        return sendJson(res, 200, { ...sample.disclosures, items: enriched, eventScore });
      }
      const disclosures = await getAnnouncements(symbol, { pageSize, pageIndex: 1 });
      const enriched = enrichArticlesAsEvents(disclosures.items);
      const eventScore = aggregateEventScore(enriched);
      return sendJson(res, 200, { ...disclosures, items: enriched, eventScore });
    } catch (e) {
      return sendJson(res, 500, { error: String(e?.message || e), symbol });
    }
  }

  if (pathname === "/api/analysis") {
    const symbol = String(query.symbol || "").trim();
    const days = Math.max(60, Math.min(2000, Number(query.days || 365)));
    const max = Math.max(5, Math.min(60, Number(query.max || 20)));
    const explicitQuery = String(query.query || "").trim();
    const defaultQuery = symbols?.[symbol]?.defaultQuery || symbol;
    const q = explicitQuery || defaultQuery;
    try {
      const [quote, history, news, disclosures] = OFFLINE
        ? [
            sample.quote,
            sample.history,
            (() => {
              const enriched = enrichArticlesAsEvents(sample.events.articles);
              const eventScore = aggregateEventScore(enriched);
              return { ...sample.events, articles: enriched, eventScore };
            })(),
            (() => {
              const enriched = enrichArticlesAsEvents(sample.disclosures.items);
              const eventScore = aggregateEventScore(enriched);
              return { ...sample.disclosures, items: enriched, eventScore };
            })(),
          ]
        : await Promise.all([getQuote(symbol), getHistory(symbol, { days }), (async () => {
            const news = await searchNews({ query: q, max });
            const enriched = enrichArticlesAsEvents(news.articles);
            const eventScore = aggregateEventScore(enriched);
            return { symbol, query: q, updatedAt: new Date().toISOString(), source: news.source, articles: enriched, eventScore };
          })(), (async () => {
            const disclosures = await getAnnouncements(symbol, { pageSize: 20, pageIndex: 1 });
            const enriched = enrichArticlesAsEvents(disclosures.items);
            const eventScore = aggregateEventScore(enriched);
            return { ...disclosures, items: enriched, eventScore };
          })()]);

      const totalEventScore = (news?.eventScore || 0) + (disclosures?.eventScore || 0);
      const signal = computeSignal({ quote, history, eventScore: totalEventScore });
      return sendJson(res, 200, {
        symbol,
        quote,
        history,
        events: {
          updatedAt: new Date().toISOString(),
          totalEventScore,
          news,
          disclosures,
        },
        signal,
        offline: OFFLINE,
      });
    } catch (e) {
      return sendJson(res, 500, { error: String(e?.message || e), symbol });
    }
  }

  return sendJson(res, 404, { error: "Not found" });
}

function serveStatic(req, res, parsedUrl) {
  let reqPath = parsedUrl.pathname || "/";
  if (reqPath === "/") reqPath = "/index.html";

  const fullPath = safePathJoin(PUBLIC_DIR, reqPath);
  if (!fullPath) return sendText(res, 400, "Bad path");

  fs.stat(fullPath, (err, st) => {
    if (err || !st.isFile()) {
      return sendText(res, 404, "Not found");
    }
    const ext = path.extname(fullPath);
    res.writeHead(200, {
      "Content-Type": contentTypeByExt(ext),
      "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=60",
    });
    fs.createReadStream(fullPath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  const pathname = parsed.pathname || "/";
  const query = Object.fromEntries(parsed.searchParams.entries());
  const parsedUrl = { pathname, query };

  if (pathname.startsWith("/api/")) {
    return handleApi(req, res, parsedUrl);
  }
  return serveStatic(req, res, parsedUrl);
});

const port = Number(process.env.PORT || 3000);
const host = String(process.env.HOST || "127.0.0.1");

server.on("error", (err) => {
  // eslint-disable-next-line no-console
  console.error(`Failed to listen on ${host}:${port}: ${err?.code || err}`);
  if (err?.code === "EADDRINUSE") {
    // eslint-disable-next-line no-console
    console.error(`Port ${port} is already in use. Try: PORT=3010 node stock-monitor-web/server.js`);
  } else if (err?.code === "EPERM") {
    // eslint-disable-next-line no-console
    console.error(
      `Permission denied binding ${host}:${port}. Try another port, or run in an environment that allows local listening.`,
    );
  }
  process.exitCode = 1;
});

server.listen(port, host, () => {
  // eslint-disable-next-line no-console
  console.log(`Stock Monitor Web running: http://${host}:${port} (offline=${OFFLINE})`);
});
