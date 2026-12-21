/* =========================================================================
   SPICE Studio — spice-waveforms.js
   Waveform Viewer em Canvas 2D com 3 camadas (fundo/grade, traços, overlay),
   decimação envelope Min-Max por pixel, AC/Bode log-X duplo eixo Y,
   cursores A/B, expressões de traço, métricas, FFT/THD e exportação CSV/PNG.
   Exposto em window.SpiceWaveforms.
========================================================================= */
(function (root) {
  "use strict";

  const PALETTE = [
    "#2563eb", "#dc2626", "#16a34a", "#d97706",
    "#7c3aed", "#0891b2", "#db2777", "#65a30d"
  ];
  const PAD = { left: 62, right: 56, top: 14, bottom: 26 };

  const U = () => root.SpiceUtils;
  const fmt = (v, unit) => (U() ? U().formatSI(v, unit, 3) : String(Number(v).toPrecision(3)) + (unit ? " " + unit : ""));
  const isDark = () => document.documentElement.classList.contains("dark");

  function lowerBound(arr, val) {
    let lo = 0, hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid] < val) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function niceStep(span, targetTicks) {
    if (!(span > 0) || !isFinite(span)) return 1;
    const raw = span / Math.max(1, targetTicks);
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / pow;
    if (f <= 1) return pow;
    if (f <= 2) return 2 * pow;
    if (f <= 5) return 5 * pow;
    return 10 * pow;
  }

  function computeYRange(seriesList, xMin, xMax, logX) {
    let mn = Infinity, mx = -Infinity;
    for (const s of seriesList) {
      if (!s.visible || !s.x || !s.y) continue;
      const i0 = Math.max(0, lowerBound(s.x, xMin) - 1);
      const i1 = Math.min(s.x.length - 1, lowerBound(s.x, xMax) + 1);
      for (let i = i0; i <= i1; i++) {
        if (logX && s.x[i] <= 0) continue;
        const v = s.y[i];
        if (!isFinite(v)) continue;
        if (v < mn) mn = v;
        if (v > mx) mx = v;
      }
    }
    if (!isFinite(mn) || !isFinite(mx)) return { min: -1, max: 1 };
    if (mn === mx) {
      const d = Math.abs(mn) * 0.1 || 1;
      return { min: mn - d, max: mx + d };
    }
    const pad = (mx - mn) * 0.08;
    return { min: mn - pad, max: mx + pad };
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function decimateSimple(x, y, maxPts) {
    const n = Math.min(x.length, y.length);
    if (n <= maxPts) return { x: Array.from(x), y: Array.from(y) };
    const outX = [], outY = [];
    const step = (n - 1) / (maxPts - 1);
    for (let i = 0; i < maxPts; i++) {
      const k = Math.round(i * step);
      outX.push(x[k]);
      outY.push(y[k]);
    }
    return { x: outX, y: outY };
  }

  /* ---------------------------------------------------------------------
     mount(container, opts)
  --------------------------------------------------------------------- */
  function mount(container, opts = {}) {
    if (!container) return null;

    container.innerHTML = `
      <div class="spice-wf-wrap">
        <div class="spice-wf-toolbar">
          <div class="spice-wf-tb-group">
            <select class="pd-select spice-wf-plot-sel hidden" data-role="plot-sel" title="Selecionar plot / passo"></select>
            <input class="spice-inp spice-wf-expr" data-role="expr" list="spice-wf-datalist" placeholder="+ Traço / expressão (ex: v(out), db(v(out)))">
            <datalist id="spice-wf-datalist" data-role="datalist"></datalist>
            <button type="button" class="spice-btn" data-act="add-expr">Adicionar</button>
          </div>
          <div class="spice-wf-tb-group hidden" data-role="step-group">
            <select class="pd-select" data-role="step-trace" title="Traço comparado entre os passos"></select>
          </div>
          <div class="spice-wf-tb-group">
            <button type="button" class="spice-btn" data-act="cursors" title="Mostrar/ocultar cursores A e B">Cursores</button>
            <button type="button" class="spice-btn" data-act="fft" title="Alternar espectro FFT / THD">FFT</button>
            <button type="button" class="spice-btn" data-act="fit" title="Auto-fit (ou duplo clique)">Auto-fit</button>
            <button type="button" class="spice-btn" data-act="csv">CSV</button>
            <button type="button" class="spice-btn" data-act="png">PNG</button>
          </div>
        </div>

        <div class="spice-wf-legend" data-role="legend"></div>

        <div class="spice-wf-stage" data-role="stage">
          <canvas data-layer="bg"></canvas>
          <canvas data-layer="trace"></canvas>
          <canvas data-layer="overlay"></canvas>
          <div class="spice-wf-empty" data-role="empty">Execute uma simulação para visualizar as formas de onda.</div>
        </div>

        <div class="spice-wf-footer" data-role="footer">
          <span data-role="cursor-info"></span>
          <span data-role="metrics-info"></span>
        </div>
      </div>
    `;

    const el = (sel) => container.querySelector(sel);
    const stage = el('[data-role="stage"]');
    const cBg = el('canvas[data-layer="bg"]');
    const cTr = el('canvas[data-layer="trace"]');
    const cOv = el('canvas[data-layer="overlay"]');
    const ctxBg = cBg.getContext("2d");
    const ctxTr = cTr.getContext("2d");
    const ctxOv = cOv.getContext("2d");
    const emptyEl = el('[data-role="empty"]');
    const legendEl = el('[data-role="legend"]');
    const plotSel = el('[data-role="plot-sel"]');
    const stepGroup = el('[data-role="step-group"]');
    const stepTraceSel = el('[data-role="step-trace"]');
    const exprInp = el('[data-role="expr"]');
    const datalist = el('[data-role="datalist"]');
    const cursorInfo = el('[data-role="cursor-info"]');
    const metricsInfo = el('[data-role="metrics-info"]');

    const state = {
      result: null,
      plotIdx: 0,
      stepMode: "single", stepTrace: "", stepPalette: "gradient",
      plot: null,
      series: [],        // { id, label, unit, color, visible, dashed, rightAxis, x, y }
      xMin: 0, xMax: 1,
      yMin: -1, yMax: 1,
      y2Min: -180, y2Max: 180,
      logX: false,
      xUnit: "",
      width: 600, height: 260,
      dpr: window.devicePixelRatio || 1,
      showCursors: false,
      cursorA: 0.25,     // fração [0..1] em X (ou valor em X)
      cursorB: 0.75,
      draggingCursor: null,
      dragBox: null,     // { x0, y0, x1, y1 }
      hover: null,       // { px, py }
      fftMode: false,
      fftResult: null
    };

    const plotW = () => Math.max(20, state.width - PAD.left - PAD.right);
    const plotH = () => Math.max(20, state.height - PAD.top - PAD.bottom);

    const xToPx = (x) => {
      if (state.logX) {
        const l0 = Math.log10(Math.max(state.xMin, 1e-30));
        const l1 = Math.log10(Math.max(state.xMax, 1e-29));
        return PAD.left + (Math.log10(Math.max(x, 1e-30)) - l0) / (l1 - l0 || 1) * plotW();
      }
      return PAD.left + (x - state.xMin) / (state.xMax - state.xMin || 1) * plotW();
    };

    const pxToX = (px) => {
      const f = Math.min(1, Math.max(0, (px - PAD.left) / plotW()));
      if (state.logX) {
        const l0 = Math.log10(Math.max(state.xMin, 1e-30));
        const l1 = Math.log10(Math.max(state.xMax, 1e-29));
        return Math.pow(10, l0 + f * (l1 - l0));
      }
      return state.xMin + f * (state.xMax - state.xMin);
    };

    const yToPx = (y, rightAxis) => {
      const lo = rightAxis ? state.y2Min : state.yMin;
      const hi = rightAxis ? state.y2Max : state.yMax;
      return PAD.top + (1 - (y - lo) / (hi - lo || 1)) * plotH();
    };

    function resize() {
      const rect = stage.getBoundingClientRect();
      const w = Math.max(120, Math.floor(rect.width));
      const h = Math.max(160, Math.floor(rect.height));
      const dpr = window.devicePixelRatio || 1;
      state.width = w;
      state.height = h;
      state.dpr = dpr;
      for (const c of [cBg, cTr, cOv]) {
        c.width = Math.floor(w * dpr);
        c.height = Math.floor(h * dpr);
        c.style.width = w + "px";
        c.style.height = h + "px";
      }
      drawBg();
      drawTraces();
      drawOverlay();
    }

    function drawBg() {
      const ctx = ctxBg;
      const dark = isDark();
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      ctx.clearRect(0, 0, state.width, state.height);
      ctx.fillStyle = dark ? "#0f172a" : "#ffffff";
      ctx.fillRect(0, 0, state.width, state.height);

      const pw = plotW(), ph = plotH();
      const gridColor = dark ? "#1e293b" : "#e2e8f0";
      const axisColor = dark ? "#475569" : "#94a3b8";
      const textColor = dark ? "#94a3b8" : "#475569";

      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.font = '11px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = textColor;

      // Grid X
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      if (state.logX) {
        const d0 = Math.floor(Math.log10(Math.max(state.xMin, 1e-30)));
        const d1 = Math.ceil(Math.log10(Math.max(state.xMax, 1e-29)));
        for (let d = d0; d <= d1; d++) {
          const xv = Math.pow(10, d);
          const px = xToPx(xv);
          if (px >= PAD.left && px <= PAD.left + pw) {
            ctx.beginPath(); ctx.moveTo(px, PAD.top); ctx.lineTo(px, PAD.top + ph); ctx.stroke();
            ctx.fillText(fmt(xv, state.xUnit), px, PAD.top + ph + 6);
          }
        }
      } else {
        const xStep = niceStep(state.xMax - state.xMin, Math.max(4, Math.floor(pw / 95)));
        const x0 = Math.ceil(state.xMin / xStep) * xStep;
        for (let xv = x0; xv <= state.xMax + xStep * 1e-6; xv += xStep) {
          const px = xToPx(xv);
          if (px >= PAD.left - 1 && px <= PAD.left + pw + 1) {
            ctx.beginPath(); ctx.moveTo(px, PAD.top); ctx.lineTo(px, PAD.top + ph); ctx.stroke();
            ctx.fillText(fmt(xv, state.xUnit), px, PAD.top + ph + 6);
          }
        }
      }

      // Grid Y esquerdo
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const yStep = niceStep(state.yMax - state.yMin, Math.max(3, Math.floor(ph / 45)));
      const y0 = Math.ceil(state.yMin / yStep) * yStep;
      const leftUnit = state.series.find(s => !s.rightAxis && s.visible)?.unit || "";
      for (let yv = y0; yv <= state.yMax + yStep * 1e-6; yv += yStep) {
        const py = yToPx(yv, false);
        if (py >= PAD.top - 1 && py <= PAD.top + ph + 1) {
          ctx.beginPath(); ctx.moveTo(PAD.left, py); ctx.lineTo(PAD.left + pw, py); ctx.stroke();
          ctx.fillText(fmt(yv, leftUnit), PAD.left - 6, py);
        }
      }

      // Eixo Y direito (fase em Bode)
      const rightSeries = state.series.find(s => s.rightAxis && s.visible);
      if (rightSeries) {
        ctx.textAlign = "left";
        const y2Step = niceStep(state.y2Max - state.y2Min, Math.max(3, Math.floor(ph / 45)));
        const y20 = Math.ceil(state.y2Min / y2Step) * y2Step;
        ctx.fillStyle = rightSeries.color;
        for (let yv = y20; yv <= state.y2Max + y2Step * 1e-6; yv += y2Step) {
          const py = yToPx(yv, true);
          if (py >= PAD.top - 1 && py <= PAD.top + ph + 1) {
            ctx.fillText(`${Math.round(yv)}°`, PAD.left + pw + 6, py);
          }
        }
      }

      // Borda da área do gráfico
      ctx.strokeStyle = axisColor;
      ctx.strokeRect(PAD.left, PAD.top, pw, ph);
    }

    // Decimação envelope Min-Max por coluna de pixel
    function drawSeriesEnvelope(ctx, s) {
      const x = s.x, y = s.y;
      const n = Math.min(x.length, y.length);
      if (!n) return;
      const pw = Math.floor(plotW());
      const iStart = Math.max(0, lowerBound(x, state.xMin) - 1);
      const iEnd = Math.min(n, lowerBound(x, state.xMax) + 2);
      if (iEnd <= iStart) return;

      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.6;
      ctx.setLineDash(s.dashed ? [6, 4] : []);
      ctx.beginPath();

      if (iEnd - iStart <= pw * 2) {
        let moved = false;
        for (let i = iStart; i < iEnd; i++) {
          if (state.logX && x[i] <= 0) continue;
          const v = y[i];
          if (!isFinite(v)) { moved = false; continue; }
          const px = xToPx(x[i]), py = yToPx(v, s.rightAxis);
          if (!moved) { ctx.moveTo(px, py); moved = true; }
          else ctx.lineTo(px, py);
        }
      } else {
        let prevCol = -1, colMin = Infinity, colMax = -Infinity, colFirst = NaN, colLast = NaN;
        let lastPx = NaN, lastPy = NaN;
        const flush = (col) => {
          if (!isFinite(colMin)) return;
          const px = PAD.left + col;
          if (isFinite(lastPx) && isFinite(colFirst)) {
            ctx.moveTo(lastPx, lastPy);
            ctx.lineTo(px, yToPx(colFirst, s.rightAxis));
          }
          ctx.moveTo(px, yToPx(colMax, s.rightAxis));
          ctx.lineTo(px, yToPx(colMin, s.rightAxis));
          lastPx = px;
          lastPy = yToPx(colLast, s.rightAxis);
        };
        for (let i = iStart; i < iEnd; i++) {
          if (state.logX && x[i] <= 0) continue;
          const v = y[i];
          if (!isFinite(v)) continue;
          const col = Math.floor(xToPx(x[i]) - PAD.left);
          if (col < 0 || col > pw) continue;
          if (col !== prevCol) {
            if (prevCol >= 0) flush(prevCol);
            prevCol = col;
            colMin = v; colMax = v; colFirst = v; colLast = v;
          } else {
            if (v < colMin) colMin = v;
            if (v > colMax) colMax = v;
            colLast = v;
          }
        }
        if (prevCol >= 0) flush(prevCol);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    function drawTraces() {
      const ctx = ctxTr;
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      ctx.clearRect(0, 0, state.width, state.height);
      if (!state.series.length) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD.left, PAD.top, plotW(), plotH());
      ctx.clip();
      for (const s of state.series) {
        if (s.visible) drawSeriesEnvelope(ctx, s);
      }
      ctx.restore();
    }

    function sampleAt(s, xv) {
      if (!s || !s.x || !s.y || !s.x.length) return NaN;
      const idx = lowerBound(s.x, xv);
      if (idx <= 0) return s.y[0];
      if (idx >= s.x.length) return s.y[s.y.length - 1];
      const x0 = s.x[idx - 1], x1 = s.x[idx];
      const f = x1 > x0 ? (xv - x0) / (x1 - x0) : 0;
      return s.y[idx - 1] + f * (s.y[idx] - s.y[idx - 1]);
    }

    function drawOverlay() {
      const ctx = ctxOv;
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      ctx.clearRect(0, 0, state.width, state.height);
      const pw = plotW(), ph = plotH();

      // Caixa de zoom
      if (state.dragBox) {
        const b = state.dragBox;
        ctx.fillStyle = "rgba(37, 99, 235, 0.14)";
        ctx.strokeStyle = "#2563eb";
        ctx.lineWidth = 1;
        ctx.fillRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
        ctx.strokeRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      }

      // Cursores A e B
      if (state.showCursors && state.series.length) {
        const primary = state.series.find(s => s.visible && !s.rightAxis) || state.series[0];
        const xA = pxToX(PAD.left + state.cursorA * pw);
        const xB = pxToX(PAD.left + state.cursorB * pw);
        const yA = sampleAt(primary, xA);
        const yB = sampleAt(primary, xB);
        const drawCur = (x, label, color) => {
          const px = xToPx(x);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(px, PAD.top); ctx.lineTo(px, PAD.top + ph); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = color;
          ctx.font = "bold 11px monospace";
          ctx.textAlign = "center";
          ctx.fillText(label, px, PAD.top + 10);
        };
        drawCur(xA, "A", "#f59e0b");
        drawCur(xB, "B", "#ec4899");
        const dx = xB - xA;
        const dy = yB - yA;
        const inv = Math.abs(dx) > 1e-18 ? `1/Δx=${fmt(1 / Math.abs(dx), "Hz")}` : "";
        const slope = Math.abs(dx) > 1e-18 ? `Δy/Δx=${fmt(dy / dx, "")}` : "";
        cursorInfo.textContent = `A(${fmt(xA, state.xUnit)}, ${fmt(yA, primary.unit)})  B(${fmt(xB, state.xUnit)}, ${fmt(yB, primary.unit)})  Δx=${fmt(dx, state.xUnit)}  Δy=${fmt(dy, primary.unit)}  ${inv}  ${slope}`;
      } else {
        cursorInfo.textContent = "";
      }

      // Crosshair no hover
      if (state.hover && state.series.length) {
        const { px, py } = state.hover;
        if (px >= PAD.left && px <= PAD.left + pw && py >= PAD.top && py <= PAD.top + ph) {
          ctx.strokeStyle = isDark() ? "rgba(148,163,184,0.45)" : "rgba(71,85,105,0.45)";
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(px, PAD.top); ctx.lineTo(px, PAD.top + ph);
          ctx.moveTo(PAD.left, py); ctx.lineTo(PAD.left + pw, py);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      updateMetrics();
    }

    function updateMetrics() {
      if (state.fftMode && state.fftResult) {
        const f = state.fftResult;
        metricsInfo.textContent = `FFT · f0=${fmt(f.fundamental.freq, "Hz")} · A0=${fmt(f.fundamental.amplitude, "V")} · THD=${isFinite(f.thdPercent) ? f.thdPercent.toFixed(2) + "%" : "—"}`;
        return;
      }
      const primary = state.series.find(s => s.visible && !s.rightAxis);
      if (!primary || !U() || state.logX) { metricsInfo.textContent = ""; return; }
      const xA = state.showCursors ? pxToX(PAD.left + Math.min(state.cursorA, state.cursorB) * plotW()) : state.xMin;
      const xB = state.showCursors ? pxToX(PAD.left + Math.max(state.cursorA, state.cursorB) * plotW()) : state.xMax;
      const st = U().computeSignalStats(primary.x, primary.y, xA, xB);
      if (!st.n) { metricsInfo.textContent = ""; return; }
      const freqTxt = st.crossingFreq ? ` · f≈${fmt(st.crossingFreq, "Hz")}` : "";
      metricsInfo.textContent = `${primary.label}: RMS=${fmt(st.rms, primary.unit)} · Méd=${fmt(st.mean, primary.unit)} · Vpp=${fmt(st.pkPk, primary.unit)}${freqTxt}`;
    }

    function renderLegend() {
      legendEl.innerHTML = state.series.map((s, idx) => `
        <button type="button" class="spice-wf-chip ${s.visible ? "" : "is-off"}" data-idx="${idx}">
          <span class="spice-wf-swatch" style="background:${s.color};"></span>
          <span>${s.label}</span>
        </button>
      `).join("");
      legendEl.querySelectorAll(".spice-wf-chip").forEach((btn) => {
        btn.onclick = () => {
          const s = state.series[parseInt(btn.dataset.idx, 10)];
          if (!s) return;
          s.visible = !s.visible;
          btn.classList.toggle("is-off", !s.visible);
          autoFitY();
          drawBg(); drawTraces(); drawOverlay();
        };
      });
    }

    function autoFitY() {
      const left = state.series.filter(s => !s.rightAxis);
      const right = state.series.filter(s => s.rightAxis);
      if (left.length) {
        const r1 = computeYRange(left, state.xMin, state.xMax, state.logX);
        state.yMin = r1.min; state.yMax = r1.max;
      }
      if (right.length) {
        const r2 = computeYRange(right, state.xMin, state.xMax, state.logX);
        state.y2Min = r2.min; state.y2Max = r2.max;
      }
    }

    function autoFit() {
      let mn = Infinity, mx = -Infinity;
      for (const s of state.series) {
        if (!s.visible || !s.x || !s.x.length) continue;
        const first = state.logX ? (s.x.find(v => v > 0) || s.x[0]) : s.x[0];
        const last = s.x[s.x.length - 1];
        if (first < mn) mn = first;
        if (last > mx) mx = last;
      }
      if (isFinite(mn) && isFinite(mx) && mx > mn) {
        state.xMin = mn; state.xMax = mx;
      } else {
        state.xMin = 0; state.xMax = 1;
      }
      autoFitY();
      drawBg(); drawTraces(); drawOverlay();
    }

    /* ---------- varredura .step: sobreposição de passos ---------- */
    function stepPlotsOf(p) {
      const plots = state.result?.plots || [];
      if (!p || !p.stepLabel) return [];
      return plots.map((q, i) => ({ q, i })).filter(({ q }) => q.stepLabel && q.kind === p.kind && q.xName === p.xName);
    }

    function colorWithAlpha(c, a) {
      const m = /^#([0-9a-f]{6})$/i.exec(c);
      if (m) {
        const n = parseInt(m[1], 16);
        return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
      }
      return c.replace(/^hsl\((.*)\)$/, `hsla($1,${a})`);
    }

    function stepColor(k, total, mode) {
      if (mode === "default") return PALETTE[k % PALETTE.length];
      const t = total <= 1 ? 0 : k / (total - 1);
      return `hsl(${Math.round(220 - 220 * t)},80%,50%)`; // azul → vermelho
    }

    function loadStepOverlay(p, group) {
      const mode = state.stepMode; // "all" | "highlight"
      const names = [...new Set(Object.values(p.traces).map(t => t.name))];
      if (!names.includes(state.stepTrace)) state.stepTrace = names[0];
      stepTraceSel.innerHTML = names.map(n => `<option value="${n}">${n}</option>`).join("");
      stepTraceSel.value = state.stepTrace;
      datalist.innerHTML = "";
      const series = [];
      group.forEach(({ q, i }, k) => {
        const t = q.traces[state.stepTrace];
        if (!t) return;
        const base = stepColor(k, group.length, state.stepPalette);
        const dim = mode === "highlight" && i !== state.plotIdx;
        const color = dim ? colorWithAlpha(base, 0.25) : base;
        let y = t.data;
        if (q.isComplex) {
          y = new Float64Array(t.data.length);
          for (let n = 0; n < y.length; n++) y[n] = 20 * Math.log10(Math.max(Math.hypot(t.data[n], t.imag ? t.imag[n] : 0), 1e-20));
        }
        series.push({
          id: `${q.stepLabel}:${t.name}`, label: `${q.stepLabel} · ${q.isComplex ? "dB(" + (t.displayName || t.name) + ")" : (t.displayName || t.name)}`,
          unit: q.isComplex ? "dB" : (t.unit || ""), color, visible: true, dashed: false, rightAxis: false, x: q.xData, y
        });
      });
      state.series = series;
      renderLegend();
      autoFit();
    }

    function loadPlot(idx) {
      const plots = state.result?.plots || [];
      const p = plots[idx];
      state.plotIdx = idx;
      state.plot = p || null;
      state.fftMode = false;
      state.fftResult = null;
      if (!p || p.kind === "op" || !p.xData || !p.xData.length) {
        state.series = [];
        emptyEl.classList.remove("hidden");
        emptyEl.textContent = p?.kind === "op"
          ? "Análise .op (ponto de operação) — veja os valores na aba Log & Métricas / Tabela .op."
          : "Execute uma simulação para visualizar as formas de onda.";
        renderLegend(); drawBg(); drawTraces(); drawOverlay();
        return;
      }
      emptyEl.classList.add("hidden");
      state.logX = p.kind === "ac" || p.xName === "frequency";
      state.xUnit = p.xUnit || (p.kind === "tran" ? "s" : p.kind === "ac" ? "Hz" : "");

      if (state.stepMode !== "single") {
        const group = stepPlotsOf(p);
        if (group.length > 1) return loadStepOverlay(p, group);
      }

      const seen = new Set();
      const entries = Object.values(p.traces).filter(t => {
        if (!t || seen.has(t)) return false;
        seen.add(t);
        return true;
      });
      datalist.innerHTML = entries.map(t => `<option value="${t.name}"></option>`).join("");

      const series = [];
      let cIdx = 0;
      if (p.isComplex) {
        for (const t of entries.slice(0, 4)) {
          const n = t.data.length;
          const db = new Float64Array(n);
          const phRaw = new Float64Array(n);
          for (let i = 0; i < n; i++) {
            const re = t.data[i], im = t.imag ? t.imag[i] : 0;
            db[i] = 20 * Math.log10(Math.max(Math.hypot(re, im), 1e-20));
            phRaw[i] = Math.atan2(im, re) * 180 / Math.PI;
          }
          const ph = U() ? U().unwrapPhaseDeg(phRaw) : phRaw;
          const color = PALETTE[cIdx++ % PALETTE.length];
          series.push({ id: t.name + "_db", label: `dB(${t.displayName})`, unit: "dB", color, visible: true, dashed: false, rightAxis: false, x: p.xData, y: db });
          series.push({ id: t.name + "_ph", label: `ph(${t.displayName})`, unit: "°", color, visible: true, dashed: true, rightAxis: true, x: p.xData, y: ph });
        }
      } else {
        for (const t of entries.slice(0, 6)) {
          series.push({
            id: t.name, label: t.displayName || t.name, unit: t.unit || "",
            color: PALETTE[cIdx++ % PALETTE.length],
            visible: true, dashed: false, rightAxis: false,
            x: p.xData, y: t.data
          });
        }
      }
      state.series = series;
      renderLegend();
      autoFit();
    }

    function setResult(result, plotIdx = 0) {
      state.result = result;
      const plots = result?.plots || [];
      if (plots.length > 1) {
        plotSel.classList.remove("hidden");
        plotSel.innerHTML = plots.map((p, i) => `<option value="${i}">${p.stepLabel || p.plotName || `Plot ${i + 1}`}</option>`).join("");
        plotSel.value = String(plotIdx);
      } else {
        plotSel.classList.add("hidden");
      }
      const stepped = plots.length > 1 && !!plots[0]?.stepLabel;
      stepGroup.classList.toggle("hidden", !stepped);
      if (!stepped) state.stepMode = "single";
      loadPlot(Math.min(plotIdx, Math.max(0, plots.length - 1)));
    }

    function addExpression(exprStr) {
      const s = String(exprStr || "").trim();
      if (!s || !state.plot || !U()) return;
      try {
        const compiled = U().compileTraceExpr(s);
        const evalRes = U().evalTraceExpr(compiled, (ref) => {
          const t = state.plot.traces[ref];
          if (!t) return null;
          return { re: t.data, im: t.imag || null };
        }, state.plot.xData.length);
        const color = PALETTE[state.series.length % PALETTE.length];
        state.series.push({
          id: "expr_" + Date.now().toString(36),
          label: s,
          unit: "",
          color,
          visible: true,
          dashed: false,
          rightAxis: false,
          x: state.plot.xData,
          y: evalRes.re
        });
        exprInp.value = "";
        renderLegend();
        autoFitY();
        drawBg(); drawTraces(); drawOverlay();
      } catch (err) {
        alert("Expressão inválida: " + err.message);
      }
    }

    function toggleFFT() {
      if (!state.plot || state.logX || !U()) return;
      if (state.fftMode) {
        loadPlot(state.plotIdx);
        return;
      }
      const primary = state.series.find(s => s.visible && !s.rightAxis);
      if (!primary) return;
      const fft = U().computeFFT(primary.x, primary.y, state.xMin, state.xMax, 4096);
      state.fftMode = true;
      state.fftResult = fft;
      state.logX = false;
      state.xUnit = "Hz";
      state.series = [{
        id: "fft", label: `FFT(${primary.label})`, unit: "dB",
        color: "#7c3aed", visible: true, dashed: false, rightAxis: false,
        x: fft.freq, y: fft.magDb
      }];
      renderLegend();
      autoFit();
    }

    function exportCSV() {
      const visible = state.series.filter(s => s.visible && s.x && s.y);
      if (!visible.length) return;
      const x = visible[0].x;
      const lines = [["x(" + (state.xUnit || "") + ")", ...visible.map(s => `"${s.label.replace(/"/g, '""')}"`)].join(",")];
      for (let i = 0; i < x.length; i++) {
        if (x[i] < state.xMin || x[i] > state.xMax) continue;
        lines.push([x[i], ...visible.map(s => s.y[i])].join(","));
      }
      downloadBlob(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }), "paperdash-spice-waveforms.csv");
    }

    function getPngDataUrl() {
      const out = document.createElement("canvas");
      out.width = state.width;
      out.height = state.height;
      const ctx = out.getContext("2d");
      ctx.drawImage(cBg, 0, 0, state.width, state.height);
      ctx.drawImage(cTr, 0, 0, state.width, state.height);
      ctx.drawImage(cOv, 0, 0, state.width, state.height);
      return out.toDataURL("image/png");
    }

    function exportPNG() {
      const out = document.createElement("canvas");
      out.width = state.width;
      out.height = state.height;
      const ctx = out.getContext("2d");
      ctx.drawImage(cBg, 0, 0, state.width, state.height);
      ctx.drawImage(cTr, 0, 0, state.width, state.height);
      ctx.drawImage(cOv, 0, 0, state.width, state.height);
      out.toBlob((blob) => { if (blob) downloadBlob(blob, "paperdash-spice-waveforms.png"); }, "image/png");
    }

    function getActiveMetrics() {
      if (!state.plot) return null;
      const U = root.SpiceUtils;
      const kind = state.plot.kind;
      const traces = [];
      for (const s of state.series) {
        const entry = {
          label: s.label,
          unit: s.unit || "",
          rms: null,
          avg: null,
          min: null,
          max: null,
          pkPk: null,
          freq: null,
          fc: null,
          thd: null
        };
        if (U && typeof U.computeSignalStats === "function" && s.x?.length) {
          const st = U.computeSignalStats(s.x, s.y, state.xMin, state.xMax);
          if (st) {
            entry.rms = st.rms;
            entry.avg = st.avg;
            entry.min = st.min;
            entry.max = st.max;
            entry.pkPk = st.pkPk;
            entry.freq = st.crossingFreq;
          }
        }
        if (kind === "tran" && U && typeof U.computeFFT === "function" && s.x?.length >= 16) {
          try {
            const fft = U.computeFFT(s.x, s.y, state.xMin, state.xMax, 2048);
            if (fft) {
              if (Number.isFinite(fft.fundamentalFreq) && fft.fundamentalFreq > 0) entry.freq = fft.fundamentalFreq;
              if (Number.isFinite(fft.thdPercent)) entry.thd = fft.thdPercent;
              else if (Number.isFinite(fft.thd)) entry.thd = fft.thd;
            }
          } catch (e) { /* ignore fft error on non-periodic traces */ }
        }
        if (kind === "ac" && /dB|\(dB\)/i.test(s.label) && s.x?.length >= 2) {
          let ref = -Infinity;
          for (let i = 0; i < s.y.length; i++) if (Number.isFinite(s.y[i]) && s.y[i] > ref) ref = s.y[i];
          if (Number.isFinite(ref)) {
            const target = ref - 3;
            for (let i = 1; i < s.y.length; i++) {
              const y0 = s.y[i - 1], y1 = s.y[i];
              if (y0 >= target && y1 <= target && y0 !== y1) {
                const frac = (target - y0) / (y1 - y0);
                entry.fc = s.x[i - 1] + frac * (s.x[i] - s.x[i - 1]);
                break;
              }
            }
          }
        }
        traces.push(entry);
      }
      return {
        plotName: state.plot.plotName || "",
        kind,
        xMin: state.xMin,
        xMax: state.xMax,
        xUnit: state.xUnit || "",
        traces
      };
    }

    function getSnapshot(maxPts = 400) {
      if (!state.plot) return null;
      return {
        plotName: state.plot.plotName,
        kind: state.plot.kind,
        xUnit: state.xUnit,
        series: state.series.map(s => {
          const d = decimateSimple(s.x, s.y, maxPts);
          return { label: s.label, unit: s.unit, color: s.color, dashed: s.dashed, rightAxis: s.rightAxis, x: d.x, y: d.y };
        })
      };
    }

    // Eventos de interação
    plotSel.onchange = () => loadPlot(parseInt(plotSel.value, 10));
    stepTraceSel.onchange = () => { state.stepTrace = stepTraceSel.value; loadPlot(state.plotIdx); };
    el('[data-act="add-expr"]').onclick = () => addExpression(exprInp.value);
    exprInp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); addExpression(exprInp.value); } };
    el('[data-act="cursors"]').onclick = () => { state.showCursors = !state.showCursors; drawOverlay(); };
    el('[data-act="fft"]').onclick = toggleFFT;
    el('[data-act="fit"]').onclick = autoFit;
    el('[data-act="csv"]').onclick = exportCSV;
    el('[data-act="png"]').onclick = exportPNG;

    cOv.addEventListener("dblclick", autoFit);
    cOv.addEventListener("wheel", (e) => {
      if (!state.series.length) return;
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.18 : 1 / 1.18;
      const rect = cOv.getBoundingClientRect();
      const px = e.clientX - rect.left;
      if (e.shiftKey) {
        const mid = (state.yMin + state.yMax) / 2;
        const half = (state.yMax - state.yMin) / 2 * factor;
        state.yMin = mid - half; state.yMax = mid + half;
      } else {
        const f = Math.min(1, Math.max(0, (px - PAD.left) / plotW()));
        if (state.logX) {
          const l0 = Math.log10(state.xMin), l1 = Math.log10(state.xMax);
          const c = l0 + f * (l1 - l0);
          state.xMin = Math.pow(10, c - (c - l0) * factor);
          state.xMax = Math.pow(10, c + (l1 - c) * factor);
        } else {
          const c = state.xMin + f * (state.xMax - state.xMin);
          state.xMin = c - (c - state.xMin) * factor;
          state.xMax = c + (state.xMax - c) * factor;
        }
        autoFitY();
      }
      drawBg(); drawTraces(); drawOverlay();
    }, { passive: false });

    cOv.addEventListener("pointerdown", (e) => {
      if (!state.series.length) return;
      const rect = cOv.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      if (state.showCursors) {
        const pA = PAD.left + state.cursorA * plotW();
        const pB = PAD.left + state.cursorB * plotW();
        if (Math.abs(px - pA) < 12) { state.draggingCursor = "A"; cOv.setPointerCapture(e.pointerId); return; }
        if (Math.abs(px - pB) < 12) { state.draggingCursor = "B"; cOv.setPointerCapture(e.pointerId); return; }
      }
      state.dragBox = { x0: px, y0: py, x1: px, y1: py };
      cOv.setPointerCapture(e.pointerId);
    });

    cOv.addEventListener("pointermove", (e) => {
      const rect = cOv.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      state.hover = { px, py };
      if (state.draggingCursor) {
        const f = Math.min(1, Math.max(0, (px - PAD.left) / plotW()));
        if (state.draggingCursor === "A") state.cursorA = f;
        else state.cursorB = f;
      } else if (state.dragBox) {
        state.dragBox.x1 = px; state.dragBox.y1 = py;
      }
      drawOverlay();
    });

    cOv.addEventListener("pointerup", () => {
      if (state.draggingCursor) { state.draggingCursor = null; return; }
      if (state.dragBox) {
        const b = state.dragBox;
        state.dragBox = null;
        if (Math.abs(b.x1 - b.x0) > 10 && Math.abs(b.y1 - b.y0) > 10) {
          const x0 = pxToX(Math.min(b.x0, b.x1));
          const x1 = pxToX(Math.max(b.x0, b.x1));
          if (x1 > x0) {
            state.xMin = x0; state.xMax = x1;
            autoFitY();
            drawBg(); drawTraces();
          }
        }
        drawOverlay();
      }
    });

    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();

    return {
      setResult, resize, autoFit, exportCSV, exportPNG, getPngDataUrl, getActiveMetrics, getSnapshot,
      destroy: () => ro.disconnect()
    };
  }

  root.SpiceWaveforms = { mount };
})(window);
