// O menu circular do PDF arrumado no editor: o que a pessoa montou é o que aparece, e nada some sozinho. Usa o editor de verdade.
// Rodar: node ferramentas/testar.mjs menu-circular
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const KEY = "paperdash-pdf-menu-circular";
function viewer(saved) {
  const store = new Map(saved ? [[KEY, JSON.stringify(saved)]] : []), calls = [], listeners = {};
  const APP = { currentPdfAnnotations: [], pdfMarkMode: true, pdfMarkTool: "text", pdfDrawStyle: "pen", pdfPenWidth: 2, pdfHighlighterWidth: 12, activeTab: "pdf" };
  const listen = (type, fn) => (listeners[type] ||= []).push(fn);
  const el = () => ({ style: {}, animate: () => ({}), remove() {}, setAttribute() {}, classList: { add() {}, remove() {}, contains: () => false } });
  const ctx = vm.createContext({
    APP, Math, Map, Set, Number, Date, JSON, console, setTimeout, clearTimeout, requestAnimationFrame() {}, PDSelect: { close() {} }, ColorPicker: { open: (o) => { ctx.picked = o; } }, showToast: (text) => calls.push(["aviso", text]), escapeHtml: String, addEventListener: listen, removeEventListener() {},
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    document: { addEventListener: listen, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: el, body: { appendChild() {} } },
    RadialShortcuts: { within: (_, x, y) => ({ x, y }) }, radialSlotDots: () => ""
  });
  ctx.window = ctx;
  for (const file of ["componentes/radial-editor", "modulos/pdf/pdf-context-menu", "modulos/pdf/pdf-menu-config", "modulos/pdf/marcacoes/pdf-menu-colors"]) vm.runInContext(readFileSync(new URL(`../../js/${file}.js`, import.meta.url), "utf8"), ctx);
  ctx.RadialMenuEditor.render = () => {};
  const v = Object.assign(ctx.PDFViewerParts, {
    markColors: ["amarelo", "verde"], colorCfg: (k) => ({ label: k, swatch: "#fff" }), pdfDoc: {}, activeShape: null, areas: [],
    getAreas: () => [], areaMenuItems: () => [{ id: "area_new", label: "Nova" }], canUndoErase: () => false, formatDrawWidth: String, isPanelVisible: () => true,
    isContextMenuOpen: () => true, saveMarkColors: () => calls.push(["paleta", v.markColors.join()]), renderSelectionPopover() {}, renderPdfContextMenu() {}, closePdfContextMenu: () => calls.push(["fechar"]),
    setMarkTool: (t) => { APP.pdfMarkTool = t; calls.push(["ferramenta", t]); }, toggleMarkMode: (on) => { APP.pdfMarkMode = on; calls.push(["marcação", on]); },
    setHighlightColor: (c) => calls.push(["cor", c]), setDrawStyle: (s) => calls.push(["traço", s]), startAreaTool: () => calls.push(["área"]), undoLastStroke: () => calls.push(["desfazer"])
  });
  v.contextMenuPage = "main";
  const ids = (page) => Array.from(v.getContextMenuItems(page), (item) => item.id);
  return { v, ctx, APP, calls, store, ids, listeners, editor: ctx.RadialMenuEditor };
}
const MAIN = ["page:draw", "select", "page:shapes", "erase", "area", "link", "page:colors", "text", "undo", "exit"];

test("sem nada salvo, o menu é o de fábrica, e salvar sem mexer não o muda", () => {
  const { v, ids, editor, store } = viewer();
  assert.deepEqual(ids("main"), MAIN);
  const before = [ids("draw"), ids("shapes")];
  v.openMenuEditor();
  editor.save();
  assert.ok(store.has(KEY));
  assert.deepEqual([ids("main"), ids("draw"), ids("shapes")], [MAIN, ...before]);
});

