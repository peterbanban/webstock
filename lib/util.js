function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function safeNumber(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function maybeScalePrice(raw) {
  const n = safeNumber(raw);
  if (n === null) return null;
  if (n > 1000) return n / 100;
  return n;
}

function formatCny(value) {
  const n = safeNumber(value);
  if (n === null) return "-";
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${(n / 1e12).toFixed(2)}万亿`;
  if (abs >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${(n / 1e4).toFixed(2)}万`;
  return `${n.toFixed(0)}`;
}

function formatPct(value) {
  const n = safeNumber(value);
  if (n === null) return "-";
  return `${n.toFixed(2)}%`;
}

module.exports = {
  clamp,
  safeNumber,
  maybeScalePrice,
  formatCny,
  formatPct,
};

