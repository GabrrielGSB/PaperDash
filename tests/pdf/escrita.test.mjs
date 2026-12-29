// A escrita no PDF: o traço ao vivo em um canvas simulado, os traços prontos sem refazer os outros, a gravação que espera e o painel.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const W = 300, H = 240;

// Pinta de verdade, ponto a ponto e sem suavizar: dá para comparar dois desenhos
function paper(width = W, height = H) {
  const canvas = { width, height, style: {}, parentElement: null, isConnected: true, remove() {} }, px = new Set(), saved = [];
  let clip = [0, 0, width, height], next = null, path = [], at = null;
  const stamp = ([x, y], r) => {
    for (let j = Math.max(clip[1], Math.floor(y - r)); j < Math.min(clip[3], y + r + 1); j++) for (let i = Math.max(clip[0], Math.floor(x - r)); i < Math.min(clip[2], x + r + 1); i++) if (Math.hypot(i + 0.5 - x, j + 0.5 - y) <= r) px.add(j * width + i);
  };
  const ctx = {
    lineWidth: 1, strokes: 0,
    save() { saved.push(clip); }, restore() { clip = saved.pop(); },
    beginPath() { path = []; next = null; }, rect(x, y, w, h) { next = [x, y, x + w, y + h]; },
    clip() { clip = [Math.max(clip[0], next[0]), Math.max(clip[1], next[1]), Math.min(clip[2], next[2]), Math.min(clip[3], next[3])]; },
    clearRect(x, y, w, h) { for (const p of px) { const i = p % width, j = Math.floor(p / width); if (i >= Math.max(x, clip[0]) && i < Math.min(x + w, clip[2]) && j >= Math.max(y, clip[1]) && j < Math.min(y + h, clip[3])) px.delete(p); } },
    moveTo(x, y) { at = [x, y]; }, lineTo(x, y) { path.push([at, null, [x, y]]); at = [x, y]; }, quadraticCurveTo(a, b, x, y) { path.push([at, [a, b], [x, y]]); at = [x, y]; },
    stroke() {
      ctx.strokes += path.length;
      for (const [a, c, b] of path) for (let i = 0; i <= 60; i++) { const t = i / 60, u = 1 - t; stamp(c ? [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]] : [u * a[0] + t * b[0], u * a[1] + t * b[1]], ctx.lineWidth / 2); }
    }
  };
  canvas.getContext = () => ctx;
  return { canvas, ctx, px };
}