test("ordem, item oculto e item de outro menu ficam como a pessoa montou, também depois de reabrir", () => {
  const { v, ids, editor, store } = viewer();
  v.openMenuEditor();
  editor._draft.sections.main.items = ["erase", "page:draw", "color_verde", "laser"];
  editor.save();
  assert.deepEqual(ids("main"), ["erase", "page:draw", "color_verde", "laser"]);
  assert.deepEqual(viewer(JSON.parse(store.get(KEY))).ids("main"), ["erase", "page:draw", "color_verde", "laser"]);
});

test("uma cor criada depois entra no menu arrumado e no editor; uma apagada sai; uma oculta não volta", () => {
  const { v, ids, editor } = viewer();
  v.openMenuEditor();
  editor._draft.sections.shapes.items = ["shape_rect", "color_amarelo"]; // o verde foi oculto
  editor.save();
  v.markColors = ["amarelo", "verde", "azul"];
  assert.deepEqual(ids("shapes"), ["shape_rect", "color_amarelo", "color_azul"]);
  v.openMenuEditor();
  assert.deepEqual(Array.from(editor._draft.sections.shapes.items), ["shape_rect", "color_amarelo", "color_azul"]);
  editor.close(true);
  v.markColors = ["verde", "azul"];
  assert.deepEqual(ids("shapes"), ["shape_rect", "color_azul"]);
});

test("Shift, Ctrl e Alt trocam a opção do espaço, e a mesma tecla volta", () => {
  const { v, ids } = viewer({ sections: { main: { items: ["page:draw", "text"], maxItems: 12, variants: { "page:draw": { shift: "erase", alt: "laser" } } } }, known: [...MAIN] });
  assert.equal(v.toggleMenuLayer("ctrl", "page:draw"), false, "tecla sem opção");
  assert.equal(v.toggleMenuLayer("shift", "page:draw"), true);
  assert.deepEqual(ids("main"), ["erase", "text"]);
  assert.match(v.menuItemLabel(v.getContextMenuItems()[0]), /Shift: voltar a Mão livre · Alt: Caneta laser/);
  v.toggleMenuLayer("shift", "erase");
  assert.deepEqual(ids("main"), ["page:draw", "text"]);
});

test("no toque, segurar passa para a opção seguinte, dá a volta, e o soltar não escolhe nada", () => {
  const { v, ids, calls } = viewer({ sections: { main: { items: ["text"], maxItems: 12, variants: { text: { shift: "erase", ctrl: "laser" } } } }, known: [...MAIN] });
  const seen = [];
  for (const id of ["text", "erase", "laser"]) { v.nextMenuLayer(id); seen.push(ids("main")[0]); }
  assert.deepEqual(seen, ["erase", "laser", "text"]);
  v.handleContextMenuItemClick("text");
  assert.deepEqual(calls, []);
});

test("submenus: entrar, encadear e voltar pelo mesmo caminho", () => {
  const { v } = viewer({ sections: { main: { items: ["page:draw"], maxItems: 12, nextSectionId: "meu" }, meu: { items: ["page:shapes", "text"], maxItems: 12, label: "Meu submenu" } }, known: [...MAIN] });
  assert.equal(v.nextMenuPage("main"), "meu");
  assert.equal(v.menuPageLabel("meu"), "Meu submenu");
  const path = [];
  for (const id of ["page:meu", "page:shapes", "hub", "hub"]) { v.handleContextMenuItemClick(id); path.push(v.contextMenuPage); }
  assert.deepEqual(path, ["meu", "shapes", "meu", "main"]);
});

test("um menu principal vazio volta ao de fábrica", () => {
  assert.deepEqual(viewer({ sections: { main: { items: ["nao-existe"], maxItems: 12 } }, known: [...MAIN, "nao-existe"] }).ids("main"), MAIN);
});

