// Correções do Markdown Studio: perder texto, escrever, o resultado e os arquivos. A página é de mentira.
//   node tests/markdown/correcoes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const rd = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const sheet = JSON.parse(rd("js/modulos/markdown/modulo.json"));
const vend = (dir) => fs.readdirSync(new URL(`../../vendor/${dir}/`, import.meta.url)).filter((f) => f.endsWith(".js")).map((f) => `vendor/${dir}/${f}`);
class TA { constructor() { this.value = ""; this.selectionStart = this.selectionEnd = 0; this.scrollTop = this.scrollLeft = 0; this.clientHeight = 400; this.scrollHeight = 400; this.classList = { toggle() {}, add() {}, remove() {}, contains: () => false }; this.dataset = {}; this.style = { setProperty() {} }; this.on = {}; }
  focus() {} blur() {} select() {} click() {} remove() {} appendChild() {} setAttribute() {} getAttribute() { return null; } addEventListener(k, f) { (this.on[k] ||= []).push(f); } querySelector() { return null; } querySelectorAll() { return []; } getBoundingClientRect() { return { left: 0, top: 0, width: 100 }; } contains() { return false; } closest() { return null; }
  setSelectionRange(a, b) { const n = this.value.length; this.selectionStart = Math.min(a, n); this.selectionEnd = Math.min(b, n); }
  setRangeText(x, a, b) { if (a > b) throw Object.assign(new Error("IndexSizeError: começo depois do fim"), { name: "IndexSizeError" }); this.value = this.value.slice(0, a) + x + this.value.slice(b); } }
function mk({ saved, quota = Infinity, raw } = {}) {
  const mem = new Map(), els = new Map(), toasts = [], doc = {}, win = {}, down = [], proj = { id: "p1" }; if (saved) mem.set("paperdash-markdown-documentos:p1", JSON.stringify(saved)); if (raw) mem.set("paperdash-markdown-documentos:p1", raw);
  const el = (id) => { if (/panel|ctx|dock$/.test(id)) return null; if (!els.has(id)) els.set(id, new TA()); return els.get(id); };
  const ctx = vm.createContext({ console: { ...console, warn() {}, error() {} }, setTimeout: (f, m) => (m >= 5000 ? 0 : setTimeout(f, 0)), clearTimeout, setInterval: () => 0, Date, Blob, TextEncoder, URL: { createObjectURL: () => "blob:", revokeObjectURL() {} }, atob, queueMicrotask, requestAnimationFrame: (f) => f(), innerWidth: 1000, innerHeight: 800, showToast: (m, k) => toasts.push([m, k]), navigator: {},
    localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { if (v.length > quota) throw Object.assign(new Error("q"), { name: "QuotaExceededError" }); mem.set(k, v); }, removeItem: (k) => mem.delete(k) },
    projectKey: (b, p) => `${b}:${p || proj.id}`, APP: { activeTab: "markdown", currentPaper: null }, DB: { available: false }, ImageStore: { cache: new Map() }, PDFileFx: { leave: (g, i, f) => f(), enter() {} }, FileIcons: { svg: () => "" }, DiskFolders: { safeName: (n) => n, attach() {} },
    document: { getElementById: el, documentElement: new TA(), body: new TA(), createElement: () => new TA(), activeElement: null, visibilityState: "visible", addEventListener: (k, f) => (doc[k] ||= []).push(f), querySelectorAll: () => [], querySelector: () => null }, addEventListener: (k, f) => (win[k] ||= []).push(f), removeEventListener() {} });
  ctx.window = ctx.self = ctx.globalThis = ctx;
  for (const f of [...vend("marked"), ...vend("katex").filter((x) => !/contrib|auto/.test(x)), "js/base/texto.js"]) vm.runInContext(rd(f), ctx, { filename: f }); ctx.DOMPurify = { sanitize: (h) => h };
  ctx.ProjectContent = { register: (id, p) => { ctx.parte = p; } }; for (const f of ["projeto.js", ...sheet.scripts]) vm.runInContext(rd("js/modulos/markdown/" + f), ctx, { filename: f });
  const M = ctx.MarkdownStudio; M.renderWorkspace = () => {}; M.renderExplorer = () => {}; M.renderPreview = () => {}; M.downloadFile = (...a) => down.push(a); const ta = el("md-studio-textarea");
  const abrir = (x, a = x.length, b = a) => { ta.value = x; M.getActiveDoc().content = x; ta.setSelectionRange(a, b); return M; };
  // digitar como no navegador: o app pode segurar a tecla; senão, a letra entra onde está o cursor
  const digitar = (x) => { for (const key of x) { let p = false; M.onEditorKeyDown({ key, preventDefault() { p = true; } }, ta); if (!p) { const a = ta.selectionStart; ta.value = ta.value.slice(0, a) + key + ta.value.slice(ta.selectionEnd); ta.setSelectionRange(a + 1, a + 1); M.onEditorInput(ta); } } return ta.value; };
  return { ctx, M, ta, abrir, digitar, mem, toasts, el, doc, win, down, proj, html: (x) => ctx.renderMarkdownRichText(x) };
}
const D = (id, title, content = "", parentId = null) => ({ id, title, content, parentId, createdAt: 1, updatedAt: 2 }), F = (id, name, parentId = null) => ({ id, name, parentId }), ST = (docs, folders = []) => ({ docs, folders, foldersV2Applied: true, wrapV2Applied: true, wordWrap: false, viewMode: "editor", activeDocId: docs[0].id });

