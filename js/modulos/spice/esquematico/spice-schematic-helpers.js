/* =========================================================================
   SPICE Studio — spice-schematic-helpers.js
   Funções puras do esquemático: grade, elementos SVG, limites das peças, fios dentro
   de uma caixa, cores, textos da análise e preferências. O estado fica em
   spice-schematic.js. Exposto em window.SpiceSchematicHelpers.
========================================================================= */
(function (root) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const S = () => root.SpiceSymbols;
  const G = () => (S() ? S().GRID : 20);
  const snap = (v) => (S() ? S().snapToGrid(v) : Math.round(v / 20) * 20);
  const ptKey = (x, y) => `${x},${y}`;

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null) el.setAttribute(k, String(v));
    }
    return el;
  }

  function getComponentBounds(c) {
    let minX = c.x, maxX = c.x, minY = c.y, maxY = c.y;
    const pins = S().getPinsWorld(c);
    for (const p of pins) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const own = S().getSymbol(c.kind)?.bounds; // corpo bem maior que os pinos
    if (own) for (const p of [{ x: own.minX, y: own.minY }, { x: own.maxX, y: own.maxY }]) {
      const w = S().pinToWorld(c, p);
      minX = Math.min(minX, w.x); maxX = Math.max(maxX, w.x);
      minY = Math.min(minY, w.y); maxY = Math.max(maxY, w.y);
    }
    const pad = 12;
    return { minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad };
  }

  function wireFullyInsideBox(w, x0, y0, x1, y1) {
    const pts = w.points || [];
    if (!pts.length) return false;
    for (const [px, py] of pts) {
      if (px < x0 || px > x1 || py < y0 || py > y1) return false;
    }
    return true;
  }

  function wireIntersectsBox(w, x0, y0, x1, y1) {
    const pts = w.points || [];
    for (const [px, py] of pts) {
      if (px >= x0 && px <= x1 && py >= y0 && py <= y1) return true;
    }
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const minX = Math.min(ax, bx), maxX = Math.max(ax, bx);
      const minY = Math.min(ay, by), maxY = Math.max(ay, by);
      if (maxX >= x0 && minX <= x1 && maxY >= y0 && minY <= y1) {
        // Segmento é ortogonal (Manhattan) ou intercepta a caixa
        if (ax === bx && ax >= x0 && ax <= x1) return true;
        if (ay === by && ay >= y0 && ay <= y1) return true;
      }
    }
    return false;
  }

  // Cor de quem não tem cor escolhida: os rótulos de nó são laranja, para se destacarem do circuito
  const defaultColor = (item) => (item?.kind === "net_label" ? "amber" : "ink");
  const colorOf = (item) => item.color || defaultColor(item);
  const itemColorHex = (c) => root.SpiceRadial.colorHex(c);

  function labelOffsetKey(kind) {
    return kind === "value" ? "valueOffset" : "labelOffset";
  }

  function applySimControlDirectiveText(c, rawText) {
    const text = String(rawText || "").trim();
    if (!text) return false;
    const toks = text.split(/\s+/);
    const cmd = toks[0].toLowerCase();
    if (cmd === ".tran") {
      c.analysisType = "tran";
      c.tstep = toks[1] || c.tstep || "10u";
      c.tstop = toks[2] || c.tstop || "5m";
      const rest = toks.slice(3);
      const hasUic = rest.some(t => t.toLowerCase() === "uic");
      const nums = rest.filter(t => t.toLowerCase() !== "uic");
      c.tstart = nums[0] || "";
      c.tmax = nums[1] || "";
      c.uic = hasUic;
      return true;
    }
    if (cmd === ".ac") {
      c.analysisType = "ac";
      if (toks[1]) c.acSweep = toks[1].toLowerCase();
      if (toks[2]) c.acPoints = toks[2];
      if (toks[3]) c.fstart = toks[3];
      if (toks[4]) c.fstop = toks[4];
      return true;
    }
    if (cmd === ".dc") {
      c.analysisType = "dc";
      if (toks[1]) c.dcSource = toks[1];
      if (toks[2] !== undefined) c.dcStart = toks[2];
      if (toks[3] !== undefined) c.dcStop = toks[3];
      if (toks[4]) c.dcStep = toks[4];
      return true;
    }
    if (cmd === ".op") {
      c.analysisType = "op";
      return true;
    }
    return false;
  }

  function getSimControlSummary(c) {
    const type = String(c?.analysisType || "tran").toLowerCase();
    if (type === "live") return root.SpiceLive?.speedLabel(Number(c.liveSpeed) || 1) || "Tempo real";
    if (type === "tran") return `.tran ${c.tstep || "10u"} ${c.tstop || "5m"}${c.uic ? " uic" : ""}`;
    if (type === "ac") return `.ac ${c.acSweep || "dec"} ${c.acPoints || "40"} ${c.fstart || "1"} ${c.fstop || "100k"}`;
    if (type === "dc") return `.dc ${c.dcSource || "V1"} ${c.dcStart ?? "0"} ${c.dcStop ?? "5"} ${c.dcStep || "0.1"}`;
    return ".op";
  }

  function readSpicePrefs() {
    try { return JSON.parse(localStorage.getItem("paperdash-spice-prefs")) || {}; } catch (e) { return {}; }
  }
  function writeSpicePrefs(patch) {
    try { localStorage.setItem("paperdash-spice-prefs", JSON.stringify({ ...readSpicePrefs(), ...patch })); } catch (e) { /* sem storage */ }
  }

  root.SpiceSchematicHelpers = {
    S, G, snap, ptKey, clone, svgEl, getComponentBounds, wireFullyInsideBox, wireIntersectsBox, defaultColor, colorOf,
    itemColorHex, labelOffsetKey, applySimControlDirectiveText, getSimControlSummary, readSpicePrefs, writeSpicePrefs
  };
})(window);
