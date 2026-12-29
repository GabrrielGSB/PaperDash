// A borracha do PDF (o que apaga e o que o desfazer devolve) e as áreas de destaque, com uma página de mentira.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

function viewer(marks) {
  const APP = { currentPdfAnnotations: marks, pdfZoom: 1, pdfMarkTool: "text", pdfMarkMode: true };
  const ctx = vm.createContext({ APP, Math, Map, Set, Number, Promise, Date, console, performance, setTimeout, clearTimeout, calmMotion: () => true, getSelection: () => null, showToast() {}, document: { getElementById: () => null, querySelectorAll: () => [] } });
  ctx.window = ctx;
  vm.runInContext(readFileSync(new URL("../../js/componentes/traco-ao-vivo.js", import.meta.url), "utf8"), ctx);
  for (const file of ["pdf-drawing", "pdf-ink", "pdf-stroke-selection", "pdf-eraser", "pdf-areas"]) vm.runInContext(readFileSync(new URL(`../../js/modulos/pdf/marcacoes/${file}.js`, import.meta.url), "utf8"), ctx);
  vm.runInContext(readFileSync(new URL("../../js/modulos/pdf/pdf-menu-config.js", import.meta.url), "utf8"), ctx);
  let saves = 0;
  const v = Object.assign(ctx.PDFViewerParts, { ctx, numPages: 3, strokeRedoStack: [], getPdfKey: () => "k", renderPageDraws() {}, renderPageHighlights() {}, renderToolbar() {}, renderPdfContextMenu() {}, renderSelectionPopover() {}, closePdfContextMenu() {}, persistCurrentPdfAnnotations: async () => { saves++; } });
  return { v, APP, saves: () => saves, ids: () => APP.currentPdfAnnotations.map((m) => m.id).join("") };
}
const wrap = { dataset: { page: "1" }, getBoundingClientRect: () => ({ left: 100, top: 50, width: 600, height: 800 }) };
const at = (x, y) => ({ x: 100 + x * 600, y: 50 + y * 800 });
const marks = () => [
  { id: "a", page: 1, rects: [{ x: 0.1, y: 0.1, w: 0.3, h: 0.02 }], comment: "fica no desfazer" },
  { id: "b", kind: "stroke", style: "pen", width: 2, page: 1, points: [[0.1, 0.5], [0.9, 0.5]] },
  { id: "c", page: 2, rects: [{ x: 0, y: 0, w: 1, h: 1 }] },
  { id: "d", kind: "link", page: 1, x: 0.5, y: 0.8 },
  { id: "e", kind: "area", page: 1, x: 0, y: 0, w: 1, h: 1 }
];
const erase = async (v, from, to) => { v.erasing = { removed: [] }; v.eraseAlong(from, to, wrap); await v.finishErase(); };

test("apaga só o que toca, na página certa, e nunca uma área de destaque", async () => {
  const { v, ids, saves } = viewer(marks());
  await erase(v, at(0.6, 0.1), at(0.6, 0.3));
  assert.deepEqual([ids(), saves()], ["abcde", 0], "passou longe: nada muda nem é gravado");
  await erase(v, at(0.2, 0.05), at(0.2, 0.9));
  assert.deepEqual([ids(), saves()], ["cde", 1]);
  await erase(v, at(0.5, 0.8), at(0.5, 0.8));
  assert.equal(ids(), "ce");
});

test("um movimento rápido não pula um traço fino", async () => {
  const { v, ids } = viewer(marks());
  await erase(v, at(0.7, 0.3), at(0.7, 0.7));
  assert.equal(ids(), "acde");
});

test("desfazer devolve tudo do último arrasto, na mesma ordem, e um arrasto por vez", async () => {
  const { v, APP, ids } = viewer(marks());
  await erase(v, at(0.2, 0.1), at(0.2, 0.1));
  await erase(v, at(0.5, 0.45), at(0.5, 0.85));
  assert.equal(ids(), "ce");
  await v.undoLastStroke();
  assert.equal(ids(), "bcde");
  await v.undoLastStroke();
  assert.equal(ids(), "abcde");
  assert.equal(APP.currentPdfAnnotations[0].comment, "fica no desfazer");
  assert.equal(v.canUndoErase(), false);
});

test("se o gesto virou pinça, o que saiu volta sem gravar", async () => {
  const { v, ids, saves } = viewer(marks());
  v.erasing = { removed: [] };
  v.eraseAlong(at(0.2, 0.05), at(0.2, 0.9), wrap);
  await v.finishErase(true);
  assert.deepEqual([ids(), saves(), v.canUndoErase()], ["abcde", 0, false]);
});

