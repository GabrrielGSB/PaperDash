// Apoio: o Markdown Studio no Node, com um campo de texto, um relógio e uma página de mentira, e o marked e o KaTeX de verdade. Não é um teste.
import fs from "node:fs";
import vm from "node:vm";

const ler = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const ficha = JSON.parse(ler("js/modulos/markdown/modulo.json"));
export const CHAVE = "paperdash-markdown-documentos";
export const plain = (v) => JSON.parse(JSON.stringify(v));
export const doc = (id, title, content = "", parentId = null, extra) => ({ id, title, content, parentId, tags: [], createdAt: 1, updatedAt: 2, isPinned: false, ...extra });
export const pasta = (id, name, parentId = null) => ({ id, name, parentId });
export const estado = (docs, folders = []) => ({ docs, folders, foldersV2Applied: true, wrapV2Applied: true, wordWrap: true, formatDefaultV2Applied: true, formatBarOpen: false, viewMode: "split", activeDocId: docs[0].id });

export class El {
  constructor() {
    const classes = new Set();
    Object.assign(this, { value: "", textContent: "", innerHTML: "", dataset: {}, style: { setProperty() {} }, on: {}, selectionStart: 0, selectionEnd: 0, scrollTop: 0, scrollLeft: 0, clientHeight: 400, scrollHeight: 400 });
    this.classList = { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); return on; } };
  }
  addEventListener(type, fn) { (this.on[type] ||= []).push(fn); }
  setSelectionRange(a, b) { const n = this.value.length; this.selectionStart = Math.min(a, n); this.selectionEnd = Math.min(b, n); }
  setRangeText(text, a, b) { // como no navegador, recusa um trecho ao contrário
    if (a > b) throw Object.assign(new Error("o começo vem depois do fim"), { name: "IndexSizeError" });
    this.value = this.value.slice(0, a) + text + this.value.slice(b);
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  getAttribute() { return null; }
  closest() { return null; }
  contains() { return false; }
}
for (const name of ["focus", "blur", "select", "click", "remove", "appendChild", "setAttribute", "removeEventListener"]) El.prototype[name] = () => {};

