const DEFAULT_WATCHLIST = ["600309.SH"];

function $(id) {
  return document.getElementById(id);
}

function loadWatchlist() {
  try {
    const raw = localStorage.getItem("watchlist.v1");
    const list = raw ? JSON.parse(raw) : null;
    if (Array.isArray(list) && list.length) return list;
  } catch {
    // ignore
  }
  return DEFAULT_WATCHLIST.slice();
}

function saveWatchlist(list) {
  localStorage.setItem("watchlist.v1", JSON.stringify(list));
}

function fmt(n, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  return Number(n).toFixed(digits);
}

function fmtPct(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  const v = Number(n);
  const s = v >= 0 ? "+" : "";
  return `${s}${v.toFixed(2)}%`;
}

function fmtCny(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "-";
  const v = Number(n);
  const abs = Math.abs(v);
  if (abs >= 1e12) return `${(v / 1e12).toFixed(2)}万亿`;
  if (abs >= 1e8) return `${(v / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${(v / 1e4).toFixed(2)}万`;
  return `${v.toFixed(0)}`;
}

function polarityClass(pct) {
  const v = Number(pct);
  if (!Number.isFinite(v)) return "neu";
  if (v > 0) return "pos";
  if (v < 0) return "neg";
  return "neu";
}

async function api(path) {
  const sep = path.includes("?") ? "&" : "?";
  const busted = `${path}${sep}_ts=${Date.now()}`;
  const res = await fetch(busted, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

function toSignalUi(signal) {
  if (signal === "lean-long") return { label: "偏多", cls: "long" };
  if (signal === "lean-short") return { label: "偏空", cls: "short" };
  return { label: "观望", cls: "watch" };
}

function renderSignal(container, signalObj) {
  if (!signalObj) {
    container.innerHTML = `<div class="sig-detail">暂无</div>`;
    return;
  }
  const ui = toSignalUi(signalObj.signal);
  const r = signalObj.rationale || {};
  container.innerHTML = `
    <div class="pill ${ui.cls}">${ui.label}</div>
    <div class="sig-detail">
      趋势：${r.trend || "-"}；估值：${r.valuation || "-"}；事件偏置：${r.eventsBias || "-"}<br/>
      说明：这是规则模型信号，不考虑你的风险偏好/仓位/成本，不构成投资建议。
    </div>
  `;
}

function renderSummary(container, quote) {
  if (!quote) {
    container.innerHTML = "";
    return;
  }
  const pctCls = polarityClass(quote.pct);
  const updatedAtMs = quote.updatedAt ? Date.parse(quote.updatedAt) : NaN;
  const ageMin = Number.isFinite(updatedAtMs) ? (Date.now() - updatedAtMs) / 60000 : null;
  const freshness =
    ageMin === null ? "-" : ageMin <= 2 ? "接近实时" : ageMin <= 15 ? "可能延迟" : "明显滞后";
  container.innerHTML = `
    <div class="kv">
      <div class="k">股票</div>
      <div class="v small">${quote.name || "-"} (${quote.symbol})</div>
    </div>
    <div class="kv">
      <div class="k">最新价</div>
      <div class="v">${fmt(quote.price, 2)}</div>
    </div>
    <div class="kv">
      <div class="k">日涨跌幅</div>
      <div class="v ${pctCls}">${fmtPct(quote.pct)}</div>
    </div>
    <div class="kv">
      <div class="k">涨跌额</div>
      <div class="v ${pctCls}">${fmt(quote.change, 2)}</div>
    </div>
    <div class="kv">
      <div class="k">市盈率(PE)</div>
      <div class="v">${quote.pe === null ? "-" : fmt(quote.pe, 2)}</div>
    </div>
    <div class="kv">
      <div class="k">总市值</div>
      <div class="v">${fmtCny(quote.marketCapCny)}</div>
    </div>
    <div class="kv">
      <div class="k">数据源</div>
      <div class="v small">${quote.source || "-"}</div>
    </div>
    <div class="kv">
      <div class="k">更新时间</div>
      <div class="v small">${quote.updatedAt ? new Date(quote.updatedAt).toLocaleString() : "-"}（${freshness}）</div>
    </div>
  `;
}

function tagForEvent(event) {
  if (!event) return `<span class="tag">未知</span>`;
  const pol = event.polarity;
  const polCls = pol === "positive" ? "pos" : pol === "negative" ? "neg" : "neu";
  const polTxt = pol === "positive" ? "正面" : pol === "negative" ? "负面" : "中性";
  const mag = event.magnitude === "high" ? "高" : event.magnitude === "medium" ? "中" : event.magnitude === "low" ? "低" : "未知";
  const range = Array.isArray(event.impactPctRange) ? `${event.impactPctRange[0]}% ~ ${event.impactPctRange[1]}%` : "-";
  const conf = event.confidence ? `${Math.round(event.confidence * 100)}%` : "-";
  return `
    <span class="tag ${polCls}">${polTxt}</span>
    <span class="tag">${event.type || "其他"}</span>
    <span class="tag">影响：${mag}</span>
    <span class="tag">估算：${range}</span>
    <span class="tag">置信：${conf}</span>
  `;
}

function renderEvents(container, events) {
  const news = events?.news || null;
  const disclosures = events?.disclosures || null;
  const newsItems = news?.articles || [];
  const disclosureItems = disclosures?.items || [];

  if (!newsItems.length && !disclosureItems.length) {
    container.innerHTML = `<div class="sig-detail">暂无事件数据（或数据源不可用）。</div>`;
    return;
  }

  const score = events?.totalEventScore ?? (news?.eventScore || 0) + (disclosures?.eventScore || 0);
  const updatedAt = events?.updatedAt ? new Date(events.updatedAt).toLocaleString() : "-";
  container.innerHTML = `
    <div class="sig-detail">事件总分（标题规则累计）：${score}；更新时间：${updatedAt}。强烈建议点击原文核实。</div>
    ${disclosureItems.length ? `<div class="sig-detail" style="margin-top:10px">披露/公告（更接近“一手信息”）：来源 ${disclosures?.source || "-"}</div>` : ""}
    ${disclosureItems
      .slice(0, 12)
      .map((a) => {
        const date = a.publishedAt ? new Date(a.publishedAt).toLocaleString() : "-";
        const href = a.url || "#";
        const title = (a.title || "").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
        return `
          <div class="evt">
            <div class="evt-title"><a href="${href}" target="_blank" rel="noreferrer">${title}</a></div>
            <div class="evt-meta">
              ${tagForEvent(a.event)}
              <span class="tag">${a.source || "-"}</span>
              <span class="tag">${date}</span>
            </div>
          </div>
        `;
      })
      .join("")}
    ${newsItems.length ? `<div class="sig-detail" style="margin-top:14px">新闻/媒体（参考）：来源 ${news?.source || "-"}</div>` : ""}
    ${newsItems
      .slice(0, 12)
      .map((a) => {
        const date = a.publishedAt ? new Date(a.publishedAt).toLocaleString() : "-";
        const href = a.url || "#";
        const title = (a.title || "").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
        return `
          <div class="evt">
            <div class="evt-title"><a href="${href}" target="_blank" rel="noreferrer">${title}</a></div>
            <div class="evt-meta">
              ${tagForEvent(a.event)}
              <span class="tag">${a.source || "-"}</span>
              <span class="tag">${date}</span>
            </div>
          </div>
        `;
      })
      .join("")}
  `;
}

function renderWatchlist(container, list, quotesBySymbol, activeSymbol, onSelect, onRemove) {
  container.innerHTML = list
    .map((sym) => {
      const q = quotesBySymbol[sym] || null;
      const cls = sym === activeSymbol ? "item active" : "item";
      const pctCls = polarityClass(q?.pct);
      return `
      <div class="${cls}" data-sym="${sym}">
        <div class="item-top">
          <div>
            <div class="sym">${sym}</div>
            <div class="nm">${q?.name || ""}</div>
          </div>
          <div style="text-align:right">
            <div class="px">${q?.price === undefined ? "-" : fmt(q?.price, 2)}</div>
            <div class="chg ${pctCls}">${fmtPct(q?.pct)}</div>
          </div>
        </div>
        <div class="chg">
          <span>PE: ${q?.pe === null || q?.pe === undefined ? "-" : fmt(q.pe, 2)}</span>
          <span>市值: ${q?.marketCapCny ? fmtCny(q.marketCapCny) : "-"}</span>
          <span class="neu" style="margin-left:auto;cursor:pointer" data-remove="${sym}">移除</span>
        </div>
      </div>
    `;
    })
    .join("");

  container.querySelectorAll("[data-sym]").forEach((el) => {
    el.addEventListener("click", (e) => {
      const remove = e.target?.getAttribute?.("data-remove");
      if (remove) return;
      onSelect(el.getAttribute("data-sym"));
    });
  });
  container.querySelectorAll("[data-remove]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      onRemove(el.getAttribute("data-remove"));
    });
  });
}

