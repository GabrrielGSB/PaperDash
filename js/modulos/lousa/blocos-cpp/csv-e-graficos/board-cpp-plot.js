/* O bloco de gráfico: o desenho em SVG, os títulos dos eixos e o tipo. */
Object.assign(BoardEditor, {
  setCppPlotType(nodeId, plotType) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    if (!["line", "bar", "scatter"].includes(plotType)) return;
    if (node.cppPlotType === plotType) return;
    this.pushHistory();
    node.cppPlotType = plotType;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  latexToUnicode(tex) {
    const map = {
      "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ", "\\epsilon": "ε", "\\varepsilon": "ε",
      "\\zeta": "ζ", "\\eta": "η", "\\theta": "θ", "\\vartheta": "θ", "\\iota": "ι", "\\kappa": "κ",
      "\\lambda": "λ", "\\mu": "μ", "\\nu": "ν", "\\xi": "ξ", "\\pi": "π", "\\rho": "ρ",
      "\\sigma": "σ", "\\tau": "τ", "\\upsilon": "υ", "\\phi": "φ", "\\varphi": "φ", "\\chi": "χ",
      "\\psi": "ψ", "\\omega": "ω",
      "\\Gamma": "Γ", "\\Delta": "Δ", "\\Theta": "Θ", "\\Lambda": "Λ", "\\Xi": "Ξ", "\\Pi": "Π",
      "\\Sigma": "Σ", "\\Phi": "Φ", "\\Psi": "Ψ", "\\Omega": "Ω",
      "\\infty": "∞", "\\pm": "±", "\\mp": "∓", "\\times": "×", "\\cdot": "·", "\\div": "÷",
      "\\leq": "≤", "\\le": "≤", "\\geq": "≥", "\\ge": "≥", "\\neq": "≠", "\\ne": "≠",
      "\\approx": "≈", "\\equiv": "≡", "\\degree": "°", "\\circ": "°", "\\sum": "∑", "\\prod": "∏",
      "\\int": "∫", "\\partial": "∂", "\\nabla": "∇", "\\rightarrow": "→", "\\to": "→", "\\leftarrow": "←"
    };
    const sup = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", "n": "ⁿ", "i": "ⁱ" };
    const sub = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎", "a": "ₐ", "e": "ₑ", "o": "ₒ", "x": "ₓ", "i": "ᵢ", "j": "ⱼ", "k": "ₖ", "n": "ₙ", "m": "ₘ", "r": "ᵣ", "s": "ₛ", "t": "ₜ" };
    let s = String(tex || "");
    s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2");
    s = s.replace(/\\sqrt\{([^{}]+)\}/g, "√($1)");
    s = s.replace(/\\[a-zA-Z]+/g, m => map[m] ?? m.slice(1));
    s = s.replace(/\^\{([^{}]+)\}/g, (_, g) => [...g].map(c => sup[c] || c).join(""));
    s = s.replace(/\^([A-Za-z0-9+\-])/g, (_, c) => sup[c] || ("^" + c));
    s = s.replace(/_\{([^{}]+)\}/g, (_, g) => [...g].map(c => sub[c] || c).join(""));
    s = s.replace(/_([A-Za-z0-9+\-])/g, (_, c) => sub[c] || ("_" + c));
    return s.replace(/[{}]/g, "");
  },


  formatCppPlotLabelPlain(label) {
    return String(label || "").replace(/\$\$([\s\S]*?)\$\$/g, (_, m) => this.latexToUnicode(m));
  },


  renderCppPlotAxisTitleSVG(label, axis, x, y, fontSize, spanPx) {
    if (!label) return "";
    const hasLatex = /\$\$[\s\S]*?\$\$/.test(label);
    const plain = this.formatCppPlotLabelPlain(label);
    if (!hasLatex || typeof window.katex?.renderToString !== "function") {
      if (axis === "y") {
        return `<text transform="translate(${x}, ${y.toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="${fontSize}" font-weight="600" fill="#cbd5e1">${escapeHtml(plain)}</text>`;
      }
      return `<text x="${x.toFixed(1)}" y="${y}" text-anchor="middle" font-size="${fontSize}" font-weight="600" fill="#cbd5e1">${escapeHtml(plain)}</text>`;
    }
    const htmlParts = String(label).split(/(\$\$[\s\S]*?\$\$)/g).map(part => {
      if (part.startsWith("$$") && part.endsWith("$$") && part.length >= 4) {
        const expr = part.slice(2, -2);
        try {
          return window.katex.renderToString(expr, { throwOnError: false, displayMode: false });
        } catch (_) {
          return escapeHtml(this.latexToUnicode(expr));
        }
      }
      return escapeHtml(part);
    }).join("");
    const foW = Math.max(80, Math.round(spanPx));
    const foH = Math.max(18, Math.round(fontSize * 2));
    if (axis === "y") {
      return `
        <g transform="translate(${x}, ${y.toFixed(1)}) rotate(-90)">
          <foreignObject data-plot-latex-fo="1" data-axis="y" data-x="0" data-y="0" data-fs="${fontSize}" data-fallback="${escapeHtml(plain)}"
            x="${(-foW / 2).toFixed(1)}" y="${(-foH / 2).toFixed(1)}" width="${foW}" height="${foH}">
            <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:${fontSize}px; font-weight:600; color:#cbd5e1; white-space:pre; overflow:visible;">${htmlParts}</div>
          </foreignObject>
        </g>
      `;
    }
    return `
      <foreignObject data-plot-latex-fo="1" data-axis="x" data-x="${x.toFixed(1)}" data-y="${y}" data-fs="${fontSize}" data-fallback="${escapeHtml(plain)}"
        x="${(x - foW / 2).toFixed(1)}" y="${(y - foH * 0.78).toFixed(1)}" width="${foW}" height="${foH}">
        <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:${fontSize}px; font-weight:600; color:#cbd5e1; white-space:pre; overflow:visible;">${htmlParts}</div>
      </foreignObject>
    `;
  },


  buildCppPlotSVGHTML(node, evalRes, opts = null) {
    if (evalRes?.executed && !evalRes.ok) {
      return `<div class="m-auto text-[10px] font-mono text-rose-500 dark:text-rose-300 text-center px-2 break-words">${escapeHtml((evalRes.stderr || "Erro na execução").trim())}</div>`;
    }
    const itemVal = evalRes?.items?.[0]?.value;
    const rawVal = (itemVal && itemVal !== "..." && itemVal !== "?") ? itemVal : (evalRes?.stdout || "");
    const parsed = this.parseCppPlotData(rawVal);
    if (!parsed.series.length) {
      if (evalRes?.streaming) {
        return `<span class="m-auto text-emerald-500 italic text-[11px] text-center animate-pulse">Executando...</span>`;
      }
      return `<span class="m-auto text-slate-400 italic text-[11px] text-center px-2">Conecte vector&lt;double&gt; ou matriz 2D</span>`;
    }

    const { plotType, showArea, lineWidth, pointSize, useCustomX, xTicks, yTicks, xLabel, yLabel } = this.getCppPlotConfig(node);
    const xRaw = useCustomX ? (evalRes?.xVal?.value ?? evalRes?.items?.[1]?.value ?? "") : "";
    const xParsed = useCustomX && xRaw ? this.parseCppPlotData(xRaw) : { series: [] };
    const xVals = xParsed.series[0] || [];
    const palette = ["#0284c7", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#ef4444"];
    const W = opts?.W || 300;
    const H = opts?.H || 172;
    const padL = (opts?.padL ?? 34) + (yLabel ? 12 : 0);
    const padR = opts?.padR ?? 10;
    const padT = opts?.padT ?? 12;
    const padB = (opts?.padB ?? 20) + (xLabel ? 12 : 0);
    const fontSize = opts?.fontSize ?? 8.2;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const clipId = opts?.clipId || `pd_plot_clip_${String(node?.id || "0").replace(/[^A-Za-z0-9_]/g, "")}`;
    const fmtTick = (v) => {
      if (!Number.isFinite(v)) return "";
      const av = Math.abs(v);
      if (av === 0) return "0";
      if (av >= 1000 || av < 0.01) return v.toExponential(1);
      return Number(v.toFixed(2)).toString();
    };
    const buildGridAndLabels = (minX, maxX, minY, maxY, yAxisLineY) => {
      const yList = Array.from({ length: yTicks }, (_, k) => {
        const f = yTicks === 1 ? 0 : k / (yTicks - 1);
        const val = minY + f * (maxY - minY);
        const gy = padT + (1 - f) * plotH;
        const gridLine = `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="2,2" stroke-width="1"/>`;
        const lbl = `<text x="${padL - 5}" y="${(gy + 3.2).toFixed(1)}" text-anchor="end" font-size="${fontSize}" fill="#94a3b8">${escapeHtml(fmtTick(val))}</text>`;
        return gridLine + lbl;
      }).join("");
      const xTickY = H - (xLabel ? 16 : 6);
      const xList = Array.from({ length: xTicks }, (_, k) => {
        const f = xTicks === 1 ? 0 : k / (xTicks - 1);
        const val = minX + f * (maxX - minX);
        const gx = padL + f * plotW;
        const anchor = k === 0 ? "start" : (k === xTicks - 1 ? "end" : "middle");
        const vGrid = (k > 0 && k < xTicks - 1)
          ? `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${H - padB}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="2,2" stroke-width="1"/>`
          : "";
        const tickMark = `<line x1="${gx.toFixed(1)}" y1="${H - padB}" x2="${gx.toFixed(1)}" y2="${H - padB + 3}" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>`;
        const lbl = `<text x="${gx.toFixed(1)}" y="${xTickY}" text-anchor="${anchor}" font-size="${fontSize}" fill="#94a3b8">${escapeHtml(fmtTick(val))}</text>`;
        return vGrid + tickMark + lbl;
      }).join("");
      const axisTitleSize = Math.max(8.5, fontSize + 0.8);
      const xAxisTitle = this.renderCppPlotAxisTitleSVG(xLabel, "x", padL + plotW / 2, H - 3, axisTitleSize, plotW);
      const yAxisTitle = this.renderCppPlotAxisTitleSVG(yLabel, "y", 11, padT + plotH / 2, axisTitleSize, plotH);
      const axes = `
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>
        <line x1="${padL}" y1="${yAxisLineY.toFixed(1)}" x2="${W - padR}" y2="${yAxisLineY.toFixed(1)}" stroke="rgba(148,163,184,0.5)" stroke-width="1"/>
      `;
      return yList + xList + xAxisTitle + yAxisTitle + axes;
    };

    const zr = opts?.zoomRange;
    const applyZoomBounds = (dMinX, dMaxX, dMinY, dMaxY) => {
      const hasZr = zr && Number.isFinite(zr.minX) && Number.isFinite(zr.maxX) && Number.isFinite(zr.minY) && Number.isFinite(zr.maxY) && zr.maxX > zr.minX && zr.maxY > zr.minY;
      return {
        minX: hasZr ? zr.minX : dMinX,
        maxX: hasZr ? zr.maxX : dMaxX,
        minY: hasZr ? zr.minY : dMinY,
        maxY: hasZr ? zr.maxY : dMaxY,
        dataMinX: dMinX,
        dataMaxX: dMaxX,
        dataMinY: dMinY,
        dataMaxY: dMaxY
      };
    };

    if (plotType === "scatter") {
      let scatterSeries = [];
      if (useCustomX && xVals.length) {
        scatterSeries = parsed.series.map(s => {
          const nPts = Math.min(s.length, xVals.length);
          return Array.from({ length: nPts }, (_, i) => ({ x: xVals[i], y: s[i] }));
        });
      } else if (parsed.kind === "2d") {
        const rows = parsed.series;
        if (rows.every(r => r.length === 2)) {
          scatterSeries = [rows.map(r => ({ x: r[0], y: r[1] }))];
        } else if (rows.length === 2 && rows[0].length === rows[1].length && rows[0].length > 2) {
          scatterSeries = [rows[0].map((xv, i) => ({ x: xv, y: rows[1][i] }))];
        } else {
          scatterSeries = rows.map(r => r.map((yv, idx) => ({ x: idx, y: yv })));
        }
      } else {
        scatterSeries = [parsed.series[0].map((yv, idx) => ({ x: idx, y: yv }))];
      }
      const allPts = scatterSeries.flat();
      let dMinX = Math.min(...allPts.map(p => p.x));
      let dMaxX = Math.max(...allPts.map(p => p.x));
      let dMinY = Math.min(...allPts.map(p => p.y));
      let dMaxY = Math.max(...allPts.map(p => p.y));
      if (dMinX === dMaxX) { dMinX -= 1; dMaxX += 1; }
      if (dMinY === dMaxY) { dMinY -= 1; dMaxY += 1; }
      const b = applyZoomBounds(dMinX, dMaxX, dMinY, dMaxY);
      if (typeof opts?.onMeta === "function") opts.onMeta({ ...b, W, H, padL, padR, padT, padB, plotW, plotH });

      const toX = (x) => padL + ((x - b.minX) / (b.maxX - b.minX)) * plotW;
      const toY = (y) => padT + plotH - ((y - b.minY) / (b.maxY - b.minY)) * plotH;

      const rScatter = pointSize !== null ? pointSize : 3.2;
      const dots = rScatter > 0 ? scatterSeries.map((pts, sIdx) => {
        const col = palette[sIdx % palette.length];
        return pts.map(p => `<circle cx="${toX(p.x).toFixed(1)}" cy="${toY(p.y).toFixed(1)}" r="${rScatter}" fill="${col}" fill-opacity="0.88" stroke="#ffffff" stroke-width="0.7"><title>(${fmtTick(p.x)}, ${fmtTick(p.y)})</title></circle>`).join("");
      }).join("") : "";
      return `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" style="display:block;">
          <defs><clipPath id="${clipId}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath></defs>
          ${buildGridAndLabels(b.minX, b.maxX, b.minY, b.maxY, H - padB)}
          <g clip-path="url(#${clipId})">${dots}</g>
        </svg>
      `;
    }

    const seriesList = parsed.series;
    const allVals = seriesList.flat();
    let dMinY = Math.min(...allVals);
    let dMaxY = Math.max(...allVals);
    if (plotType === "bar") {
      dMinY = Math.min(0, dMinY);
      dMaxY = Math.max(0, dMaxY);
    }
    if (dMinY === dMaxY) { dMinY -= 1; dMaxY += 1; }
    const hasXLine = plotType === "line" && useCustomX && xVals.length > 0;
    const maxLen = Math.max(...seriesList.map(s => hasXLine ? Math.min(s.length, xVals.length) : s.length));
    let dMinX = 0;
    let dMaxX = maxLen > 1 ? maxLen - 1 : 1;
    if (hasXLine) {
      const usedX = xVals.slice(0, maxLen);
      dMinX = Math.min(...usedX);
      dMaxX = Math.max(...usedX);
      if (dMinX === dMaxX) { dMinX -= 1; dMaxX += 1; }
    }
    const b = applyZoomBounds(dMinX, dMaxX, dMinY, dMaxY);
    if (typeof opts?.onMeta === "function") opts.onMeta({ ...b, W, H, padL, padR, padT, padB, plotW, plotH });

    const toX = (xv) => padL + ((xv - b.minX) / (b.maxX - b.minX)) * plotW;
    const toY = (y) => padT + plotH - ((y - b.minY) / (b.maxY - b.minY)) * plotH;
    const yZeroClamped = toY(Math.max(b.minY, Math.min(b.maxY, 0)));

    let bodySvg = "";
    if (plotType === "bar") {
      const sCount = seriesList.length;
      const spanX = Math.max(1e-6, b.maxX - b.minX);
      const slotW = (plotW / spanX) * 0.85;
      const groupW = Math.max(3, slotW * 0.78);
      const barW = Math.max(2, groupW / Math.max(1, sCount));
      bodySvg = seriesList.map((s, sIdx) => {
        const col = palette[sIdx % palette.length];
        return s.map((v, i) => {
          const cx = maxLen === 1 ? padL + plotW / 2 : toX(i);
          const x = cx - groupW / 2 + sIdx * barW;
          const yVal = toY(v);
          const rectY = Math.min(yVal, yZeroClamped);
          const rectH = Math.max(1.5, Math.abs(yZeroClamped - yVal));
          return `<rect x="${x.toFixed(1)}" y="${rectY.toFixed(1)}" width="${Math.max(1.5, barW - 1).toFixed(1)}" height="${rectH.toFixed(1)}" rx="1.5" fill="${col}" fill-opacity="0.86"><title>${escapeHtml(fmtTick(v))}</title></rect>`;
        }).join("");
      }).join("");
    } else {
      const rLine = pointSize !== null ? pointSize : 2.4;
      bodySvg = seriesList.map((s, sIdx) => {
        const col = palette[sIdx % palette.length];
        const len = hasXLine ? Math.min(s.length, xVals.length) : s.length;
        const pts = Array.from({ length: len }, (_, i) => {
          const v = s[i];
          const xv = hasXLine ? xVals[i] : i;
          const x = (!hasXLine && len === 1) ? padL + plotW / 2 : toX(xv);
          const y = toY(v);
          return { x, y, v, xv };
        });
        const ptStr = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
        const area = (showArea && seriesList.length === 1 && pts.length > 1)
          ? `<polygon points="${pts[0].x.toFixed(1)},${yZeroClamped.toFixed(1)} ${ptStr} ${pts[pts.length - 1].x.toFixed(1)},${yZeroClamped.toFixed(1)}" fill="${col}" fill-opacity="0.12"/>`
          : "";
        const showDots = rLine > 0 && (pts.length <= 45 || pointSize !== null);
        const dots = showDots
          ? pts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rLine}" fill="${col}" stroke="#ffffff" stroke-width="0.7"><title>(${escapeHtml(fmtTick(p.xv))}, ${escapeHtml(fmtTick(p.v))})</title></circle>`).join("")
          : "";
        return `${area}<polyline fill="none" stroke="${col}" stroke-width="${lineWidth}" stroke-linecap="round" stroke-linejoin="round" points="${ptStr}"/>${dots}`;
      }).join("");
    }

    return `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" style="display:block;">
        <defs><clipPath id="${clipId}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath></defs>
        ${buildGridAndLabels(b.minX, b.maxX, b.minY, b.maxY, yZeroClamped)}
        <g clip-path="url(#${clipId})">${bodySvg}</g>
      </svg>
    `;
  },


  renderCppPlotNodeHTML(n, isSel, handles, showHandles) {
    const evalRes = this.evaluateCppPlotNode(n.id);
    const cfg = this.getCppPlotConfig(n);
    const { plotType } = cfg;
    const portsHtml = this.getCppPlotAnchors(n).map(a => `
      <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
        onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
        style="top:${(a.ry * 100).toFixed(2)}%;"
        class="cpp-port-pin cpp-port-pin-in">
        <span class="cpp-port-dot"></span>
        <span class="cpp-port-label">${escapeHtml(cfg.useCustomX ? a.label : "in")}</span>
      </div>
    `).join("");
    const modes = [
      { id: "line", label: "Linha" },
      { id: "bar", label: "Barra" },
      { id: "scatter", label: "Disp." }
    ];
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-sky-50/90 dark:bg-sky-950/60 border-b border-sky-200/80 dark:border-sky-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-sky-100 dark:bg-sky-900/80 text-sky-800 dark:text-sky-200 shrink-0">Gráfico</span>
            <div class="inline-flex items-center rounded-md bg-slate-200/80 dark:bg-slate-800 p-0.5 gap-0.5 shrink-0">
              ${modes.map(m => {
      const active = plotType === m.id;
      return `<button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.setCppPlotType('${n.id}', '${m.id}')"
                  style="${active ? "background:#0284c7; color:#ffffff;" : ""}"
                  class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold transition ${active ? "" : "text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-700/70"}">${m.label}</button>`;
    }).join("")}
            </div>
          </div>
          <div data-cpp-plot-body="${n.id}" class="flex-1 min-h-0 p-2 flex flex-col overflow-hidden bg-slate-50/60 dark:bg-slate-950/40">
            ${this.buildCppPlotSVGHTML(n, evalRes)}
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },


  setCppPlotType(nodeId, plotType) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    if (!["line", "bar", "scatter"].includes(plotType)) return;
    if (node.cppPlotType === plotType) return;
    this.pushHistory();
    node.cppPlotType = plotType;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  latexToUnicode(tex) {
    const map = {
      "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ", "\\epsilon": "ε", "\\varepsilon": "ε",
      "\\zeta": "ζ", "\\eta": "η", "\\theta": "θ", "\\vartheta": "θ", "\\iota": "ι", "\\kappa": "κ",
      "\\lambda": "λ", "\\mu": "μ", "\\nu": "ν", "\\xi": "ξ", "\\pi": "π", "\\rho": "ρ",
      "\\sigma": "σ", "\\tau": "τ", "\\upsilon": "υ", "\\phi": "φ", "\\varphi": "φ", "\\chi": "χ",
      "\\psi": "ψ", "\\omega": "ω",
      "\\Gamma": "Γ", "\\Delta": "Δ", "\\Theta": "Θ", "\\Lambda": "Λ", "\\Xi": "Ξ", "\\Pi": "Π",
      "\\Sigma": "Σ", "\\Phi": "Φ", "\\Psi": "Ψ", "\\Omega": "Ω",
      "\\infty": "∞", "\\pm": "±", "\\mp": "∓", "\\times": "×", "\\cdot": "·", "\\div": "÷",
      "\\leq": "≤", "\\le": "≤", "\\geq": "≥", "\\ge": "≥", "\\neq": "≠", "\\ne": "≠",
      "\\approx": "≈", "\\equiv": "≡", "\\degree": "°", "\\circ": "°", "\\sum": "∑", "\\prod": "∏",
      "\\int": "∫", "\\partial": "∂", "\\nabla": "∇", "\\rightarrow": "→", "\\to": "→", "\\leftarrow": "←"
    };
    const sup = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", "n": "ⁿ", "i": "ⁱ" };
    const sub = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎", "a": "ₐ", "e": "ₑ", "o": "ₒ", "x": "ₓ", "i": "ᵢ", "j": "ⱼ", "k": "ₖ", "n": "ₙ", "m": "ₘ", "r": "ᵣ", "s": "ₛ", "t": "ₜ" };
    let s = String(tex || "");
    s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2");
    s = s.replace(/\\sqrt\{([^{}]+)\}/g, "√($1)");
    s = s.replace(/\\[a-zA-Z]+/g, m => map[m] ?? m.slice(1));
    s = s.replace(/\^\{([^{}]+)\}/g, (_, g) => [...g].map(c => sup[c] || c).join(""));
    s = s.replace(/\^([A-Za-z0-9+\-])/g, (_, c) => sup[c] || ("^" + c));
    s = s.replace(/_\{([^{}]+)\}/g, (_, g) => [...g].map(c => sub[c] || c).join(""));
    s = s.replace(/_([A-Za-z0-9+\-])/g, (_, c) => sub[c] || ("_" + c));
    return s.replace(/[{}]/g, "");
  },


  formatCppPlotLabelPlain(label) {
    return String(label || "").replace(/\$\$([\s\S]*?)\$\$/g, (_, m) => this.latexToUnicode(m));
  },


  renderCppPlotAxisTitleSVG(label, axis, x, y, fontSize, spanPx) {
    if (!label) return "";
    const hasLatex = /\$\$[\s\S]*?\$\$/.test(label);
    const plain = this.formatCppPlotLabelPlain(label);
    if (!hasLatex || typeof window.katex?.renderToString !== "function") {
      if (axis === "y") {
        return `<text transform="translate(${x}, ${y.toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="${fontSize}" font-weight="600" fill="#cbd5e1">${escapeHtml(plain)}</text>`;
      }
      return `<text x="${x.toFixed(1)}" y="${y}" text-anchor="middle" font-size="${fontSize}" font-weight="600" fill="#cbd5e1">${escapeHtml(plain)}</text>`;
    }
    const htmlParts = String(label).split(/(\$\$[\s\S]*?\$\$)/g).map(part => {
      if (part.startsWith("$$") && part.endsWith("$$") && part.length >= 4) {
        const expr = part.slice(2, -2);
        try {
          return window.katex.renderToString(expr, { throwOnError: false, displayMode: false });
        } catch (_) {
          return escapeHtml(this.latexToUnicode(expr));
        }
      }
      return escapeHtml(part);
    }).join("");
    const foW = Math.max(80, Math.round(spanPx));
    const foH = Math.max(18, Math.round(fontSize * 2));
    if (axis === "y") {
      return `
        <g transform="translate(${x}, ${y.toFixed(1)}) rotate(-90)">
          <foreignObject data-plot-latex-fo="1" data-axis="y" data-x="0" data-y="0" data-fs="${fontSize}" data-fallback="${escapeHtml(plain)}"
            x="${(-foW / 2).toFixed(1)}" y="${(-foH / 2).toFixed(1)}" width="${foW}" height="${foH}">
            <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:${fontSize}px; font-weight:600; color:#cbd5e1; white-space:pre; overflow:visible;">${htmlParts}</div>
          </foreignObject>
        </g>
      `;
    }
    return `
      <foreignObject data-plot-latex-fo="1" data-axis="x" data-x="${x.toFixed(1)}" data-y="${y}" data-fs="${fontSize}" data-fallback="${escapeHtml(plain)}"
        x="${(x - foW / 2).toFixed(1)}" y="${(y - foH * 0.78).toFixed(1)}" width="${foW}" height="${foH}">
        <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:${fontSize}px; font-weight:600; color:#cbd5e1; white-space:pre; overflow:visible;">${htmlParts}</div>
      </foreignObject>
    `;
  },


  buildCppPlotSVGHTML(node, evalRes, opts = null) {
    if (evalRes?.executed && !evalRes.ok) {
      return `<div class="m-auto text-[10px] font-mono text-rose-500 dark:text-rose-300 text-center px-2 break-words">${escapeHtml((evalRes.stderr || "Erro na execução").trim())}</div>`;
    }
    const itemVal = evalRes?.items?.[0]?.value;
    const rawVal = (itemVal && itemVal !== "..." && itemVal !== "?") ? itemVal : (evalRes?.stdout || "");
    const parsed = this.parseCppPlotData(rawVal);
    if (!parsed.series.length) {
      if (evalRes?.streaming) {
        return `<span class="m-auto text-emerald-500 italic text-[11px] text-center animate-pulse">Executando...</span>`;
      }
      return `<span class="m-auto text-slate-400 italic text-[11px] text-center px-2">Conecte vector&lt;double&gt; ou matriz 2D</span>`;
    }

    const { plotType, showArea, lineWidth, pointSize, useCustomX, xTicks, yTicks, xLabel, yLabel } = this.getCppPlotConfig(node);
    const xRaw = useCustomX ? (evalRes?.xVal?.value ?? evalRes?.items?.[1]?.value ?? "") : "";
    const xParsed = useCustomX && xRaw ? this.parseCppPlotData(xRaw) : { series: [] };
    const xVals = xParsed.series[0] || [];
    const palette = ["#0284c7", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#ef4444"];
    const W = opts?.W || 300;
    const H = opts?.H || 172;
    const padL = (opts?.padL ?? 34) + (yLabel ? 12 : 0);
    const padR = opts?.padR ?? 10;
    const padT = opts?.padT ?? 12;
    const padB = (opts?.padB ?? 20) + (xLabel ? 12 : 0);
    const fontSize = opts?.fontSize ?? 8.2;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const clipId = opts?.clipId || `pd_plot_clip_${String(node?.id || "0").replace(/[^A-Za-z0-9_]/g, "")}`;
    const fmtTick = (v) => {
      if (!Number.isFinite(v)) return "";
      const av = Math.abs(v);
      if (av === 0) return "0";
      if (av >= 1000 || av < 0.01) return v.toExponential(1);
      return Number(v.toFixed(2)).toString();
    };
    const buildGridAndLabels = (minX, maxX, minY, maxY, yAxisLineY) => {
      const yList = Array.from({ length: yTicks }, (_, k) => {
        const f = yTicks === 1 ? 0 : k / (yTicks - 1);
        const val = minY + f * (maxY - minY);
        const gy = padT + (1 - f) * plotH;
        const gridLine = `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="2,2" stroke-width="1"/>`;
        const lbl = `<text x="${padL - 5}" y="${(gy + 3.2).toFixed(1)}" text-anchor="end" font-size="${fontSize}" fill="#94a3b8">${escapeHtml(fmtTick(val))}</text>`;
        return gridLine + lbl;
      }).join("");
      const xTickY = H - (xLabel ? 16 : 6);
      const xList = Array.from({ length: xTicks }, (_, k) => {
        const f = xTicks === 1 ? 0 : k / (xTicks - 1);
        const val = minX + f * (maxX - minX);
        const gx = padL + f * plotW;
        const anchor = k === 0 ? "start" : (k === xTicks - 1 ? "end" : "middle");
        const vGrid = (k > 0 && k < xTicks - 1)
          ? `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${H - padB}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="2,2" stroke-width="1"/>`
          : "";
        const tickMark = `<line x1="${gx.toFixed(1)}" y1="${H - padB}" x2="${gx.toFixed(1)}" y2="${H - padB + 3}" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>`;
        const lbl = `<text x="${gx.toFixed(1)}" y="${xTickY}" text-anchor="${anchor}" font-size="${fontSize}" fill="#94a3b8">${escapeHtml(fmtTick(val))}</text>`;
        return vGrid + tickMark + lbl;
      }).join("");
      const axisTitleSize = Math.max(8.5, fontSize + 0.8);
      const xAxisTitle = this.renderCppPlotAxisTitleSVG(xLabel, "x", padL + plotW / 2, H - 3, axisTitleSize, plotW);
      const yAxisTitle = this.renderCppPlotAxisTitleSVG(yLabel, "y", 11, padT + plotH / 2, axisTitleSize, plotH);
      const axes = `
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>
        <line x1="${padL}" y1="${yAxisLineY.toFixed(1)}" x2="${W - padR}" y2="${yAxisLineY.toFixed(1)}" stroke="rgba(148,163,184,0.5)" stroke-width="1"/>
      `;
      return yList + xList + xAxisTitle + yAxisTitle + axes;
    };

    const zr = opts?.zoomRange;
    const applyZoomBounds = (dMinX, dMaxX, dMinY, dMaxY) => {
      const hasZr = zr && Number.isFinite(zr.minX) && Number.isFinite(zr.maxX) && Number.isFinite(zr.minY) && Number.isFinite(zr.maxY) && zr.maxX > zr.minX && zr.maxY > zr.minY;
      return {
        minX: hasZr ? zr.minX : dMinX,
        maxX: hasZr ? zr.maxX : dMaxX,
        minY: hasZr ? zr.minY : dMinY,
        maxY: hasZr ? zr.maxY : dMaxY,
        dataMinX: dMinX,
        dataMaxX: dMaxX,
        dataMinY: dMinY,
        dataMaxY: dMaxY
      };
    };

    if (plotType === "scatter") {
      let scatterSeries = [];
      if (useCustomX && xVals.length) {
        scatterSeries = parsed.series.map(s => {
          const nPts = Math.min(s.length, xVals.length);
          return Array.from({ length: nPts }, (_, i) => ({ x: xVals[i], y: s[i] }));
        });
      } else if (parsed.kind === "2d") {
        const rows = parsed.series;
        if (rows.every(r => r.length === 2)) {
          scatterSeries = [rows.map(r => ({ x: r[0], y: r[1] }))];
        } else if (rows.length === 2 && rows[0].length === rows[1].length && rows[0].length > 2) {
          scatterSeries = [rows[0].map((xv, i) => ({ x: xv, y: rows[1][i] }))];
        } else {
          scatterSeries = rows.map(r => r.map((yv, idx) => ({ x: idx, y: yv })));
        }
      } else {
        scatterSeries = [parsed.series[0].map((yv, idx) => ({ x: idx, y: yv }))];
      }
      const allPts = scatterSeries.flat();
      let dMinX = Math.min(...allPts.map(p => p.x));
      let dMaxX = Math.max(...allPts.map(p => p.x));
      let dMinY = Math.min(...allPts.map(p => p.y));
      let dMaxY = Math.max(...allPts.map(p => p.y));
      if (dMinX === dMaxX) { dMinX -= 1; dMaxX += 1; }
      if (dMinY === dMaxY) { dMinY -= 1; dMaxY += 1; }
      const b = applyZoomBounds(dMinX, dMaxX, dMinY, dMaxY);
      if (typeof opts?.onMeta === "function") opts.onMeta({ ...b, W, H, padL, padR, padT, padB, plotW, plotH });

      const toX = (x) => padL + ((x - b.minX) / (b.maxX - b.minX)) * plotW;
      const toY = (y) => padT + plotH - ((y - b.minY) / (b.maxY - b.minY)) * plotH;

      const rScatter = pointSize !== null ? pointSize : 3.2;
      const dots = rScatter > 0 ? scatterSeries.map((pts, sIdx) => {
        const col = palette[sIdx % palette.length];
        return pts.map(p => `<circle cx="${toX(p.x).toFixed(1)}" cy="${toY(p.y).toFixed(1)}" r="${rScatter}" fill="${col}" fill-opacity="0.88" stroke="#ffffff" stroke-width="0.7"><title>(${fmtTick(p.x)}, ${fmtTick(p.y)})</title></circle>`).join("");
      }).join("") : "";
      return `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" style="display:block;">
          <defs><clipPath id="${clipId}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath></defs>
          ${buildGridAndLabels(b.minX, b.maxX, b.minY, b.maxY, H - padB)}
          <g clip-path="url(#${clipId})">${dots}</g>
        </svg>
      `;
    }

    const seriesList = parsed.series;
    const allVals = seriesList.flat();
    let dMinY = Math.min(...allVals);
    let dMaxY = Math.max(...allVals);
    if (plotType === "bar") {
      dMinY = Math.min(0, dMinY);
      dMaxY = Math.max(0, dMaxY);
    }
    if (dMinY === dMaxY) { dMinY -= 1; dMaxY += 1; }
    const hasXLine = plotType === "line" && useCustomX && xVals.length > 0;
    const maxLen = Math.max(...seriesList.map(s => hasXLine ? Math.min(s.length, xVals.length) : s.length));
    let dMinX = 0;
    let dMaxX = maxLen > 1 ? maxLen - 1 : 1;
    if (hasXLine) {
      const usedX = xVals.slice(0, maxLen);
      dMinX = Math.min(...usedX);
      dMaxX = Math.max(...usedX);
      if (dMinX === dMaxX) { dMinX -= 1; dMaxX += 1; }
    }
    const b = applyZoomBounds(dMinX, dMaxX, dMinY, dMaxY);
    if (typeof opts?.onMeta === "function") opts.onMeta({ ...b, W, H, padL, padR, padT, padB, plotW, plotH });

    const toX = (xv) => padL + ((xv - b.minX) / (b.maxX - b.minX)) * plotW;
    const toY = (y) => padT + plotH - ((y - b.minY) / (b.maxY - b.minY)) * plotH;
    const yZeroClamped = toY(Math.max(b.minY, Math.min(b.maxY, 0)));

    let bodySvg = "";
    if (plotType === "bar") {
      const sCount = seriesList.length;
      const spanX = Math.max(1e-6, b.maxX - b.minX);
      const slotW = (plotW / spanX) * 0.85;
      const groupW = Math.max(3, slotW * 0.78);
      const barW = Math.max(2, groupW / Math.max(1, sCount));
      bodySvg = seriesList.map((s, sIdx) => {
        const col = palette[sIdx % palette.length];
        return s.map((v, i) => {
          const cx = maxLen === 1 ? padL + plotW / 2 : toX(i);
          const x = cx - groupW / 2 + sIdx * barW;
          const yVal = toY(v);
          const rectY = Math.min(yVal, yZeroClamped);
          const rectH = Math.max(1.5, Math.abs(yZeroClamped - yVal));
          return `<rect x="${x.toFixed(1)}" y="${rectY.toFixed(1)}" width="${Math.max(1.5, barW - 1).toFixed(1)}" height="${rectH.toFixed(1)}" rx="1.5" fill="${col}" fill-opacity="0.86"><title>${escapeHtml(fmtTick(v))}</title></rect>`;
        }).join("");
      }).join("");
    } else {
      const rLine = pointSize !== null ? pointSize : 2.4;
      bodySvg = seriesList.map((s, sIdx) => {
        const col = palette[sIdx % palette.length];
        const len = hasXLine ? Math.min(s.length, xVals.length) : s.length;
        const pts = Array.from({ length: len }, (_, i) => {
          const v = s[i];
          const xv = hasXLine ? xVals[i] : i;
          const x = (!hasXLine && len === 1) ? padL + plotW / 2 : toX(xv);
          const y = toY(v);
          return { x, y, v, xv };
        });
        const ptStr = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
        const area = (showArea && seriesList.length === 1 && pts.length > 1)
          ? `<polygon points="${pts[0].x.toFixed(1)},${yZeroClamped.toFixed(1)} ${ptStr} ${pts[pts.length - 1].x.toFixed(1)},${yZeroClamped.toFixed(1)}" fill="${col}" fill-opacity="0.12"/>`
          : "";
        const showDots = rLine > 0 && (pts.length <= 45 || pointSize !== null);
        const dots = showDots
          ? pts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rLine}" fill="${col}" stroke="#ffffff" stroke-width="0.7"><title>(${escapeHtml(fmtTick(p.xv))}, ${escapeHtml(fmtTick(p.v))})</title></circle>`).join("")
          : "";
        return `${area}<polyline fill="none" stroke="${col}" stroke-width="${lineWidth}" stroke-linecap="round" stroke-linejoin="round" points="${ptStr}"/>${dots}`;
      }).join("");
    }

    return `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" style="display:block;">
        <defs><clipPath id="${clipId}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath></defs>
        ${buildGridAndLabels(b.minX, b.maxX, b.minY, b.maxY, yZeroClamped)}
        <g clip-path="url(#${clipId})">${bodySvg}</g>
      </svg>
    `;
  },


  renderCppPlotNodeHTML(n, isSel, handles, showHandles) {
    const evalRes = this.evaluateCppPlotNode(n.id);
    const cfg = this.getCppPlotConfig(n);
    const { plotType } = cfg;
    const portsHtml = this.getCppPlotAnchors(n).map(a => `
      <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
        onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
        style="top:${(a.ry * 100).toFixed(2)}%;"
        class="cpp-port-pin cpp-port-pin-in">
        <span class="cpp-port-dot"></span>
        <span class="cpp-port-label">${escapeHtml(cfg.useCustomX ? a.label : "in")}</span>
      </div>
    `).join("");
    const modes = [
      { id: "line", label: "Linha" },
      { id: "bar", label: "Barra" },
      { id: "scatter", label: "Disp." }
    ];
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-sky-50/90 dark:bg-sky-950/60 border-b border-sky-200/80 dark:border-sky-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-sky-100 dark:bg-sky-900/80 text-sky-800 dark:text-sky-200 shrink-0">Gráfico</span>
            <div class="inline-flex items-center rounded-md bg-slate-200/80 dark:bg-slate-800 p-0.5 gap-0.5 shrink-0">
              ${modes.map(m => {
      const active = plotType === m.id;
      return `<button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.setCppPlotType('${n.id}', '${m.id}')"
                  style="${active ? "background:#0284c7; color:#ffffff;" : ""}"
                  class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold transition ${active ? "" : "text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-700/70"}">${m.label}</button>`;
    }).join("")}
            </div>
          </div>
          <div data-cpp-plot-body="${n.id}" class="flex-1 min-h-0 p-2 flex flex-col overflow-hidden bg-slate-50/60 dark:bg-slate-950/40">
            ${this.buildCppPlotSVGHTML(n, evalRes)}
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  }
});