// salvo: { projeto: estado ou texto }; memoria: um Map para reabrir com o que outro gravou; extras: o que trocar na página
export function abrirMarkdown({ salvo, memoria = new Map(), projeto = "p1", extras = {} } = {}) {
  if (salvo) memoria.set(`${CHAVE}:${projeto}`, typeof salvo === "string" ? salvo : JSON.stringify(salvo));
  const campos = new Map(), avisos = [], naPagina = {}, naJanela = {}, baixados = [], timers = [], agora = { projeto, espaco: Infinity, ms: Date.now() };
  const el = (id) => { if (/panel$|-ctx$|dock$/.test(id)) return null; if (!campos.has(id)) campos.set(id, new El()); return campos.get(id); };
  class Dia extends Date { constructor(...args) { super(...(args.length ? args : [agora.ms])); } static now() { return agora.ms; } }
  const ctx = vm.createContext({
    console: { ...console, warn() {}, error() {} }, Date: Dia, Blob, TextEncoder, atob, btoa, innerWidth: 1200, innerHeight: 800, navigator: {}, requestAnimationFrame: (fn) => fn(), setInterval: () => 0,
    setTimeout: (fn, ms = 0) => timers.push({ fn, at: agora.ms + ms }), clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; },
    showToast: (text, kind) => avisos.push([text, kind]), openModal() {}, closeModal() {}, URL: { createObjectURL: (blob) => { baixados.push(blob); return "blob:x"; }, revokeObjectURL() {} },
    localStorage: {
      getItem: (k) => memoria.get(k) ?? null, removeItem: (k) => memoria.delete(k),
      setItem(k, v) { if (String(v).length > agora.espaco) throw Object.assign(new Error("sem espaço"), { name: "QuotaExceededError" }); memoria.set(k, String(v)); }
    },
    projectKey: (base, id = agora.projeto) => `${base}:${id}`, APP: { activeTab: "markdown", currentPaper: null }, DB: { available: false }, ImageStore: { cache: new Map() },
    PDFileFx: { leave: (_, id, done) => done(), enter() {} }, FileIcons: { svg: () => "" }, DiskFolders: { safeName: (name) => name, attach() {} },
    document: { getElementById: el, body: new El(), documentElement: new El(), activeElement: null, visibilityState: "visible", createElement: () => new El(), querySelector: () => null, querySelectorAll: () => [], addEventListener: (type, fn) => (naPagina[type] ||= []).push(fn) },
    addEventListener: (type, fn) => (naJanela[type] ||= []).push(fn), removeEventListener() {}, ...extras
  });
  ctx.window = ctx.self = ctx.globalThis = ctx;
  for (const file of ["vendor/marked/marked.min.js", "vendor/katex/katex.min.js", "js/base/texto.js"]) vm.runInContext(ler(file), ctx, { filename: file });
  // A limpeza final do HTML é do DOMPurify, que precisa de um navegador: aqui, o que vale é o que o app já entrega limpo
  ctx.DOMPurify = { sanitize: (html) => html };
  let backup;
  ctx.ProjectContent = { register: (_, part) => { backup = part; } };
  for (const file of [...ficha.abertura, ...ficha.scripts]) vm.runInContext(ler(`js/modulos/markdown/${file}`), ctx, { filename: file });
  const M = ctx.MarkdownStudio, ta = el("md-studio-textarea"), montarTela = M.renderWorkspace.bind(M);
  // Montar a tela só preenche o campo com o documento aberto
  M.renderWorkspace = () => { ta.value = M.getActiveDoc()?.content || ""; };
  M.renderPreview = () => { el("md-studio-preview").innerHTML = ctx.renderMarkdownRichText(M.getActiveDoc()?.content || ""); };

  const esperar = (ms) => {
    agora.ms += ms;
    for (let next; (next = timers.filter((t) => t.fn && t.at <= agora.ms).sort((a, b) => a.at - b.at)[0]);) { const { fn } = next; next.fn = null; fn(); }
  };
  // Põe um texto no documento aberto, com o cursor ou a seleção em [a, b]
  const escrever = (text, a = text.length, b = a) => { ta.value = M.getActiveDoc().content = text; ta.setSelectionRange(a, b); };
  // Aperta uma tecla como o navegador: se o app não a segurar, ela age sobre o texto
  function tecla(key, extra = {}) {
    let segurou = false;
    M.onEditorKeyDown({ key, preventDefault() { segurou = true; }, ...extra }, ta);
    if (segurou || extra.ctrlKey) return segurou;
    const { selectionStart: a, selectionEnd: b } = ta, texto = key === "Enter" ? "\n" : key.length === 1 ? key : null;
    if (texto === null && key !== "Backspace") return false;
    const de = key === "Backspace" && a === b ? Math.max(0, a - 1) : a;
    ta.value = ta.value.slice(0, de) + (texto || "") + ta.value.slice(b);
    ta.setSelectionRange(de + (texto || "").length, de + (texto || "").length);
    M.onEditorInput(ta);
    return false;
  }
  const digitar = (text) => { for (const letra of text) tecla(letra === "\n" ? "Enter" : letra); return ta.value; };
  return {
    M, ctx, ta, el, avisos, memoria, agora, baixados, naPagina, naJanela, esperar, escrever, tecla, digitar, montarTela, backup: () => backup,
    html: (text) => ctx.renderMarkdownRichText(text), guardado: (id = agora.projeto) => JSON.parse(memoria.get(`${CHAVE}:${id}`) || "null"),
    confirmar: () => el("confirm-modal-btn").onclick(), titulos: () => plain(M.state.docs.map((d) => d.title)), relogios: () => timers.filter((t) => t.fn).length
  };
}