async function main() {
  const symbolInput = $("symbolInput");
  const addBtn = $("addBtn");
  const refreshBtn = $("refreshBtn");
  const watchlistEl = $("watchlist");
  const summaryEl = $("summary");
  const signalEl = $("signal");
  const eventsEl = $("events");
  const chartCanvas = $("chart");
  const intervalSelect = $("intervalSelect");
  const begInput = $("begInput");
  const endInput = $("endInput");
  const limitInput = $("limitInput");
  const applyChartBtn = $("applyChartBtn");

  const chart = window.MiniChart.createChart(chartCanvas);

  let watchlist = loadWatchlist();
  let activeSymbol = watchlist[0] || "600309.SH";
  let quotesBySymbol = {};
  let cachedHistory = {};
  let cachedEvents = {};

  let chartParams = {
    interval: "day",
    beg: "",
    end: "",
    limit: 365,
  };

  function syncChartControls() {
    if (intervalSelect) intervalSelect.value = chartParams.interval;
    if (begInput) begInput.value = chartParams.beg || "";
    if (endInput) endInput.value = chartParams.end || "";
    if (limitInput) limitInput.value = String(chartParams.limit || 365);
  }

  async function refreshQuotes() {
    const tasks = watchlist.map(async (sym) => {
      try {
        const q = await api(`/api/quote?symbol=${encodeURIComponent(sym)}`);
        quotesBySymbol[sym] = q;
      } catch (e) {
        quotesBySymbol[sym] = quotesBySymbol[sym] || { symbol: sym, name: "", price: null, pct: null, pe: null };
      }
    });
    await Promise.all(tasks);
  }

  async function refreshActivePanels() {
    if (!activeSymbol) return;

    try {
      const analysis = await api(`/api/analysis?symbol=${encodeURIComponent(activeSymbol)}&days=365&max=20`);
      quotesBySymbol[activeSymbol] = analysis.quote;
      cachedHistory[activeSymbol] = analysis.history;
      cachedEvents[activeSymbol] = analysis.events;

      renderSummary(summaryEl, analysis.quote);
      renderSignal(signalEl, analysis.signal);
      renderEvents(eventsEl, analysis.events);

      const points = (analysis.history?.points || []).map((p) => ({ x: p.time || p.date, y: p.close }));
      chart.setSeries(points);
    } catch (e) {
      renderSummary(summaryEl, quotesBySymbol[activeSymbol] || null);
      renderSignal(signalEl, null);
      renderEvents(eventsEl, null);
      chart.setSeries([]);
    }
  }

  async function refreshChartOnly() {
    if (!activeSymbol) return;
    const interval = String(chartParams.interval || "day").trim();
    const beg = String(chartParams.beg || "").trim();
    const end = String(chartParams.end || "").trim();
    const limit = Number(chartParams.limit || 365);

    const qs = new URLSearchParams();
    qs.set("symbol", activeSymbol);
    if (interval) qs.set("interval", interval);
    if (beg) qs.set("beg", beg);
    if (end) qs.set("end", end);
    if (Number.isFinite(limit)) qs.set("limit", String(Math.max(10, Math.min(5000, limit))));

    const history = await api(`/api/history?${qs.toString()}`);
    cachedHistory[activeSymbol] = history;
    const points = (history?.points || []).map((p) => ({ x: p.time || p.date, y: p.close }));
    chart.setSeries(points);
  }

  function rerender() {
    renderWatchlist(
      watchlistEl,
      watchlist,
      quotesBySymbol,
      activeSymbol,
      async (sym) => {
        activeSymbol = sym;
        rerender();
        await refreshActivePanels();
      },
      async (sym) => {
        watchlist = watchlist.filter((s) => s !== sym);
        if (!watchlist.length) watchlist = DEFAULT_WATCHLIST.slice();
        if (activeSymbol === sym) activeSymbol = watchlist[0];
        saveWatchlist(watchlist);
        rerender();
        await refreshQuotes();
        await refreshActivePanels();
      },
    );
  }

  addBtn.addEventListener("click", async () => {
    const sym = symbolInput.value.trim().toUpperCase();
    if (!sym) return;
    if (!watchlist.includes(sym)) watchlist.unshift(sym);
    activeSymbol = sym;
    symbolInput.value = "";
    saveWatchlist(watchlist);
    await refreshQuotes();
    rerender();
    await refreshActivePanels();
  });

  symbolInput.addEventListener("keydown", async (e) => {
    if (e.key === "Enter") addBtn.click();
  });

  refreshBtn.addEventListener("click", async () => {
    await refreshQuotes();
    rerender();
    await refreshActivePanels();
    await refreshChartOnly();
  });

  applyChartBtn?.addEventListener("click", async () => {
    chartParams.interval = intervalSelect?.value || "day";
    chartParams.beg = begInput?.value?.trim() || "";
    chartParams.end = endInput?.value?.trim() || "";
    chartParams.limit = Number(limitInput?.value || 365);
    syncChartControls();
    await refreshChartOnly();
  });

  // Initial load
  syncChartControls();
  await refreshQuotes();
  rerender();
  await refreshActivePanels();
  await refreshChartOnly();

  // Auto refresh quote every 30s; full panels every 5 min.
  setInterval(async () => {
    await refreshQuotes();
    rerender();
  }, 30_000);

  setInterval(async () => {
    await refreshActivePanels();
    await refreshChartOnly();
  }, 5 * 60_000);
}

main();
