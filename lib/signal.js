const { safeNumber } = require("./util");

function sma(values, window) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    if (i >= window - 1) out.push(sum / window);
    else out.push(null);
  }
  return out;
}

function computeSignal({ quote, history, eventScore }) {
  const closes = (history?.points || []).map((p) => safeNumber(p.close)).filter((n) => n !== null);
  const lastClose = closes.length ? closes[closes.length - 1] : null;

  const sma50 = closes.length >= 50 ? sma(closes, 50).at(-1) : null;
  const sma200 = closes.length >= 200 ? sma(closes, 200).at(-1) : null;

  let trend = "unknown";
  if (lastClose !== null && sma50 !== null && sma200 !== null) {
    if (lastClose > sma50 && sma50 > sma200) trend = "up";
    else if (lastClose < sma50 && sma50 < sma200) trend = "down";
    else trend = "sideways";
  }

  const pe = safeNumber(quote?.pe);
  let valuation = "unknown";
  if (pe !== null) valuation = pe <= 15 ? "reasonable" : pe <= 30 ? "elevated" : "expensive";

  const eScore = safeNumber(eventScore) ?? 0;
  const eventsBias = eScore >= 3 ? "positive" : eScore <= -3 ? "negative" : "mixed";

  // Very conservative, non-advice “signal”.
  let signal = "watch";
  if (trend === "up" && eventsBias === "positive" && valuation !== "expensive") signal = "lean-long";
  else if (trend === "down" && (eventsBias === "negative" || valuation === "expensive")) signal = "lean-short";

  const rationale = {
    trend,
    valuation,
    eventsBias,
    inputs: { lastClose, sma50, sma200, pe, eventScore: eScore },
  };

  return { signal, rationale };
}

module.exports = { computeSignal };

