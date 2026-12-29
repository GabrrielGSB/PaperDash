// A fila que desenha as páginas do PDF: uma por vez, a mais perto primeiro, sem perder pedidos, e com a memória das distantes devolvida.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

function open({ pages = 40, memory = 4, mode = "scroll" } = {}) {
  const APP = { currentPdfAnnotations: [], pdfZoom: 1, pdfViewMode: mode }, stage = { children: [] }, log = { started: [], max: 0, now: 0 };
  const vp = { getBoundingClientRect: () => ({ top: 0, bottom: 800, height: 800 }), querySelectorAll: () => stage.children.flatMap((w) => w.children.filter((c) => c.tagName === "CANVAS")) };
  const make = (tagName) => ({ tagName: tagName.toUpperCase(), style: { setProperty() {} }, dataset: {}, children: [], width: 0, height: 0, parentElement: null, classList: { contains: () => false }, setAttribute() {}, getContext: () => ({}) });
  const newWrap = (n) => {
    const wrap = Object.assign(make("div"), { isConnected: true, dataset: { page: String(n) }, getBoundingClientRect: () => ({ top: (n - 1) * 1000, bottom: n * 1000 - 16 }) });
    wrap.replaceChildren = (...kids) => { wrap.children = kids; kids.forEach((k) => { k.parentElement = wrap; }); };
    wrap.querySelectorAll = () => wrap.children.filter((c) => c.tagName === "CANVAS");
    Object.defineProperty(wrap, "innerHTML", { set() { wrap.children = []; } });
    return wrap;
  };
  const build = () => { for (const w of stage.children) w.isConnected = false; stage.children = Array.from({ length: pages }, (_, i) => newWrap(i + 1)); };
  build();
  const ctx = vm.createContext({ APP, console, performance, setTimeout, clearTimeout, navigator: { deviceMemory: memory }, devicePixelRatio: 2, getSelection: () => null, document: { getElementById: (id) => (id === "pdf-viewport" ? vp : id === "pdf-pages-stage" ? stage : null), createElement: make, createElementNS: (_n, t) => make(t) }, pdfjsLib: { renderTextLayer: () => ({ promise: Promise.resolve() }) } });
  ctx.window = ctx;
  vm.runInContext(readFileSync(new URL("../../js/modulos/pdf/pdf-render.js", import.meta.url), "utf8"), ctx);
  const cleaned = [];
  const doc = { getPage: async (n) => ({
    getViewport: ({ scale }) => ({ width: 800 * scale, height: 1000 * scale, scale }), streamTextContent() {}, cleanup: () => cleaned.push(n),
    render: () => {
      let stop, over = false;
      log.started.push(n);
      log.max = Math.max(log.max, ++log.now);
      const end = () => { if (!over) { over = true; log.now--; } };
      return { cancel: () => { end(); stop(Object.assign(new Error("x"), { name: "RenderingCancelledException" })); }, promise: new Promise((ok, no) => { stop = no; setTimeout(() => { end(); ok(); }, 1); }) };
    }
  }) };
  const v = Object.assign(ctx.PDFViewerParts, { pdfDoc: doc, numPages: pages, currentPage: 1, renderedPages: new Set(), observer: {}, drawLayerMode: () => "false", renderPageHighlights() {}, renderPageDraws() {}, highlightPageText() {} });
  const drawn = () => stage.children.filter((w) => w.children.some((c) => c.tagName === "CANVAS" && c.width)).map((w) => Number(w.dataset.page));
  return { v, APP, log, build, drawn, cleaned, stage };
}

test("uma página por vez, a mais perto da atual primeiro", async () => {
  const { v, log } = open();
  v.currentPage = 5;
  v.nearPages = new Set([2, 5, 6, 9]);
  await Promise.all([9, 2, 6, 5].map((p) => v.renderPage(p)));
  assert.equal(log.max, 1);
  assert.deepEqual(log.started, [9, 5, 6, 2], "a primeira já tinha começado; as outras, por distância");
});

test("ler um PDF longo até o fim não acumula páginas, e as que estão à vista ficam", async () => {
  const { v, drawn, cleaned } = open();
  for (let p = 1; p <= 40; p++) {
    v.currentPage = p;
    v.nearPages = new Set([p - 1, p, p + 1].filter((n) => n >= 1 && n <= 40));
    await Promise.all([...v.nearPages].map((n) => v.renderPage(n)));
    assert.ok([...v.nearPages].every((n) => drawn().includes(n)), `página ${p}`);
  }
  assert.ok(drawn().length <= 5, `${drawn().length} páginas na memória`);
  assert.ok(cleaned.includes(1));
  assert.deepEqual([...v.livePages].sort((a, b) => a - b), drawn());
  v.currentPage = 1;
  v.nearPages = new Set([1]);
  await v.renderPage(1);
  assert.ok(drawn().includes(1), "voltar a uma página liberada a desenha de novo");
});

test("a página que já saiu da tela não é desenhada, a não ser que alguém espere por ela", async () => {
  const { v, log } = open();
  await Promise.all([v.renderPage(20), v.renderPage(30, false, true)]);
  assert.deepEqual(log.started, [30]);
});

test("o zoom ou a montagem que muda no meio não deixa a página sem desenho", async () => {
  const { v, APP, log, build, drawn, stage } = open();
  const first = v.renderPage(1, false, true);
  await Promise.resolve();
  APP.pdfZoom = 2;
  v.stopRender(1);
  await Promise.all([first, v.renderPage(1, true)]);
  assert.equal(stage.children[0]._zoom, 2);

  const old = v.renderPage(2, false, true);
  await Promise.resolve(); await Promise.resolve();
  v.resetRenders();
  build();
  await Promise.all([old, v.renderPage(2, false, true)]);
  assert.ok(drawn().includes(2), `na montagem nova: ${log.started}`);
  assert.ok(v.renderedPages.has(2));
});

test("com a caneta na tela, o desenho das páginas espera", async () => {
  const { v } = open();
  let went = false;
  v.activeStroke = {};
  v.whenQuiet(() => { went = true; });
  await new Promise((done) => setTimeout(done, 90));
  assert.equal(went, false);
  v.activeStroke = null;
  await new Promise((done) => setTimeout(done, 90));
  assert.equal(went, true);
});

test("a busca das páginas à vista acerta em qualquer ponto da rolagem", () => {
  const { v, stage } = open();
  for (const top of [0, 500, 990, 12345, 39000]) {
    for (const [i, wrap] of stage.children.entries()) wrap.getBoundingClientRect = () => ({ top: i * 1000 - top, bottom: (i + 1) * 1000 - 16 - top });
    const slow = stage.children.filter((w) => { const r = w.getBoundingClientRect(); return r.bottom >= -400 && r.top <= 1200; });
    assert.deepEqual([...v.wrapsNear(400)], slow);
  }
});
