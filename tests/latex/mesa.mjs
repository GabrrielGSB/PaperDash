// Apoio: o LaTeX Studio no Node, com o banco, o campo de texto, o relógio e a página de mentira, e o KaTeX de verdade. Não é um teste.
import fs from "node:fs";
import vm from "node:vm";
import { El as Base } from "../markdown/mesa.mjs";

const ler = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const ficha = JSON.parse(ler("js/modulos/latex/modulo.json"));
export const plain = (v) => JSON.parse(JSON.stringify(v));
export const PNG = "data:image/png;base64,iVBORw==";
export const arq = (id, path, content = "") => ({ id, path, content, kind: /\.bib$/.test(path) ? "bib" : /\.png$/.test(path) ? "image" : "tex", updatedAt: 1 });
export const projeto = (files, extra) => ({ id: "p", name: "Tese", entrypoint: "main.tex", activeFileId: files[0].id, openFileIds: [files[0].id], emptyFolders: [], files, createdAt: 1, updatedAt: 5, ...extra });
export const respirar = () => new Promise((resolve) => setTimeout(resolve, 20)); // o banco e a leitura de arquivos respondem depois

class El extends Base {
  setRangeText(text, a, b, mode) { super.setRangeText(text, a, b); if (mode === "end") this.setSelectionRange(a + text.length, a + text.length); }
}

// falhas: { abre, le, grava, espaco }, ligadas e desligadas durante o teste
function bancoFalso(projetos, falhas) {
  const dados = new Map(projetos.map((p) => [p.id, plain(p)]));
  const leitura = (result) => { const r = { result, error: new Error("leitura") }; queueMicrotask(() => (falhas.le ? r.onerror?.() : r.onsuccess?.())); return r; };
  const db = {
    objectStoreNames: { contains: () => true }, close() {},
    transaction() {
      const tx = { error: new Error("banco") };
      const fim = (acao) => setTimeout(() => {
        if (falhas.espaco) return tx.onabort?.(); // sem espaço, o navegador só aborta
        if (falhas.grava) return tx.onerror?.();
        acao();
        tx.oncomplete?.();
      }, 0);
      tx.objectStore = () => ({
        getAll: () => { const r = leitura([...dados.values()].map(plain)); setTimeout(() => (falhas.le ? tx.onerror?.() : tx.oncomplete?.()), 0); return r; },
        put(p) { const copia = plain(p); fim(() => dados.set(p.id, copia)); return {}; },
        delete(id) { fim(() => dados.delete(id)); return {}; }
      });
      return tx;
    }
  };
  return { dados, indexedDB: { open() { const r = { result: db, error: new Error("banco") }; queueMicrotask(() => (falhas.abre ? r.onerror?.() : r.onsuccess?.())); return r; } } };
}