const KEY = "paperdash-markdown-documentos:p1";

test("sem espaço: avisa uma vez, e grava quando couber", () => {
  const q = mk({ quota: 3000 });
  q.abrir("x".repeat(4000));
  q.M.saveNow();
  q.M.saveNow();
  assert.equal(q.toasts.length, 1);
  q.abrir("curto");
  q.M.saveNow();
  assert.match(q.mem.get(KEY), /curto/);
});

test("dados ilegíveis: o original é guardado, avisado, e vai e volta no backup", () => {
  const raw = '{"docs":[{"id":"a","content":"importante"';
  const q = mk({ raw });
  q.M.saveNow();
  assert.equal(q.mem.get(`${KEY}:danificado`), raw);
  assert.equal(q.toasts.length, 1);
  const payload = {};
  q.ctx.parte.collect({ paperId: "p1" }, payload);
  assert.deepEqual([...payload.markdown.danificados], [raw]);
  const other = mk();
  other.ctx.parte.restore(JSON.parse(JSON.stringify(payload)), { targetId: "p1" });
  assert.equal(other.mem.get(`${KEY}:danificado`), raw);
});

test("fechar a página grava o que ainda esperava", () => {
  const q = mk();
  q.abrir("");
  q.ta.value = "últimas letras";
  q.M.onEditorInput(q.ta);
  for (const f of q.win.pagehide) f();
  assert.match(q.mem.get(KEY), /últimas letras/);
});

test("o que se digita sai como foi digitado", () => {
  for (const text of ["- [ ] tarefa", "**negrito**", "snake_case", "```js", "f(x)", "* item", "`cod`", "[a](b)", "_it_"]) {
    const q = mk();
    q.abrir("");
    assert.equal(q.digitar(text), text);
  }
});

test("título na primeira linha vazia", () => {
  const q = mk();
  q.abrir("\ntexto", 0);
  q.M.prefixCurrentLines("# ");
  assert.equal(q.ta.value, "# \ntexto");
});

test("localizar e substituir", () => {
  const all = mk();
  all.abrir("a X b");
  Object.assign(all.M, { findQuery: "X", replaceQuery: "$$" });
  all.M.replaceAllMatches();
  assert.equal(all.ta.value, "a $$ b");
  const one = mk();
  one.abrir("a a");
  Object.assign(one.M, { findQuery: "a", replaceQuery: "ab" });
  one.M.updateFindMatches();
  one.M.replaceCurrentMatch();
  one.M.replaceCurrentMatch();
  assert.equal(one.ta.value, "ab ab");
  const first = mk();
  first.abrir("x a x a", 0);
  first.M.findQuery = "a";
  first.M.updateFindMatches();
  first.M.stepFind(1);
  assert.equal(first.ta.selectionStart, 2);
  first.M.stepFind(1);
  assert.equal(first.ta.selectionStart, 6);
});

