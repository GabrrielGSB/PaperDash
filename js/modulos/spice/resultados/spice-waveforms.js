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
  const LINE_WIDTH = 1.5;
  const PAD = { left: 62, right: 56, top: 14, bottom: 26 };

  const U = () => root.SpiceUtils;
  const fmt = (v, unit) => (U() ? U().formatSI(v, unit, 3) : String(Number(v).toPrecision(3)) + (unit ? " " + unit : ""));
  const isDark = () => document.documentElement.classList.contains("dark");

  const esc = (v) => escapeHtml(v);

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
          <select class="pd-select spice-wf-plot-sel hidden" data-role="plot-sel" title="Selecionar plot / passo"></select>
          <div class="spice-wf-tb-group hidden" data-role="step-group">
            <select class="pd-select" data-role="step-trace" title="Traço comparado entre os passos"></select>
          </div>
          <div class="spice-wf-legend" data-role="legend"></div>
          <div class="spice-wf-tb-group">
            <div class="spice-dropdown" data-role="export">
              <button type="button" class="spice-btn spice-wf-export" data-role="export-btn" title="Exportar o gráfico" aria-label="Exportar o gráfico" aria-haspopup="menu" aria-expanded="false">
                <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.500M7.500 8L12 3.500 16.500 8M4.500 14v4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/></svg>
              </button>
              <div class="spice-dropdown-menu hidden" data-role="export-menu" role="menu">
                <button type="button" class="spice-btn" role="menuitem" data-act="png"><svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="4.500" width="17" height="15" rx="2"/><circle cx="8.500" cy="9.500" r="1.500"/><path d="M4 17l5-4.500 3.500 3 3.500-4 4.500 5"/></svg>Imagem (PNG)</button>
                <button type="button" class="spice-btn" role="menuitem" data-act="csv"><svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.500" y="4.500" width="17" height="15" rx="2"/><path d="M3.500 9.500h17M3.500 14.500h17M9.500 4.500v15"/></svg>Dados (CSV)</button>
              </div>
            </div>
          </div>
        </div>

        <div class="spice-wf-stage" data-role="stage">
          <canvas data-layer="bg"></canvas>
          <canvas data-layer="trace"></canvas>
          <canvas data-layer="overlay"></canvas>
          <div class="spice-wf-empty" data-role="empty">Execute uma simulação para visualizar as formas de onda.</div>
        </div>

        <div class="spice-wf-footer" data-role="footer">
          <span data-role="hover-info" class="spice-wf-hover"></span>
          <span data-role="cursor-info"></span>
          <span data-role="metrics-info"></span>
        </div>
      </div>
    `;

    const el = (sel) => container.querySelector(sel);
    const exportBtn = el('[data-role="export-btn"]'), exportMenu = el('[data-role="export-menu"]');
    const toggleExport = (open) => {
      exportMenu.classList.toggle("hidden", !open);
      exportBtn.setAttribute("aria-expanded", String(open));
    };
    exportBtn.addEventListener("click", () => toggleExport(exportMenu.classList.contains("hidden")));
    exportMenu.addEventListener("click", () => toggleExport(false));
    // Fecha com um clique fora ou Esc; o gráfico é refeito a cada abertura do módulo, então os ouvintes saem junto com ele
    const onOutside = (e) => {
      if (!container.isConnected || !exportBtn.isConnected) {
        document.removeEventListener("pointerdown", onOutside, true);
        document.removeEventListener("keydown", onOutside, true);
        return;
      }
      // O gráfico decide sozinho, pelo que está embaixo do clique
      if (state.selected && e.type === "pointerdown" && !stage.contains(e.target) && !e.target.closest?.(".spice-wf-chip, #spice-wf-radial, .kb-color-popover")) selectSeries(null);
      if (state.selected && (e.key === "Delete" || e.key === "Backspace") && !e.target.closest?.("input, textarea, select")) {
        e.preventDefault();
        e.stopPropagation(); // o esquemático também apaga o que está selecionado nele
        return removeSeries(state.selected);
      }
      if (e.type === "keydown" ? e.key === "Escape" : !el('[data-role="export"]').contains(e.target)) toggleExport(false);
    };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onOutside, true);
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
    const cursorInfo = el('[data-role="cursor-info"]');
    const hoverInfo = el('[data-role="hover-info"]');
    const metricsInfo = el('[data-role="metrics-info"]');

    const state = {
      result: null,
      probes: [],        // curvas puxadas do esquemático: { key, label, unit, compute(plot) }
      pulled: false,     // alguém já puxou uma curva: as automáticas não voltam mais
      hidden: new Set(), removed: new Set(), // ids das curvas ocultadas e apagadas pelo indicador
      styles: new Map(), // aparência escolhida para cada curva: { color, width, line, axis }
      live: null,        // tempo real: { span, running, zoom }; a janela do gráfico anda com o tempo
      selected: null,    // id da curva selecionada no indicador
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
      fftResult: null,
      ...opts.keep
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
      const rect = { width: stage.clientWidth, height: stage.clientHeight }; // sem a escala da animação da janela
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
      const hasLeft = !state.series.length || state.series.some(s => !s.rightAxis && s.visible); // tudo no eixo da direita
      const leftUnit = state.series.find(s => !s.rightAxis && s.visible)?.unit || "";
      for (let yv = y0; yv <= state.yMax + yStep * 1e-6; yv += yStep) {
        const py = yToPx(yv, false);
        if (py >= PAD.top - 1 && py <= PAD.top + ph + 1) {
          ctx.beginPath(); ctx.moveTo(PAD.left, py); ctx.lineTo(PAD.left + pw, py); ctx.stroke();
          if (hasLeft) ctx.fillText(fmt(yv, leftUnit), PAD.left - 6, py);
        }
      }

      // Eixo Y direito (fase em Bode)
      const rightSeries = state.series.find(s => s.rightAxis && s.visible);
      if (rightSeries) {
        ctx.textAlign = "left";
        const y2Step = niceStep(state.y2Max - state.y2Min, Math.max(3, Math.floor(ph / 45)));
        const y20 = Math.ceil(state.y2Min / y2Step) * y2Step;
        // Corrente e potência juntas à direita: a escala é a mesma, mas não tem uma unidade só
        const rightUnits = new Set(state.series.filter(s => s.rightAxis && s.visible).map(s => s.unit));
        const rightUnit = rightUnits.size === 1 ? rightSeries.unit : "";
        ctx.fillStyle = rightUnits.size === 1 ? rightSeries.color : textColor;
        for (let yv = y20; yv <= state.y2Max + y2Step * 1e-6; yv += y2Step) {
          const py = yToPx(yv, true);
          if (py >= PAD.top - 1 && py <= PAD.top + ph + 1) {
            ctx.fillText(rightUnit === "°" ? `${Math.round(yv)}°` : fmt(yv, rightUnit), PAD.left + pw + 6, py);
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

      if (s.line === "points") return drawSeriesPoints(ctx, s, iStart, iEnd);

      const w = s.width, broken = s.line !== "solid";
      ctx.strokeStyle = s.color;
      ctx.lineWidth = w;
      ctx.lineJoin = "round";
      ctx.lineCap = broken && s.line === "dotted" ? "round" : "butt";
      ctx.setLineDash(!broken ? [] : s.line === "dotted" ? [0.01, w * 1.6 + 2.5] : [4.5 + w * 1.5, 3 + w]);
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
          if (broken) { // um caminho só: a cada recomeço, o tracejado voltaria ao início
            const at = (v) => yToPx(v, s.rightAxis);
            if (isFinite(lastPx)) ctx.lineTo(px, at(colFirst)); else ctx.moveTo(px, at(colFirst));
            if (Math.abs(at(colMax) - at(colMin)) > 2) { ctx.lineTo(px, at(colMax)); ctx.lineTo(px, at(colMin)); }
            ctx.lineTo(px, at(colLast));
            lastPx = px;
            return;
          }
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

    // Só os valores calculados pelo motor. Onde são muitos, mostra os que cabem sem encostar um no outro
    function drawSeriesPoints(ctx, s, iStart, iEnd) {
      const r = s.width * 0.8 + 0.9, gap = r * 2 + 2.5;
      let lx = -Infinity, ly = 0;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      for (let i = iStart; i < iEnd; i++) {
        if (!isFinite(s.y[i]) || (state.logX && s.x[i] <= 0)) continue;
        const px = xToPx(s.x[i]), py = yToPx(s.y[i], s.rightAxis);
        if (Math.hypot(px - lx, py - ly) < gap) continue;
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, Math.PI * 2);
        lx = px; ly = py;
      }
      ctx.fill();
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
        const primary = primarySeries() || state.series[0];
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

      showHoverValue();
      updateMetrics();
    }

    // No canto esquerdo do rodapé, o valor da curva selecionada no instante do mouse; sem seleção, o da curva sob ele.
    // Um ponto marca o lugar na curva
    const QUANTITY = { V: "Tensão", A: "Corrente", W: "Potência", dB: "Ganho", "°": "Fase" };
    function showHoverValue() {
      const { px, py } = state.hover || {}, live = state.hover && !state.dragBox && !state.draggingCursor;
      let at = live ? curvePointAt(px, py) : null;
      cOv.style.cursor = at ? "pointer" : "";
      const picked = live && state.series.find(s => s.id === state.selected && s.visible && s.x?.length);
      if (picked && px >= PAD.left && px <= PAD.left + plotW() && py >= PAD.top && py <= PAD.top + plotH()) {
        const x = pxToX(px), inside = x >= picked.x[0] && x <= picked.x[picked.x.length - 1];
        at = inside ? { s: picked, x, y: sampleAt(picked, x) } : null;
      }
      hoverInfo.textContent = "";
      cursorInfo.style.visibility = metricsInfo.style.visibility = "";
      if (!at) return;
      const { s, x, y } = at, unit = state.fftMode ? "dB" : s.unit;
      const value = unit === "dB" || unit === "°" ? `${y.toFixed(2)}${unit === "°" ? "°" : " dB"}` : U() ? U().formatSI(y, unit, 4) : `${y} ${unit}`;
      const xName = state.fftMode || state.logX ? "f" : state.plot?.kind === "tran" ? "t" : "x";
      const dot = document.createElement("i");
      dot.style.background = s.color;
      // Nos nomes dB(…) e ph(…), a grandeza já está dita
      const name = /^(dB|ph|FFT)\(/.test(s.label) || !QUANTITY[unit] ? s.label : `${QUANTITY[unit]} ${s.label}`;
      hoverInfo.append(dot, `${name}: ${value} · ${xName} = ${fmt(x, state.xUnit)}`);
      // Ocupa o lugar dos cursores; as medidas da direita só saem se faltar espaço. A altura do rodapé não muda
      cursorInfo.style.visibility = "hidden";
      if (hoverInfo.offsetLeft + hoverInfo.offsetWidth + 12 > metricsInfo.offsetLeft) metricsInfo.style.visibility = "hidden";
      const dotY = yToPx(y, s.rightAxis);
      if (dotY < PAD.top || dotY > PAD.top + plotH()) return; // fora da vista, com o eixo ampliado
      ctxOv.beginPath();
      ctxOv.arc(xToPx(x), dotY, Math.max(4, s.width / 2 + 2.5), 0, Math.PI * 2);
      ctxOv.fillStyle = s.color;
      ctxOv.fill();
      ctxOv.lineWidth = 1.5;
      ctxOv.strokeStyle = isDark() ? "#0f172a" : "#ffffff";
      ctxOv.stroke();
    }

    // A curva das medidas, dos cursores e do espectro: a selecionada ou a primeira à vista
    const primarySeries = () => state.series.find(s => s.id === state.selected && s.visible) || state.series.find(s => s.visible && !s.rightAxis) || state.series.find(s => s.visible);

    // A conta passa pela curva inteira: só é refeita quando mudam os vetores ou o trecho medido, não a cada movimento do mouse.
    // Quem troca o conteúdo dos vetores (loadPlot e o tempo real) apaga a conta guardada
    let measured = null; // { x, y, a, b, st }
    function statsOf(x, y, a, b) {
      if (measured?.x !== x || measured.y !== y || measured.a !== a || measured.b !== b) measured = { x, y, a, b, st: U().computeSignalStats(x, y, a, b) };
      return measured.st;
    }

    function updateMetrics() {
      if (state.fftMode && state.fftResult) {
        const f = state.fftResult;
        metricsInfo.textContent = `FFT · f0=${fmt(f.fundamental.freq, "Hz")} · A0=${fmt(f.fundamental.amplitude, "V")} · THD=${isFinite(f.thdPercent) ? f.thdPercent.toFixed(2) + "%" : "—"}`;
        return;
      }
      const primary = primarySeries();
      if (!primary || !U() || state.logX) { metricsInfo.textContent = ""; return; }
      const xA = state.showCursors ? pxToX(PAD.left + Math.min(state.cursorA, state.cursorB) * plotW()) : state.xMin;
      const xB = state.showCursors ? pxToX(PAD.left + Math.max(state.cursorA, state.cursorB) * plotW()) : state.xMax;
      const st = statsOf(primary.x, primary.y, xA, xB);
      if (!st.n) { metricsInfo.textContent = ""; return; }
      const freqTxt = st.crossingFreq ? ` · f≈${fmt(st.crossingFreq, "Hz")}` : "";
      metricsInfo.textContent = `${primary.label}: RMS=${fmt(st.rms, primary.unit)} · Méd=${fmt(st.mean, primary.unit)} · Vpp=${fmt(st.pkPk, primary.unit)}${freqTxt}`;
    }

    function renderLegend() {
      for (const s of state.series) {
        s.base ||= { color: s.color, rightAxis: s.rightAxis };
        const style = state.styles.get(s.id) || {};
        s.color = root.SpiceRadial?.colorHex(style.color) || s.base.color;
        s.rightAxis = style.axis ? style.axis === "right" : s.base.rightAxis;
        s.width = style.width || LINE_WIDTH;
        s.line = style.line || (s.dashed ? "dashed" : "solid");
      }
      legendEl.innerHTML = state.series.map((s, idx) => `
        <button type="button" class="spice-wf-chip ${s.visible ? "" : "is-off"}" data-idx="${idx}" aria-pressed="false" title="Clique seleciona (Delete apaga) · dois cliques ocultam ou mostram · botão direito edita">
          <span class="spice-wf-swatch" style="background:${s.color};"></span>
          <span>${esc(s.label)}</span>
        </button>
      `).join("");
      legendEl.querySelectorAll(".spice-wf-chip").forEach((btn) => {
        const s = state.series[parseInt(btn.dataset.idx, 10)];
        btn.onclick = () => selectSeries(s.id);
        btn.ondblclick = () => toggleHidden(s);
      });
    }

    function selectSeries(id) {
      state.selected = state.series.some(s => s.id === id) ? id : null;
      legendEl.querySelectorAll(".spice-wf-chip").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(state.series[btn.dataset.idx]?.id === state.selected));
      });
      drawTraces(); drawOverlay();
    }

    function toggleHidden(s) {
      s.visible = !s.visible;
      if (!state.fftMode) state.hidden[s.visible ? "delete" : "add"](s.id);
      legendEl.querySelectorAll(".spice-wf-chip").forEach((btn) => btn.classList.toggle("is-off", !state.series[btn.dataset.idx]?.visible));
      autoFitY();
      drawBg(); drawTraces(); drawOverlay();
    }

    // patch: o que muda na aparência; null volta ao padrão. O zoom do tempo não muda
    function restyle(id, patch) {
      if (patch) state.styles.set(id, { ...state.styles.get(id), ...patch });
      else state.styles.delete(id);
      renderLegend();
      selectSeries(state.selected);
      if (!patch || patch.axis) autoFitY();
      drawBg(); drawTraces(); drawOverlay();
    }

    const seriesAt = (px, py) => curvePointAt(px, py)?.s;

    // O ponto { s, x, y } da curva à vista mais perto do ponto do gráfico, até 9 px dele
    function curvePointAt(px, py) {
      let best = null, min = 9;
      if (px < PAD.left - 9 || px > PAD.left + plotW() + 9 || py < PAD.top - 9 || py > PAD.top + plotH() + 9) return null;
      const xa = pxToX(px - 9), xb = pxToX(px + 9);
      for (const s of state.series) {
        if (!s.visible || !s.x?.length) continue;
        const end = Math.min(s.x.length - 1, lowerBound(s.x, xb) + 1);
        for (let i = Math.max(1, lowerBound(s.x, xa)); i <= end; i++) {
          if (!isFinite(s.y[i - 1]) || !isFinite(s.y[i]) || (state.logX && s.x[i - 1] <= 0)) continue;
          const x0 = xToPx(s.x[i - 1]), y0 = yToPx(s.y[i - 1], s.rightAxis), dx = xToPx(s.x[i]) - x0, dy = yToPx(s.y[i], s.rightAxis) - y0;
          const t = Math.min(1, Math.max(0, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1)));
          const d = Math.hypot(px - x0 - t * dx, py - y0 - t * dy) - s.width / 2;
          if (d < min) { min = d; best = { s, x: pxToX(x0 + t * dx), y: s.y[i - 1] + t * (s.y[i] - s.y[i - 1]) }; }
        }
      }
      return best;
    }

    function removeSeries(id) {
      const s = state.series.find(x => x.id === id);
      if (!s) return;
      if (!state.fftMode) { // apagar o espectro só volta às curvas no tempo
        state.removed.add(id);
        state.styles.delete(id);
        // Em .ac cada ponta de prova dá duas curvas, ganho e fase: ela sai quando as duas forem apagadas
        if (s.probe && !state.series.some(x => x !== s && x.probe === s.probe)) state.probes = state.probes.filter(p => p.key !== s.probe);
      }
      loadPlot(state.plotIdx);
    }

    function autoFitY() {
      const left = state.series.filter(s => !s.rightAxis);
      const right = state.series.filter(s => s.rightAxis);
      if (left.length || !right.length) {
        const r1 = computeYRange(left, state.xMin, state.xMax, state.logX);
        state.yMin = r1.min; state.yMax = r1.max;
      }
      if (right.length) {
        const r2 = computeYRange(right, state.xMin, state.xMax, state.logX);
        state.y2Min = r2.min; state.y2Max = r2.max;
      }
    }

    function autoFit() {
      if (state.live?.running) state.live.zoom = 1;
      let mn = Infinity, mx = -Infinity;
      // Sem curva à vista, vale o tempo todo da simulação
      const visible = state.series.filter(s => s.visible && s.x?.length);
      const base = visible.length ? visible : state.series.length ? state.series : state.plot?.xData?.length ? [{ x: state.plot.xData }] : [];
      for (const s of base) {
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
      measured = null;
      state.fftMode = false;
      state.fftResult = null;
      if (!p || p.kind === "op" || !p.xData || !p.xData.length) {
        state.series = [];
        emptyEl.classList.remove("hidden");
        emptyEl.textContent = p?.kind === "op"
          ? "Análise .op (ponto de operação) — veja os valores na janela Log e métricas."
          : "Execute uma simulação para visualizar as formas de onda.";
        renderLegend(); drawBg(); drawTraces(); drawOverlay();
        return;
      }
      state.logX = p.kind === "ac" || p.xName === "frequency";
      state.xUnit = p.xUnit || (p.kind === "tran" ? "s" : p.kind === "ac" ? "Hz" : "");

      if (state.stepMode !== "single") {
        const group = stepPlotsOf(p);
        emptyEl.classList.add("hidden");
        if (group.length > 1) return loadStepOverlay(p, group);
      }

      // No tempo só aparece o que for puxado do esquemático; .ac e .dc começam com as primeiras curvas
      const probed = state.probes.flatMap((probe) => {
        const wave = probe.compute(p);
        return wave ? probeSeries(probe, wave, p) : [];
      });
      state.series = (probed.length || state.pulled || p.kind === "tran" ? probed : autoSeries(p)).filter(s => !state.removed.has(s.id));
      for (const s of state.series) s.visible = !state.hidden.has(s.id);
      emptyEl.classList.toggle("hidden", state.series.length > 0);
      emptyEl.textContent = opts.emptyHint?.() || "Clique num nó, fio ou componente do esquemático para ver a curva. Shift: corrente · Ctrl: potência.";
      spreadAxes();
      renderLegend();
      selectSeries(state.selected);
      autoFit();
    }

    // As primeiras curvas do resultado, sem ninguém ter puxado nada
    function autoSeries(p) {
      const seen = new Set();
      const entries = Object.values(p.traces).filter(t => {
        if (!t || seen.has(t)) return false;
        seen.add(t);
        return true;
      });

      // As correntes pedidas para as pontas de prova (@d1[id]) só aparecem se alguém as puxar
      const shown = entries.filter(t => !t.name.includes("@"));
      const series = [];
      let cIdx = 0;
      if (p.isComplex) {
        for (const t of shown.slice(0, 4)) {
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
        for (const t of shown.slice(0, 6)) {
          series.push({
            id: t.name, label: t.displayName || t.name, unit: t.unit || "",
            color: PALETTE[cIdx++ % PALETTE.length],
            visible: true, dashed: false, rightAxis: false,
            x: p.xData, y: t.data
          });
        }
      }
      return series;
    }

    /* ---------- pontas de prova ---------- */

    // Correntes em mA somem ao lado de tensões: com grandezas diferentes no gráfico, só a primeira fica no eixo da esquerda
    function spreadAxes() {
      if (state.plot?.isComplex) return;
      const left = ["V", "A", "W"].find(u => state.series.some(s => s.unit === u));
      for (const s of state.series) s.rightAxis = ["V", "A", "W"].includes(s.unit) && s.unit !== left;
    }

    function probeSeries(probe, wave, p) {
      const used = new Set(state.probes.filter(x => x !== probe).map(x => x.color));
      const color = probe.color ||= PALETTE.find(c => !used.has(c)) || PALETTE[state.probes.length % PALETTE.length];
      const base = { color, visible: true, x: p.xData, probe: probe.key };
      if (!p.isComplex) return [{ ...base, id: probe.key, label: probe.label, unit: probe.unit, dashed: false, rightAxis: false, y: wave.re }];
      const n = wave.re.length, db = new Float64Array(n), ph = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const im = wave.im ? wave.im[i] : 0;
        db[i] = 20 * Math.log10(Math.max(Math.hypot(wave.re[i], im), 1e-20));
        ph[i] = Math.atan2(im, wave.re[i]) * 180 / Math.PI;
      }
      return [
        { ...base, id: `${probe.key}_db`, label: `dB(${probe.label})`, unit: "dB", dashed: false, rightAxis: false, y: db },
        { ...base, id: `${probe.key}_ph`, label: `ph(${probe.label})`, unit: "°", dashed: true, rightAxis: true, y: U() ? U().unwrapPhaseDeg(ph) : ph }
      ];
    }

    const hasProbe = (key) => state.probes.some(p => p.key === key);
    // A cor em que a curva está desenhada, para quem marca o ponto medido fora do gráfico
    const probeColor = (key) => state.series.find(s => s.probe === key)?.color || state.probes.find(p => p.key === key)?.color || null;

    // Em .ac e .dc, a primeira curva puxada toma o lugar das automáticas. Devolve se ela ficou no gráfico
    function toggleProbe(probe) {
      const on = !hasProbe(probe.key);
      // No tempo real, a curva pode ainda não estar sendo guardada: ela entra e o motor passa a guardá-la
      if (on && !(state.plot && probe.compute(state.plot)) && !(state.live && probe.needs)) return null;
      if (on) {
        state.pulled = true;
        for (const id of [probe.key, `${probe.key}_db`, `${probe.key}_ph`]) { state.hidden.delete(id); state.removed.delete(id); state.styles.delete(id); }
      }
      state.probes = on ? [...state.probes, { ...probe }] : state.probes.filter(p => p.key !== probe.key);
      state.stepMode = "single";
      loadPlot(state.plotIdx);
      opts.onProbesChanged?.();
      return on;
    }
    // O que o tempo real precisa guardar para as curvas do gráfico existirem
    function probesNeeds() {
      const out = { nets: new Set(), currents: new Set(), traces: new Set() };
      for (const p of state.probes) for (const k of Object.keys(out)) for (const v of p.needs?.[k] || []) out[k].add(v);
      return out;
    }

    // Outro circuito: as pontas de prova do anterior não valem
    function clearProbes() {
      state.probes = [];
      state.pulled = false;
      state.hidden.clear();
      state.styles.clear();
      state.removed.clear();
      opts.onProbesChanged?.();
    }

    /* Tempo real. plot: os últimos segundos, refeito a cada quadro; span: segundos de circuito na largura do gráfico;
       running: false deixa a última tela parada, para medir e ampliar. null: volta a ser um resultado comum */
    function setLive(plot, { span = 1, running = true } = {}) {
      if (!plot) { state.live = null; return; }
      const first = !state.live;
      state.live = { span, running, zoom: state.live?.zoom || 1 };
      if (first || state.result?.plots?.[0]?.id !== "live") {
        state.result = { plots: [plot] };
        showPlots(false);
        stepGroup.classList.add("hidden");
        state.stepMode = "single";
        loadPlot(0);
      }
      state.result.plots[0] = plot;
      if (state.fftMode || !plot.xData.length) return; // o espectro fica no instante em que foi pedido
      state.plot = plot;
      measured = null;
      // Curva pedida no meio da simulação: ela aparece quando o motor passa a guardá-la
      if (state.probes.some(p => !state.series.some(s => s.probe === p.key) && p.compute(plot))) loadPlot(0);
      for (const s of state.series) {
        const probe = state.probes.find(p => p.key === s.probe), wave = probe?.compute(plot);
        s.x = plot.xData;
        s.y = wave ? wave.re : new Float64Array(plot.xData.length).fill(NaN);
      }
      const end = plot.xData[plot.xData.length - 1], width = span * state.live.zoom;
      state.xMin = Math.max(0, end - width);
      state.xMax = state.xMin + width;
      const before = { yMin: state.yMin, yMax: state.yMax, y2Min: state.y2Min, y2Max: state.y2Max };
      autoFitY();
      // A escala cresce na hora, mas só encolhe quando sobra bastante, para o gráfico não ficar pulando
      for (const [a, b] of [["yMin", "yMax"], ["y2Min", "y2Max"]]) {
        if (before[a] <= state[a] && before[b] >= state[b] && before[b] - before[a] < 1.7 * (state[b] - state[a])) { state[a] = before[a]; state[b] = before[b]; }
      }
      drawBg(); drawTraces(); drawOverlay();
    }

    // A lista dos resultados. No app, quem aparece é o desenho próprio dela (PDSelect)
    function showPlots(on) {
      plotSel.classList.toggle("hidden", !on);
      plotSel._pdTrigger?.classList.toggle("hidden", !on);
      if (plotSel._pdTrigger && typeof refreshCustomSelect === "function") refreshCustomSelect(plotSel);
    }

    function setResult(result, plotIdx = 0) {
      state.live = null;
      state.result = result;
      const plots = result?.plots || [];
      if (plots.length > 1) {
        plotSel.innerHTML = plots.map((p, i) => `<option value="${i}">${p.stepLabel || p.plotName || `Plot ${i + 1}`}</option>`).join("");
        plotSel.value = String(plotIdx);
        showPlots(true);
      } else {
        showPlots(false);
      }
      const stepped = plots.length > 1 && !!plots[0]?.stepLabel;
      stepGroup.classList.toggle("hidden", !stepped);
      if (!stepped) state.stepMode = "single";
      loadPlot(Math.min(plotIdx, Math.max(0, plots.length - 1)));
    }

    // Devolve o motivo quando não dá para mostrar; "" quando a curva entrou no gráfico
    function addExpression(exprStr) {
      const s = String(exprStr || "").trim();
      if (!s) return "Escreva uma expressão, por exemplo V(out)";
      if (!state.plot || !U()) return "Execute uma simulação primeiro";
      let compiled;
      try {
        compiled = U().compileTraceExpr(s);
      } catch (err) {
        return `Expressão inválida: ${err.message}`;
      }
      const evaluate = (plot) => {
        const w = U().evalTraceExpr(compiled, (ref) => {
          const t = plot.traces[ref];
          return t ? { re: t.data, im: t.imag || null } : opts.resolve?.(plot, ref) || null;
        }, plot.xData.length);
        return { re: w.re, im: w.im || null };
      };
      // O que guardar para a expressão existir; referência que não se sabe pedir não entra
      const needs = { nets: new Set(), currents: new Set(), traces: new Set() };
      for (const ref of compiled.refs) {
        const need = opts.resolveNeeds?.(ref);
        if (!need) { needs.nets = null; break; }
        for (const k of Object.keys(needs)) for (const v of need[k] || []) needs[k].add(v);
      }
      try {
        evaluate(state.plot);
      } catch (err) {
        // No tempo real, traço que ainda não é guardado passa a ser: a expressão entra e a curva aparece
        if (!(state.live && needs.nets && /^Traço desconhecido: /.test(err.message))) {
          return /^Traço desconhecido: /.test(err.message) ? `${err.message.slice(20)} não existe neste circuito` : err.message;
        }
      }
      // Só somas e diferenças de uma mesma grandeza têm unidade certa
      const kinds = new Set(compiled.refs.map(r => (/^v\(/.test(r) ? "V" : /^@|^i\w?\(/.test(r) ? "A" : "")));
      const linear = compiled.rpn.every(t => t.t === "ref" || (t.t === "op" && ["+", "-", "neg"].includes(t.v)));
      const probe = {
        key: `expr:${s.replace(/\s+/g, "").toLowerCase()}`, label: s, unit: linear && kinds.size === 1 ? [...kinds][0] : "",
        needs: needs.nets ? needs : undefined,
        compute(plot) { try { return evaluate(plot); } catch (_) { return null; } } // outro circuito pode não ter o traço
      };
      if (!hasProbe(probe.key)) toggleProbe(probe);
      return "";
    }

    function toggleFFT() {
      if (!state.plot || state.logX || !U()) return;
      if (state.fftMode) {
        loadPlot(state.plotIdx);
        return;
      }
      const primary = primarySeries();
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
      downloadBlob(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }), "paperdash-spice-formas-de-onda.csv");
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
      out.toBlob((blob) => { if (blob) downloadBlob(blob, "paperdash-spice-formas-de-onda.png"); }, "image/png");
    }

    function getActiveMetrics() {
      if (!state.plot) return null;
      const U = root.SpiceUtils;
      const kind = state.plot.kind;
      const traces = [];
      // O relatório traz as medidas mesmo sem curva no gráfico
      for (const s of state.series.length ? state.series : state.plot.xData?.length && kind !== "op" ? autoSeries(state.plot) : []) {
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
    /* ---------- menu circular (botão direito no gráfico) ---------- */

    const WAVE = "M3 17C8.500 17 9 7 21 7", TRASH = '<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M10 11v6M14 11v6"/>';
    const LINES = [
      ["solid", "Contínua", `<path d="${WAVE}"/>`],
      ["dashed", "Tracejada", `<path d="${WAVE}" stroke-dasharray="4 3.500" stroke-linecap="butt"/>`],
      ["dotted", "Pontilhada", `<path d="${WAVE}" stroke-width="2.600" stroke-dasharray="0.010 4"/>`],
      ["points", "Só pontos calculados", '<g fill="currentColor" stroke="none"><circle cx="4" cy="17" r="2"/><circle cx="9.500" cy="14.500" r="2"/><circle cx="14" cy="9.500" r="2"/><circle cx="20" cy="7" r="2"/></g>']
    ];

    // Botão direito numa curva: a aparência dela. A mesma roda de cores dos componentes, e a espessura muda pela rolagem
    function curveMenu(id, x, y) {
      const current = () => state.series.find(s => s.id === id);
      const width = () => { const px = `${String(current().width).replace(".", ",")} px`; return { label: `Espessura: ${px} (role o mouse)`, badge: px.replace(" ", "") }; };
      selectSeries(id);
      root.SpiceRadial.open("spice-wf-radial", x, y, ({ menu, close, show }) => {
        const main = () => {
          const s = current(), line = LINES.find(l => l[0] === s.line), color = state.styles.get(id)?.color || s.base.color;
          return [
            root.SpiceRadial.colorAction(color, () => root.SpiceRadial.colorPage(menu, { current: color, close, pick: (c) => restyle(id, { color: c }), back: () => show(main()) })),
            ["width", width().label, { html: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><path d="M4 5.500h16" stroke-width="1.300"/><path d="M4 11h16" stroke-width="2.600"/><path d="M5 18h14" stroke-width="4.600"/></svg><span class="spice-radial-badge">${width().badge}</span>` }, () => {}, true, false, (step, e) => {
              const now = current().width, next = Math.min(12, Math.max(0.5, Math.round((now + step * (e.shiftKey ? 0.5 : 0.1)) * 10) / 10));
              if (next !== now) restyle(id, { width: next });
              return width();
            }],
            ["page:line", `Traço: ${line[1].toLowerCase()}`, line[2], () => show(LINES.map(([key, name, icon]) => [`line-${key}`, name, icon, () => restyle(id, { line: key }), false, current().line === key]), () => show(main())), true],
            ["axis", s.rightAxis ? "Passar para o eixo da esquerda" : "Passar para o eixo da direita", s.rightAxis ? '<path d="M4 4v16h16M20 11H9M13 7l-4 4 4 4"/>' : '<path d="M20 4v16H4M4 11h11M11 7l4 4-4 4"/>', () => restyle(id, { axis: s.rightAxis ? "left" : "right" })],
            ["hide", s.visible ? "Ocultar" : "Mostrar", `<path d="M2.500 12c2.700-4.400 5.900-6.600 9.500-6.600s6.800 2.200 9.500 6.600c-2.700 4.400-5.900 6.600-9.500 6.600S5.200 16.400 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>${s.visible ? '<path d="M4 20L20 4"/>' : ""}`, () => toggleHidden(s)],
            state.styles.has(id) && ["reset", "Voltar à aparência padrão", '<path d="M4 12a8 8 0 1 0 2.340-5.660L4 8.500M4 3.500v5h5"/>', () => restyle(id, null)],
            ["delete", state.fftMode ? "Voltar às curvas no tempo" : "Apagar a curva (Delete)", TRASH, () => removeSeries(id)]
          ].filter(Boolean);
        };
        return main();
      });
    }

    const MENU_ICONS = {
      expr: '<path d="M4 18c3 0 3.500-4 5-8s2.500-6 5-6M6 10h8M15 13l5 7M20 13l-5 7"/>',
      fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path d="M7.500 14.500c2-5 3.500-5 4.500-2.500s2.500 2.500 4.500-2.500"/>',
      cursors: '<path d="M8 3v18M16 3v18" stroke-dasharray="3 2.500"/><circle cx="8" cy="14" r="2" fill="currentColor"/><circle cx="16" cy="9" r="2" fill="currentColor"/>',
      fft: '<path d="M3 20h18M6 20V6M10 20v-9M14 20v-5M18 20v-2.500"/>'
    };

    container.querySelector(".spice-wf-wrap").addEventListener("contextmenu", (e) => {
      if (e.target.closest("input, select") || !root.SpiceRadial) return;
      e.preventDefault();
      const chip = e.target.closest(".spice-wf-chip"), box = cOv.getBoundingClientRect();
      const curve = chip ? state.series[chip.dataset.idx] : stage.contains(e.target) ? seriesAt(e.clientX - box.left, e.clientY - box.top) : null;
      if (curve) return curveMenu(curve.id, e.clientX, e.clientY);
      const ready = !!state.plot && state.series.length > 0, canFFT = state.fftMode || (ready && !state.logX);
      const nothing = () => { if (typeof showToast === "function") showToast(state.plot?.xData?.length ? "Ponha uma curva no gráfico primeiro." : "Execute uma simulação primeiro.", "info"); };
      root.SpiceRadial.open("spice-wf-radial", e.clientX, e.clientY, [
        ["expr", "Adicionar traço ou expressão", MENU_ICONS.expr, () => (state.plot ? openExpression(e.clientX, e.clientY) : nothing())],
        ["fit", "Auto-fit: enquadrar as curvas", MENU_ICONS.fit, () => (ready ? autoFit() : nothing())],
        ["cursors", state.showCursors ? "Tirar os cursores A e B" : "Cursores A e B", MENU_ICONS.cursors, () => {
          if (!ready) return nothing();
          state.showCursors = !state.showCursors;
          drawOverlay();
        }, false, state.showCursors],
        ["fft", state.fftMode ? "Voltar às curvas no tempo" : canFFT || !ready ? "Espectro (FFT e THD)" : "FFT: só para curvas no tempo", MENU_ICONS.fft, () => (ready ? toggleFFT() : nothing()), false, state.fftMode]
      ]);
    });

    // Janelinha da expressão: Enter põe a curva no gráfico, Esc ou um clique fora fecha
    function openExpression(clientX, clientY) {
      document.querySelector(".spice-expr-pop")?.remove();
      const pop = document.createElement("form");
      pop.className = "spice-expr-pop";
      pop.innerHTML = `
        <b>Adicionar traço ou expressão</b>
        <input type="text" autocomplete="off" spellcheck="false" placeholder="V(out)-V(in)" aria-label="Expressão do traço">
        <p role="alert"></p>
        <div>${traceNames().map(n => `<button type="button">${n}</button>`).join("")}</div>
        <small>Enter adiciona · Esc fecha</small>`;
      document.body.appendChild(pop);
      const place = (v, size, max) => `${Math.max(8, Math.min(v, max - size - 8))}px`;
      pop.style.left = place(clientX - pop.offsetWidth / 2, pop.offsetWidth, root.innerWidth);
      pop.style.top = place(clientY - 30, pop.offsetHeight, root.innerHeight);
      const inp = pop.querySelector("input"), error = pop.querySelector("p");
      const close = () => {
        pop.remove();
        document.removeEventListener("pointerdown", outside, true);
      };
      const outside = (e) => { if (!pop.contains(e.target)) close(); };
      document.addEventListener("pointerdown", outside, true);
      pop.addEventListener("keydown", (e) => {
        e.stopPropagation(); // as teclas não chegam ao esquemático
        if (e.key === "Escape") close();
      });
      pop.addEventListener("submit", (e) => {
        e.preventDefault();
        const why = addExpression(inp.value);
        if (!why) return close();
        error.textContent = why;
        inp.focus();
      });
      inp.addEventListener("input", () => { error.textContent = ""; });
      // Os nomes entram onde o cursor está
      pop.querySelectorAll("div button").forEach((b) => b.addEventListener("click", () => {
        inp.setRangeText(b.textContent, inp.selectionStart, inp.selectionEnd, "end");
        error.textContent = "";
        inp.focus();
      }));
      inp.focus();
    }

    function traceNames() {
      const names = opts.names?.() || [];
      if (names.length) return names;
      return [...new Set(Object.values(state.plot.traces).map(t => t.displayName || t.name))].filter(n => !n.includes("@"));
    }
    el('[data-act="csv"]').onclick = exportCSV;
    el('[data-act="png"]').onclick = exportPNG;

    cOv.addEventListener("dblclick", autoFit);
    cOv.addEventListener("wheel", (e) => {
      if (!state.series.length) return;
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.18 : 1 / 1.18;
      if (state.live?.running) { // com o gráfico andando, a roda muda quanto tempo aparece
        state.live.zoom = Math.min(1.5, Math.max(1e-4, state.live.zoom * factor));
        return;
      }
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
      if (!state.series.length || e.button !== 0) return;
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

    cOv.addEventListener("pointerleave", () => {
      state.hover = null;
      drawOverlay();
    });

    cOv.addEventListener("pointerup", () => {
      if (state.draggingCursor) { state.draggingCursor = null; return; }
      if (state.dragBox) {
        const b = state.dragBox;
        state.dragBox = null;
        if (Math.hypot(b.x1 - b.x0, b.y1 - b.y0) < 4) selectSeries(seriesAt(b.x0, b.y0)?.id);
        if (!state.live?.running && Math.abs(b.x1 - b.x0) > 10 && Math.abs(b.y1 - b.y0) > 10) {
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

    // Outro tema: fundo, grade e as cores com nome mudam de tom
    const themeWatch = new MutationObserver(() => {
      if (!container.isConnected) return themeWatch.disconnect();
      renderLegend();
      selectSeries(state.selected);
      drawBg();
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    resize();

    return {
      setResult, setLive, toggleProbe, hasProbe, probeColor, clearProbes, probesNeeds, resize, autoFit, exportCSV, exportPNG, getPngDataUrl, getActiveMetrics, getSnapshot,
      // O gráfico é refeito a cada abertura do módulo: as curvas escolhidas passam para o próximo
      keep: () => ({ probes: state.probes, pulled: state.pulled, hidden: state.hidden, removed: state.removed, styles: state.styles }),
      destroy: () => { ro.disconnect(); themeWatch.disconnect(); }
    };
  }

  root.SpiceWaveforms = { mount };
})(window);