function open(marks = []) {
  const APP = { currentPdfAnnotations: marks, pdfZoom: 1, pdfMarkMode: true, pdfMarkTool: "draw", pdfDrawStyle: "pen", pdfHighlightColor: "yellow", pdfPenWidth: 3, pdfAnnotsSidebarOpen: false };
  const papers = [], frames = [], timers = [], box = { left: 10, top: 20, width: W, height: H };
  let clock = 1000, made = 0;
  const el = (name) => { const node = { name, attrs: {}, children: [], parent: null, setAttribute(k, v) { this.attrs[k] = v; }, get firstElementChild() { return this.children[0] || null; }, get nextElementSibling() { return this.parent.children[this.parent.children.indexOf(this) + 1] || null; }, remove() { this.parent?.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }, insertBefore(kid, before) { this.moves = (this.moves || 0) + 1; kid.parent?.children.splice(kid.parent.children.indexOf(kid), 1); kid.parent = this; this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, kid); }, closest() { return null; } }; if (name === "path") made++; return node; };
  const vp = { clientWidth: W, clientHeight: H, offsetLeft: 0, offsetTop: 0, getBoundingClientRect: () => box };
  vp.parentElement = { appendChild(canvas) { canvas.parentElement = vp.parentElement; } };
  const ctx = vm.createContext({
    APP, console, performance: { now: () => clock }, setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; }, requestAnimationFrame: (fn) => frames.push(fn), cancelAnimationFrame: (id) => { if (id) frames[id - 1] = null; },
    document: { getElementById: (id) => (id === "pdf-viewport" ? vp : null), querySelector: () => null, querySelectorAll: () => [], createElementNS: (_ns, name) => el(name), createElement: () => { const p = paper(); papers.push(p); return p.canvas; } }, getSelection: () => null, showToast() {}, escapeHtml: (s) => String(s)
  });
  ctx.window = ctx;
  for (const file of ["marcacoes/pdf-drawing", "marcacoes/pdf-ink", "marcacoes/pdf-stroke-selection", "marcacoes/pdf-eraser", "marcacoes/pdf-annotations-sidebar", "pdf-render"]) vm.runInContext(readFileSync(new URL(`../../js/modulos/pdf/${file}.js`, import.meta.url), "utf8"), ctx);
  const v = Object.assign(ctx.PDFViewerParts, { ctx, pdfDoc: {}, numPages: 3, strokeRedoStack: [], getPdfKey: () => "k", clearAreaDraft() {}, renderPageHighlights() {}, getMarks: () => APP.currentPdfAnnotations, persistSoon() { v.soon = (v.soon || 0) + 1; }, persistCurrentPdfAnnotations: async () => {}, colorCfg: () => ({ strokePen: "#000", strokeHi: "rgba(250, 204, 21, 0.42)", swatch: "#fc0" }), getDrawStrokeWidth: () => 3 });
  const page = { left: 10, top: 20, width: W, height: H };
  const wrap = { dataset: { page: "1" }, isConnected: true, getBoundingClientRect: () => ({ left: page.left - 1, top: page.top - 1, width: W + 2, height: H + 2 }) }; // com a borda
  const svg = Object.assign(el("svg"), { _size: [600, 800], setPointerCapture() {}, releasePointerCapture() {} });
  svg.getBoundingClientRect = () => page;
  svg.closest = (s) => (s === ".pdf-page-wrap" ? wrap : svg);
  wrap.querySelector = (s) => (s.includes("pdf-draw-layer") ? svg : null);
  v.pageWrap = (n) => (n === 1 ? wrap : null);
  const event = (type, x, y, extra = {}) => ({ type, pointerId: 1, pointerType: "pen", button: 0, clientX: 10 + x, clientY: 20 + y, target: svg, preventDefault() {}, getCoalescedEvents: () => [], getPredictedEvents: () => [], ...extra });
  const frame = () => { clock += 16; for (const fn of frames.splice(0)) fn?.(clock); };
  return { v, APP, papers, frame, event, svg, page, wrap, made: () => made, runTimers: () => { for (const t of timers.splice(0)) t.fn?.(); }, frames };
}

const loop = (n) => Array.from({ length: n }, (_, i) => [150 + Math.sin(i / 7) * 100, 120 + Math.sin(i / 5) * 90]); // cruza por cima de si mesmo

test("limpar só a ponta não apaga o que já estava escrito nem deixa sobra, mesmo com o traço se cruzando e com previsões", () => {
  const { v, papers, frame, event } = open();
  v.beginStroke(event("pointerdown", ...loop(1)[0]));
  loop(160).forEach(([x, y], i) => {
    v.moveStroke(event("pointermove", x, y, { getPredictedEvents: () => [{ clientX: 10 + x + 9, clientY: 20 + y + 7 }, { clientX: 10 + x + 15, clientY: 20 + y - 8 }] }));
    if (i % 2) frame();
  });
  frame();
  const st = v.activeStroke, live = papers[0];
  st.guess = [];
  v.drawInk(st);
  const fresh = paper(), again = { ...st, ink: { ...st.ink, ctx: fresh.ctx, strokes: [] }, chunks: [], done: 0, tip: null };
  again.ink.strokes = [again];
  v.drawInk(again);
  const extra = [...live.px].filter((p) => !fresh.px.has(p)), missing = [...fresh.px].filter((p) => !live.px.has(p));
  assert.deepEqual([extra.length, missing.length], [0, 0]);
  assert.ok(fresh.px.size > 1500);
});

test("a ponta chega à caneta em um traço rápido, e o custo de cada quadro não cresce com o traço", () => {
  const { v, papers, frame, event } = open();
  v.beginStroke(event("pointerdown", 10, 10));
  v.moveStroke(event("pointermove", 60, 40));
  frame();
  v.moveStroke(event("pointermove", 200, 150));
  frame();
  assert.ok(papers[0].px.has(149 * W + 199), "antes, a linha parava no meio do último trecho");

  const cost = [];
  for (let i = 0; i < 1500; i++) {
    const before = papers[0].ctx.strokes;
    v.moveStroke(event("pointermove", 10 + (i % 140) * 2, 10 + Math.floor(i / 140) * 20));
    frame();
    cost.push(papers[0].ctx.strokes - before);
  }
  const sum = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  assert.ok(sum(cost.slice(-300)) < 80, `trechos por quadro no fim: ${sum(cost.slice(-300))}`);
});