test("a área fica dentro da página, em qualquer direção do arrasto", () => {
  const { v } = viewer([]), box = wrap.getBoundingClientRect();
  const plain = (o) => ({ ...o });
  assert.deepEqual(plain(v.areaBetween(at(0.2, 0.3), at(0.5, 0.7), box)), { x: 0.2, y: 0.3, w: 0.3, h: 0.4 });
  assert.deepEqual(plain(v.areaBetween(at(0.5, 0.7), at(0.2, 0.3), box)), { x: 0.2, y: 0.3, w: 0.3, h: 0.4 });
  assert.deepEqual(plain(v.areaBetween(at(0.5, 0.5), { x: 9999, y: -50 }, box)), { x: 0.5, y: 0, w: 0.5, h: 0.5 });
});

test("salvar guarda a área e volta à ferramenta de antes; ela não conta como marcação", async () => {
  const { v, APP } = viewer(marks().slice(0, 1));
  APP.pdfMarkTool = "draw";
  v.startAreaTool();
  assert.equal(APP.pdfMarkTool, "area");
  v.areaDraft = { page: 2, x: 0.1, y: 0.2, w: 0.3, h: 0.1, el: { remove() {}, classList: { add() {} } }, bar: { remove() {} } };
  await v.saveArea();
  assert.equal(APP.pdfMarkTool, "draw");
  assert.equal(v.getAreas().length, 1);
  assert.equal(v.getMarks().length, 1);
  await v.deleteArea(v.getAreas()[0].id);
  assert.equal(v.getAreas().length, 0);
});

test("o menu mostra as áreas de 7 em 7, e áreas estragadas de um arquivo importado ficam de fora", () => {
  const area = (i, extra) => ({ id: `ar${i}`, kind: "area", page: 1, x: 0, y: 0, w: 0.5, h: 0.5, ...extra });
  const { v } = viewer([...Array.from({ length: 9 }, (_, i) => area(i)), area(90, { page: 99 }), area(91, { w: 0 }), area(92, { x: "1" })]);
  assert.equal(v.getAreas().length, 9);
  const ids = () => v.areaMenuItems().map((i) => i.id).join(" ");
  assert.equal(ids(), "area_open:0 area_open:1 area_open:2 area_open:3 area_open:4 area_open:5 area_open:6 area_more area_new");
  v.areaPage = 1;
  assert.equal(ids(), "area_open:7 area_open:8 area_more area_new");
});

test("um toque escolhe uma área nova; dois abrem as áreas salvas", async () => {
  const { v, APP } = viewer([{ id: "x", kind: "area", page: 1, x: 0, y: 0, w: 1, h: 1 }]);
  v.onAreaItem(); v.onAreaItem();
  assert.equal(v.contextMenuPage, "areas");
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(APP.pdfMarkTool, "text", "os dois toques não começam uma área nova");
  v.onAreaItem();
  await new Promise((r) => setTimeout(r, 350));
  assert.equal(APP.pdfMarkTool, "area");
});

test("no submenu, segurar mostra o ×; o toque nele apaga, e um toque comum continua abrindo", async () => {
  const { v, ids } = viewer([0, 1].map((i) => ({ id: `a${i}`, kind: "area", page: 1, x: 0, y: 0, w: 1, h: 1 })));
  const on = {}, button = (id) => { const set = new Set(); return { dataset: { itemId: id }, classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) } }; };
  const buttons = [button("area_open:0"), button("area_open:1")];
  const menu = { addEventListener: (type, fn) => (on[type] ||= []).push(fn), querySelector: (s) => buttons.find((b) => s.includes(`"${b.dataset.itemId}"`)) || null, querySelectorAll: () => buttons.filter((b) => b.classList.contains("is-armed")) };
  vm.runInContext("(m) => { document.getElementById = () => m; }", v.ctx)(menu);
  v.bindAreaHold();
  v.contextMenuPage = "areas";
  const send = (type, btn) => { let stopped = false; for (const fn of on[type]) fn({ target: { closest: (s) => (s === "[data-item-id]" ? btn : null) }, button: 0, clientX: 0, clientY: 0, pointerType: "touch", isPrimary: true, detail: 1, stopPropagation() { stopped = true; }, preventDefault() {} }); return stopped; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), tap = (btn) => { send("pointerdown", btn); send("pointerup", btn); return send("click", btn); };

  assert.equal(tap(buttons[0]), false, "toque comum: segue para abrir");
  send("pointerdown", buttons[0]);
  await wait(560);
  assert.ok(buttons[0].classList.contains("is-armed"));
  send("pointerup", buttons[0]);
  assert.equal(send("click", buttons[0]), true, "soltar não abre nem apaga");
  assert.equal(ids(), "a0a1");
  assert.equal(tap(buttons[1]), false, "tocar em outra esconde o ×");
  assert.equal(buttons[0].classList.contains("is-armed"), false);
  send("pointerdown", buttons[0]); await wait(560); send("pointerup", buttons[0]); send("click", buttons[0]);
  assert.equal(tap(buttons[0]), true);
  await wait(30);
  assert.equal(ids(), "a1");
  assert.equal(v.contextMenuPage, "areas");
  await v.deleteArea("a1");
  assert.equal(v.contextMenuPage, "main", "sem áreas, volta ao menu principal");
});

