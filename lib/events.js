const { clamp } = require("./util");

const KEYWORDS = [
  { type: "业绩", polarity: +1, weight: 3, re: /(业绩|财报|季报|年报|预告|快报|指引|盈利|利润|净利|营收)/ },
  { type: "扩产/投产", polarity: +1, weight: 2, re: /(扩产|投产|新产能|项目投运|产线|开工|技改)/ },
  { type: "提价/涨价", polarity: +1, weight: 2, re: /(涨价|提价|价格上调|报价上调)/ },
  { type: "回购/分红", polarity: +1, weight: 1, re: /(回购|分红|派息|增持)/ },
  { type: "事故/停产", polarity: -1, weight: 3, re: /(事故|停产|爆炸|火灾|泄漏|检修|装置停车|停工)/ },
  { type: "处罚/诉讼", polarity: -1, weight: 3, re: /(处罚|罚款|环保|整改|诉讼|仲裁|立案|调查)/ },
  { type: "减持/融资", polarity: -1, weight: 2, re: /(减持|配股|增发|可转债|融资|质押|解禁)/ },
  { type: "需求走弱", polarity: -1, weight: 2, re: /(需求下滑|订单减少|景气下行|去库存|价格下跌)/ },
  { type: "宏观/政策", polarity: 0, weight: 1, re: /(政策|关税|监管|补贴|限制|制裁|反倾销)/ },
];

function classifyEventFromTitle(title) {
  const t = String(title || "").trim();
  if (!t) return null;

  let score = 0;
  let matchedType = "其他";
  let maxAbs = 0;
  for (const k of KEYWORDS) {
    if (k.re.test(t)) {
      const delta = k.polarity * k.weight;
      score += delta;
      if (Math.abs(delta) > maxAbs) {
        maxAbs = Math.abs(delta);
        matchedType = k.type;
      }
    }
  }

  const polarity = score > 0 ? "positive" : score < 0 ? "negative" : "neutral";
  const magnitude =
    Math.abs(score) >= 4 ? "high" : Math.abs(score) >= 2 ? "medium" : Math.abs(score) >= 1 ? "low" : "unknown";

  // A very rough “price impact” range for display (not advice).
  // Users can tune these ranges in UI later if needed.
  const ranges = {
    high: { pos: [6, 15], neg: [-15, -6] },
    medium: { pos: [3, 8], neg: [-8, -3] },
    low: { pos: [1, 3], neg: [-3, -1] },
    unknown: { pos: [0, 0], neg: [0, 0] },
  };
  const r = ranges[magnitude] || ranges.unknown;
  const impactPctRange =
    polarity === "positive"
      ? r.pos
      : polarity === "negative"
        ? r.neg
        : [0, 0];

  // Simple confidence proxy: more keyword hits => slightly higher.
  const confidence = clamp(Math.min(0.2 + Math.min(1, Math.abs(score) / 6), 0.9), 0.1, 0.9);

  return {
    type: matchedType,
    polarity,
    magnitude,
    impactPctRange,
    confidence,
    score,
  };
}

function enrichArticlesAsEvents(articles) {
  return (Array.isArray(articles) ? articles : []).map((a) => {
    const cls = classifyEventFromTitle(a.title);
    return {
      ...a,
      event: cls,
    };
  });
}

function aggregateEventScore(enriched) {
  let score = 0;
  for (const item of Array.isArray(enriched) ? enriched : []) {
    if (!item?.event) continue;
    score += item.event.score || 0;
  }
  return score;
}

module.exports = {
  classifyEventFromTitle,
  enrichArticlesAsEvents,
  aggregateEventScore,
};