test("a previsão some quando a caneta para, e nunca entra na marcação", () => {
  const { v, APP, frame, event } = open();
  v.beginStroke(event("pointerdown", 20, 20));
  v.moveStroke(event("pointermove", 80, 20, { getPredictedEvents: () => [{ clientX: 10 + 95, clientY: 40 }, { clientX: 10 + 290, clientY: 40 }] }));
  assert.equal(v.activeStroke.guess.length, 1, "longe demais não vale");
  for (let i = 0; i < 6; i++) frame();
  assert.equal(v.activeStroke.guess.length, 0);
  v.finishStroke(event("pointerup", 80, 20));
  const [mark] = APP.currentPdfAnnotations;
  assert.deepEqual(JSON.parse(JSON.stringify(mark.points.at(-1))), [Math.round(80 / W * 1e5) / 1e5, Math.round(20 / H * 1e5) / 1e5]);
  assert.equal(v.soon, 1, "a gravação espera a mão descansar");
});

test("a mesma tela serve a todos os traços; a mão apoiada não corta o da caneta; cancelar não deixa marcação", () => {
  const { v, APP, papers, frame, event } = open();
  for (let n = 0; n < 5; n++) {
    v.beginStroke(event("pointerdown", 20, 20 + n * 10));
    v.beginStroke(event("pointerdown", 200, 200, { pointerId: 7, pointerType: "touch" }));
    assert.equal(v.activeStroke.pointerId, 1);
    v.moveStroke(event("pointermove", 90, 25 + n * 10));
    frame();
    v.finishStroke(event("pointerup", 90, 25 + n * 10));
  }
  assert.deepEqual([papers.length, APP.currentPdfAnnotations.length], [1, 5]);
  assert.equal(papers[0].canvas.style.display, "none");
  v.beginStroke(event("pointerdown", 20, 20));
  v.moveStroke(event("pointermove", 90, 90));
  v.cancelActiveStroke();
  v.beginStroke(event("pointerdown", 20, 20));
  v.finishStroke(event("pointerup", 21, 20));
  assert.equal(APP.currentPdfAnnotations.length, 5, "um toque parado é um clique");
});

test("a página rola por baixo do laser e ele acompanha; depois a memória é devolvida", () => {
  const { v, APP, papers, frame, event, page, runTimers } = open();
  APP.pdfMarkTool = "laser";
  v.beginStroke(event("pointerdown", 50, 100));
  for (let x = 55; x <= 150; x += 5) v.moveStroke(event("pointermove", x, 100));
  frame();
  v.finishStroke(event("pointerup", 150, 100));
  assert.ok(papers[0].px.has(100 * W + 100));
  page.top -= 40;
  v.realignInk();
  frame();
  assert.ok(papers[0].px.has(60 * W + 100) && !papers[0].px.has(100 * W + 100));
  assert.equal(APP.currentPdfAnnotations.length, 0);
  runTimers(); runTimers();
  assert.equal(papers[0].canvas.width, 0);
});

const stroke = (id, x = 0.1) => ({ id, kind: "stroke", style: "pen", width: 2, color: "yellow", page: 1, points: [[x, 0.1], [x + 0.01, 0.2], [x + 0.02, 0.1]] });