test("cada área ganha o primeiro \"Destaque\" livre, e o nome trocado é guardado e aparece no menu", async () => {
  const area = (id, name) => ({ id, kind: "area", page: 1, x: 0, y: 0, w: 1, h: 1, ...(name && { name }) });
  const { v, APP, saves } = viewer([area("a"), area("b", "Destaque 3")]);
  assert.equal(v.areaName(APP.currentPdfAnnotations[0]), "Destaque 1", "área antiga, sem nome");
  assert.equal(v.newAreaName(), "Destaque 2");
  await v.renameArea("a", "  Circuito   de entrada ");
  assert.deepEqual([APP.currentPdfAnnotations[0].name, saves()], ["Circuito de entrada", 1]);
  await v.renameArea("a", "   ");
  await v.renameArea("a", "Circuito de entrada");
  assert.deepEqual([APP.currentPdfAnnotations[0].name, saves()], ["Circuito de entrada", 1], "vazio ou igual não muda nada");
  assert.match(v.areaMenuItems()[0].label, /^Circuito de entrada • página 1/);
  assert.equal(v.newAreaName(), "Destaque 1");
});

test("Esc fecha a janela aberta, mas não as minimizadas", () => {
  const { v, APP, saves } = viewer([{ id: "aberta", kind: "area", page: 1, x: 0, y: 0, w: 1, h: 1, view: { min: false, left: 1, top: 50, width: 200 } }]);
  let onKey = null;
  vm.runInContext("(f) => { document.addEventListener = (type, fn) => { if (type === 'keydown') f(fn); }; }", v.ctx)((fn) => { onKey = fn; });
  v.isPanelVisible = () => true;
  v.bindAreas({ addEventListener() {} });
  const view = (small) => ({ classList: { contains: (c) => small && c === "is-min" }, remove() {} });
  v.areaViews.set("aberta", view(false));
  v.areaViews.set("pequena", view(true));
  for (let i = 0; i < 2; i++) onKey({ key: "Escape", preventDefault() {} });
  assert.deepEqual([...v.areaViews.keys()], ["pequena"]);
  assert.deepEqual([APP.currentPdfAnnotations[0].view, saves()], [undefined, 1], "fechada pela pessoa: não volta com o documento");
});

test("a área aberta ou minimizada fica guardada no documento e volta com ele; trocar de PDF não a esquece", async () => {
  const area = (id, view) => ({ id, kind: "area", page: 1, x: 0, y: 0, w: 1, h: 1, ...(view && { view }) });
  const { v, APP, saves } = viewer([area("a"), area("b"), area("c", { min: true, left: "x" })]);
  const el = (min, left, top, width) => ({ style: { left: `${left}px`, top: `${top}px`, width: `${width}px` }, classList: { contains: () => min }, remove() {} });
  for (const [id, view] of [["a", el(false, 30, 60, 400)], ["b", el(true, 500, 80, 320)]]) { v.areaViews.set(id, view); v.keepAreaView(id, view); v.keepAreaView(id, view); }
  assert.equal(saves(), 2, "sem mudança, não grava de novo");
  v.closeAreaViews(); // é o que acontece ao trocar de PDF ou esconder o leitor
  const back = JSON.parse(JSON.stringify(APP.currentPdfAnnotations));
  assert.deepEqual(back[0].view, { min: false, left: 30, top: 60, width: 400 });

  const again = viewer(back), opened = [];
  again.v.openAreaView = async (a, view) => { opened.push([a.id, view.min]); again.v.areaViews.set(a.id, el(view.min, 0, 0, 1)); };
  await again.v.restoreAreaViews();
  await again.v.restoreAreaViews();
  assert.deepEqual(opened, [["a", false], ["b", true]], "uma vez cada, e um estado estragado é ignorado");
});