test("um atalho faz o que o ícone faria e liga a marcação, menos sair e desfazer", () => {
  const { v, APP, calls } = viewer();
  APP.pdfMarkMode = false;
  v.runMenuShortcut("exit", 0, 0);
  v.runMenuShortcut("undo", 0, 0);
  assert.deepEqual(calls, [["aviso", "Nada para desfazer."]]);
  v.runMenuShortcut("erase", 0, 0);
  assert.deepEqual(calls.slice(1, 3), [["marcação", true], ["ferramenta", "erase"]]);
  v.runMenuShortcut("pen", 0, 0);
  assert.ok(calls.some(([a, b]) => a === "traço" && b === "pen") && APP.pdfMarkTool === "draw");
});

test("a Mão livre tem o laser e nenhuma cor; voltar à caneta desliga o laser", () => {
  const { v, APP, ids } = viewer();
  assert.deepEqual(ids("draw"), ["highlighter", "pen", "laser", "undo"]);
  APP.pdfMarkTool = "laser";
  v.handleContextMenuItemClick("page:draw");
  assert.deepEqual([v.contextMenuPage, APP.pdfMarkTool], ["draw", "laser"], "abrir o submenu não troca a ferramenta");
  v.handleContextMenuItemClick("pen");
  assert.equal(APP.pdfMarkTool, "draw");
});

test("Cor do traço: escolher, adicionar, apagar só pelo ×, e nunca ficar sem cor", () => {
  const { v, ctx, APP, ids, calls } = viewer();
  APP.pdfHighlightColor = "verde";
  v.handleContextMenuItemClick("page:colors");
  assert.deepEqual(ids(), ["color_amarelo", "color_verde", "color-add"]);
  v.handleContextMenuItemClick("color_amarelo");
  assert.deepEqual(calls.pop(), ["cor", "amarelo"]);
  v.handleContextMenuItemClick("color-add");
  ctx.picked.onApply("#112233");
  assert.deepEqual([v.markColors.join(), calls.pop()], ["amarelo,verde,#112233", ["cor", "#112233"]]);
  v.colorArmed = "verde";
  assert.deepEqual(ids(), ["color_amarelo", "color-delete:verde", "color_#112233", "color-add"]);
  v.handleContextMenuItemClick("color_amarelo");
  assert.deepEqual([v.colorArmed, v.markColors.length], [null, 3], "tocar fora do × só o esconde");
  v.handleContextMenuItemClick("color-delete:verde");
  assert.deepEqual([v.markColors.join(), APP.pdfHighlightColor], ["amarelo,#112233", "amarelo"]);
  v.removeMarkColor("amarelo");
  v.removeMarkColor("#112233");
  assert.deepEqual(Array.from(v.markColors), ["#112233"]);
});

test("arrastar uma cor pelo anel troca o lugar dela, sem passar do +", () => {
  const { v } = viewer();
  v.markColors = ["a", "b", "c"]; // com o +, quatro setores: cima, direita, baixo, esquerda
  const menu = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 224, height: 224 }) }, at = (x, y) => v.colorSlotAt(menu, { clientX: 112 + x, clientY: 112 + y });
  assert.deepEqual([at(0, -80), at(80, 0), at(0, 80), at(-80, 0), at(0, 0), at(300, 0)], [0, 1, 2, 2, null, null]);
  v.moveMarkColor("a", at(0, 80));
  assert.deepEqual(Array.from(v.markColors), ["b", "c", "a"]);
});

test("um menu salvo antes ganha o submenu no lugar do laser, que passa para a Mão livre", () => {
  const known = ["page:draw", "select", "page:shapes", "erase", "area", "link", "laser", "text", "undo", "exit", "highlighter", "pen", "color_amarelo", "color_verde"];
  const { ids } = viewer({ sections: { main: { items: ["text", "laser", "page:draw"], maxItems: 12 }, draw: { items: ["pen", "color_verde"], maxItems: 12 } }, known });
  assert.deepEqual(ids("main"), ["text", "page:colors", "page:draw"]);
  assert.deepEqual(ids("draw"), ["pen", "laser"]);
});