test("com a página cheia, um traço novo cria um elemento só, e a ordem é mantida ao apagar e desfazer", () => {
  const marks = Array.from({ length: 500 }, (_, i) => stroke(`t${i}`)), { v, APP, svg, made } = open(marks);
  v.renderPageDraws(1);
  assert.equal(made(), 500);
  APP.currentPdfAnnotations.push(stroke("novo"));
  svg.moves = 0;
  v.renderPageDraws(1);
  assert.deepEqual([made(), svg.moves], [501, 1]);
  const [gone] = APP.currentPdfAnnotations.splice(3, 1);
  svg.moves = 0;
  v.renderPageDraws(1);
  assert.deepEqual([made(), svg.moves, svg.children.length], [501, 0, 500]);
  APP.currentPdfAnnotations.splice(3, 0, gone);
  v.renderPageDraws(1);
  assert.deepEqual([made(), svg.moves, svg.children.length], [502, 1, 501]);
  assert.equal(svg.children[3], svg._strokes.get(gone).el);
  gone.points = gone.points.map(([x, y]) => [x + 0.5, y]);
  v.renderPageDraws(1);
  assert.equal(made(), 502);
  assert.match(svg.children[3].attrs.d, /^M 360 80 Q 366 160, 369 120 L 372 80$/, "na medida da página, de 600 × 800");
  assert.equal(svg.children[3].attrs["stroke-width"], "2", "a espessura não depende do zoom");
});

test("a borracha só confere de perto os traços do caminho", () => {
  const marks = [...Array.from({ length: 400 }, (_, i) => stroke(`longe${i}`, 0.7)), stroke("perto", 0.1)], { v, wrap, page } = open(marks);
  let looked = 0;
  const real = v.isMarkUnder;
  v.isMarkUnder = function (mark, ...rest) { looked++; return real.call(this, mark, ...rest); };
  v.erasing = { removed: [] };
  v.eraseAlong({ x: page.left + 20, y: page.top + 30 }, { x: page.left + 60, y: page.top + 30 }, wrap);
  assert.deepEqual(v.erasing.removed.map((r) => r.item.id), ["perto"]);
  assert.ok(looked < 20, `${looked} conferências`);
});

test("a miniatura junta os traços encostados, sem passar do limite, e a lista segue a ordem do documento", () => {
  const { v } = open([stroke("a", 0.1), stroke("b", 0.12), stroke("c", 0.8), ...Array.from({ length: 200 }, (_, i) => ({ ...stroke(`m${i}`, 0.5), page: 2 }))]);
  const all = v.getMarks();
  assert.deepEqual(v.strokePreviewGroup(all[0]).group.map((s) => s.id).sort().join(), "a,b");
  assert.equal(v.strokePreviewGroup(all[10]).group.length, 40);
  assert.equal((v.strokePreviewSvg(all[0]).match(/<path/g) || []).length, 2);
  const low = { ...stroke("baixo"), points: [[0.1, 0.9]] };
  assert.equal(v.sideOrder([all[5], low, all[0]]).map((m) => m.id).join(), "a,baixo,m2");
});

test("a gravação espera a mão descansar, mas não mais que 8 s, e fechar a página grava na hora", async () => {
  let clock = 0, timer = null;
  const saves = [], none = () => {}, APP = { currentPdfRecord: { fileName: "a.pdf", size: 1 }, currentPdfAnnotations: [{ id: "x" }] };
  const ctx = vm.createContext({ APP, console, performance: { now: () => clock }, setTimeout: (fn, ms) => { timer = { fn, at: clock + ms }; return 1; }, clearTimeout: () => { timer = null; }, DB: { available: true, savePdfAnnotations: async (rec) => { saves.push([clock, rec.pdf_key]); } }, document: { addEventListener: none, getElementById: () => null }, addEventListener: none, PDFViewerParts: { initCorner: none, initScrub: none, syncMarkCount: none, renderAnnotationsSidebar: none } });
  ctx.window = ctx;
  vm.runInContext(readFileSync(new URL("../../js/modulos/pdf/pdf-viewer.js", import.meta.url), "utf8"), ctx);
  const v = ctx.PDFViewer, pass = (ms) => { for (const end = clock + ms; clock < end;) { clock += 10; if (timer && clock >= timer.at) { const { fn } = timer; timer = null; fn(); } } };
  v.persistSoon(); pass(300); v.persistSoon(); pass(300);
  assert.equal(saves.length, 0);
  pass(300);
  assert.deepEqual([saves.length, saves[0][1]], [1, "a.pdf::1"]);
  for (let i = 0; i < 90; i++) { v.activeStroke = {}; pass(150); v.activeStroke = null; v.persistSoon(); pass(50); } // 18 s sem parar
  assert.ok(saves.length >= 3, `${saves.length} gravações`);
  await v.flushMarks();
  const total = saves.length;
  await v.flushMarks();
  assert.equal(saves.length, total, "nada pendente: não grava de novo");
});