test("imagem vai para o depósito, e no texto fica o endereço curto", async () => {
  const q = mk(), saved = [];
  q.ctx.ImageStore = { cache: new Map(), normalize: async () => ({ dataUrl: "data:image/png;base64,AAAA" }), save: async (...args) => saved.push(args) };
  q.abrir("");
  await q.M.handleImageUpload({ name: "foto.png" });
  assert.equal(q.ta.value, `![foto](pd-asset://${saved[0][0]})`);
  assert.equal(saved[0][2], "image/png");
});

test("sumário aponta para os títulos do resultado", () => {
  const q = mk(), text = "Título\n===\n\n# Um\n\n> # Citado\n\n    # codigo\n\n## Dois";
  assert.deepEqual([...q.M.parseHeadings(text)].map((h) => h.text), ["Título", "Um", "Citado", "Dois"]);
});

test("HTML exportado mostra a fórmula uma vez, e o copiado vai sem botão", async () => {
  const q = mk();
  q.abrir("$E=mc^2$");
  q.el("md-studio-preview").innerHTML = q.html("$E=mc^2$");
  q.M.exportHtml();
  assert.match(q.down[0][1].split("</style>")[0], /\.katex-html \{ display: none/);
  let copied = "";
  q.ctx.navigator.clipboard = { writeText: async (x) => { copied = x; } };
  q.el("md-studio-preview").innerHTML = '<pre>a<button class="md-studio-code-copy-btn">Copiar</button></pre>';
  q.M.copyHtml();
  assert.equal(copied, "<pre>a</pre>");
});

test("um arquivo que falha não impede os outros", async () => {
  const q = mk({ saved: ST([D("a", "A.md")]) });
  q.ctx.FileReader = class { readAsText(f) { setTimeout(() => { if (f.bad) this.onerror(); else { this.result = "ok"; this.onload(); } }); } };
  q.M.handleImportFiles([{ name: "bom.md" }, { name: "ruim.md", bad: true }]);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.match(q.mem.get(KEY), /bom\.md/);
});

test("trocar de projeto volta à raiz da janela", () => {
  const q = mk({ saved: ST([D("a", "A.md", "", "f")], [{ id: "f", name: "P", parentId: null }]) });
  q.M.explorer.currentFolderId = "f";
  q.proj.id = "p2";
  q.M.enterProject();
  assert.equal(q.M.explorer.currentFolderId, null);
});

test("Tab em um botão continua andando pela tela", () => {
  const q = mk();
  q.M.attachGlobalListeners();
  const before = q.M.state.viewMode;
  q.ctx.document.activeElement = { tagName: "BUTTON" };
  for (const f of q.doc.keydown) f({ key: "Tab", preventDefault() { assert.fail("segurou o Tab"); } });
  assert.equal(q.M.state.viewMode, before);
});

test("cifrão de dinheiro não vira fórmula, e fórmula continua virando", () => {
  const q = mk();
  for (const text of ["Custa R$ 5,00 e o outro R$ 10,00.", "de \\$5 a \\$6"]) assert.doesNotMatch(q.html(text), /katex/);
  for (const text of ["$x^2$", "a $E=mc^2$, e", "$$\n x + y \n$$", "custa \\$5 e $n$"]) assert.match(q.html(text), /katex/);
});

test("imagem embutida no texto aparece, e endereço com código não", () => {
  const q = mk();
  assert.match(q.html("![foto](data:image/png;base64,iVBORw0KGgo=)"), /<img/);
  assert.doesNotMatch(q.html("![x](data:text/html;base64,AAAA)"), /<img/);
});

test("excluir pergunta antes", () => {
  const q = mk({ saved: ST([D("a", "A.md", "x"), D("b", "B.md")]) });
  q.ctx.openModal = q.ctx.closeModal = () => {};
  q.M.deleteItem("doc", "a");
  assert.equal(q.M.state.docs.length, 2);
  q.el("confirm-modal-btn").onclick();
  assert.deepEqual([...q.M.state.docs].map((d) => d.id), ["b"]);
});

test("nome repetido ao sair do campo ganha número", () => {
  const q = mk({ saved: ST([D("a", "A.md"), D("b", "B.md")]) });
  q.M.updateActiveTitle("B");
  q.M.finishTitle();
  assert.equal(q.M.state.docs[0].title, "B (2).md");
});
