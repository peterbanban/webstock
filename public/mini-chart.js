// Minimal line chart (no external deps)
(function () {
  function niceStep(range, ticks) {
    if (range <= 0 || !Number.isFinite(range)) return 1;
    const rough = range / Math.max(1, ticks);
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const n = rough / pow;
    const mult = n >= 5 ? 5 : n >= 2 ? 2 : 1;
    return mult * pow;
  }

  function formatTimeLabel(time) {
    const t = String(time || "");
    // "YYYY-MM-DD" or "YYYY-MM-DD HH:MM"
    if (t.length >= 16) return t.slice(5, 16); // "MM-DD HH:MM"
    if (t.length >= 10) return t.slice(5, 10); // "MM-DD"
    return t;
  }

  function createChart(canvas) {
    const ctx = canvas.getContext("2d");
    let series = [];

    function draw() {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, rect.width || canvas.clientWidth || 0);
      const h = Math.max(1, rect.height || canvas.clientHeight || 0);
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      // Important: keep CSS size stable; only scale the backing store.
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.clearRect(0, 0, w, h);

      const padL = 56; // y labels
      const padR = 12;
      const padT = 12;
      const padB = 28; // x labels
      const innerW = w - padL - padR;
      const innerH = h - padT - padB;

      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(padL, padT, innerW, innerH);
      ctx.stroke();

      if (!series.length) {
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.font = "12px system-ui";
        ctx.fillText("无数据", padL + 8, padT + 20);
        return;
      }

      const ys = series.map((p) => p.y).filter((n) => Number.isFinite(n));
      let minY = Math.min(...ys);
      let maxY = Math.max(...ys);
      if (minY === maxY) {
        minY -= 1;
        maxY += 1;
      }

      // y-axis ticks
      const yTicks = 4;
      const step = niceStep(maxY - minY, yTicks);
      const niceMin = Math.floor(minY / step) * step;
      const niceMax = Math.ceil(maxY / step) * step;
      const yScale = innerH / Math.max(1e-9, niceMax - niceMin);

      // grid + y labels
      ctx.font = "12px system-ui";
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      for (let v = niceMin; v <= niceMax + step / 2; v += step) {
        const y = padT + (niceMax - v) * yScale;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + innerW, y);
        ctx.stroke();

        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(Number(v).toFixed(2), padL - 8, y);
      }

      // line
      const xStep = innerW / Math.max(1, series.length - 1);
      ctx.strokeStyle = "rgba(118,183,255,0.95)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < series.length; i += 1) {
        const x = padL + i * xStep;
        const y = padT + (niceMax - series[i].y) * yScale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // x labels (time)
      const xTicks = 4;
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (let i = 0; i <= xTicks; i += 1) {
        const idx = Math.round((i * (series.length - 1)) / xTicks);
        const x = padL + idx * xStep;
        const label = formatTimeLabel(series[idx]?.x);
        ctx.fillText(label, x, padT + innerH + 6);
      }
    }

    function setSeries(points) {
      series = Array.isArray(points) ? points : [];
      draw();
    }

    window.addEventListener("resize", () => draw());
    return { setSeries };
  }

  window.MiniChart = { createChart };
})();