// Sem `projetos`, o app já começa com um projeto feito de `files`; com eles, é preciso esperar L.ensureInit()
export function abrirLatex({ files = [arq("m", "main.tex")], projetos, falhas = {}, extra } = {}) {
  const inicial = projeto(files, extra), { dados, indexedDB } = bancoFalso(projetos || [inicial], falhas);
  const campos = new Map(), avisos = [], timers = [], baixados = [], prefs = new Map(), agora = { ms: Date.now() };
  const el = (id) => { if (!campos.has(id)) campos.set(id, new El()); return campos.get(id); };
  const ctx = vm.createContext({
    console: { ...console, warn() {} }, Blob, File, TextEncoder, TextDecoder, AbortController, atob, btoa, innerWidth: 1200, innerHeight: 800, navigator: {}, indexedDB,
    requestAnimationFrame: (fn) => fn(), setTimeout: (fn, ms = 0) => timers.push({ fn, at: agora.ms + ms }), clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; },
    fetch: async () => { throw new Error("sem rede"); }, matchMedia: () => ({ matches: false }), CSS: { escape: (s) => s }, MutationObserver: class { observe() {} disconnect() {} },
    showToast: (text, kind) => avisos.push([text, kind]), openModal() {}, closeModal() {}, URL: { createObjectURL: (blob) => { baixados.push(blob); return "blob:x"; }, revokeObjectURL() {} },
    localStorage: { getItem: (k) => prefs.get(k) ?? null, setItem: (k, v) => prefs.set(k, String(v)) }, APP: { activeTab: "latex", currentPaper: null },
    PDFileFx: { leave: (_, id, done) => done(), enter() {} }, FileIcons: { svg: () => "", typeOf: () => "" }, DiskFolders: { attach() {} },
    FileReader: class { readAsDataURL(file) { file.arrayBuffer().then((b) => { this.result = `data:${file.type};base64,${Buffer.from(b).toString("base64")}`; this.onload(); }); } },
    document: { getElementById: el, body: new El(), createElement: () => new El(), querySelectorAll: () => [], addEventListener() {}, styleSheets: [] }, addEventListener() {}
  });
  ctx.window = ctx.globalThis = ctx;
  let backup;
  ctx.ProjectContent = { register: (_, part) => { backup = part; } };
  Object.assign(ctx, { projectRef: (id) => `paper:${id || "1"}`, projectRecords: async (list) => list });
  vm.runInContext(ler("vendor/katex/katex.min.js"), ctx);
  for (const file of [...ficha.abertura, ...ficha.scripts]) vm.runInContext(ler(`js/modulos/latex/${file}`), ctx, { filename: file });
  const L = ctx.LatexStudio, ta = el("latex-studio-textarea"), montarTela = L.renderWorkspace.bind(L);
  L.renderWorkspace = async () => { await L.ensureInit(); ta.value = L.getActiveFile()?.content || ""; };
  if (!projetos) {
    Object.assign(L, { _initialized: true });
    Object.assign(L.state, { projects: [inicial], activeProjectId: "p", engine: "instant" });
    ta.value = L.getActiveFile()?.content || "";
    L.renderInstantPreview(false);
  }

  const esperar = async (ms) => {
    agora.ms += ms;
    for (let next; (next = timers.filter((t) => t.fn && t.at <= agora.ms).sort((a, b) => a.at - b.at)[0]);) { const { fn } = next; next.fn = null; fn(); }
    await respirar();
  };
  // Põe um texto no arquivo aberto, com o cursor ou a seleção em [a, b]
  const escrever = (text, a = text.length, b = a) => { ta.value = L.getActiveFile().content = text; ta.setSelectionRange(a, b); };
  // Aperta uma tecla como o navegador: se o app não a segurar, ela age sobre o texto
  const tecla = (key, extras = {}) => {
    let segurou = false;
    L.onEditorKeyDown({ key, preventDefault() { segurou = true; }, ...extras }, ta);
    const texto = key === "Enter" ? "\n" : key.length === 1 ? key : null;
    if (segurou || extras.ctrlKey || texto === null) return segurou;
    ta.setRangeText(texto, ta.selectionStart, ta.selectionEnd, "end");
    L.onEditorInput(ta);
    return false;
  };
  const digitar = (text) => { for (const letra of text) tecla(letra === "\n" ? "Enter" : letra); return ta.value; };
  // Lê um corpo de documento; `pre` é o preâmbulo e `outros`, os demais arquivos
  const folha = (corpo, { pre = "", outros = [] } = {}) => L.parseLatexProject({ entrypoint: "main.tex", files: [arq("m", "main.tex", `${pre}\\begin{document}\n${corpo}\n\\end{document}`), ...outros] });
  return {
    L, ctx, ta, el, avisos, baixados, prefs, dados, falhas, esperar, escrever, tecla, digitar, folha, montarTela, relogios: () => timers.filter((t) => t.fn).length, backup: () => backup, status: () => el("latex-studio-save-status").textContent,
    conteudos: () => Object.fromEntries(L.getActiveProject().files.map((f) => [f.path, f.content])), caminhos: () => plain(L.getActiveProject().files.map((f) => f.path)), importar: (name, data) => L.handleImportFiles([new File([data], name, { type: /png$/.test(name) ? "image/png" : "" })])
  };
}

// O HTML da folha sem os atributos de posição e com cada fórmula reduzida a ⟦código⟧
export function limpo(html) {
  let out = html.replace(/ data-lx-[a-z]+="[^"]*"/g, "").replace(/\n?<div class="page-num">1<\/div>/, "");
  for (let at; (at = out.search(/<span class="katex(?:-display)?">/)) >= 0;) {
    let depth = 0, end = at;
    for (const m of out.slice(at).matchAll(/<(\/?)span\b[^>]*>/g)) { depth += m[1] ? -1 : 1; if (!depth) { end = at + m.index + m[0].length; break; } }
    const tex = /<annotation[^>]*>([\s\S]*?)<\/annotation>/.exec(out.slice(at, end))?.[1] ?? "?";
    out = `${out.slice(0, at)}⟦${tex.replace(/\s+/g, " ").trim()}⟧${out.slice(end)}`;
  }
  return out;
}
