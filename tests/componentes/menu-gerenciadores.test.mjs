// O menu circular em cada janela de arquivos: no item certo aparecem as opções dele, e cada uma chama a ação certa com ele.
// As opções são escolhidas no menu de verdade; as ações do gerenciador são trocadas por um registro do que foi pedido.
//   node tests/componentes/menu-gerenciadores.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirPagina } from "./menu-pagina.mjs";

const arquivo = { one: "a lousa", many: "todas as lousas" };
const globais = () => {
  const guardado = new Map();
  return {
    KanbanBoard: {}, BoardEditor: {}, BoardIndex: {}, KanbanIndex: {}, MusicPlayer: {}, APP: { currentPaper: { paper_id: "p" } }, DB: {}, ProjectContent: { register() {} }, ArchiveStore: {},
    Model3DStudio: { isPlaced: (id) => id === "posta" }, FileIcons: { svg: () => "<svg></svg>" }, projectKey: (k) => k, projectRef: () => "", readStoredList: () => [], showToast() {},
    PAPERDASH_MODULE_MANIFEST: { core: { modules: [] }, modules: [{ id: "lousa", global: "BoardEditor", files: arquivo }], extras: [] },
    LatexFiles: { escHtml: String, normalizePath: String, dirOf: () => "", baseOf: String, exFolderSvg: () => "<svg></svg>" }, LatexStudio: { insertImage() {}, setEntrypoint() {} }, loadTutorial() {}, FolderSync: { open() {} }, MarkdownStudioBase: { esc: String },
    localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) }
  };
};
const texto = (args) => args.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(", ");

// Uma cópia do objeto em que toda ação só é anotada: "remove(board:1)". `vale`: as funções que continuam as do app
function anotado(objeto, vale, pedidos, nome = "") {
  const copia = Object.create(objeto);
  for (let de = objeto; de && de !== Object.prototype && Object.getPrototypeOf(de); de = Object.getPrototypeOf(de)) for (const k of Object.keys(de)) {
    const d = Object.getOwnPropertyDescriptor(de, k);
    if (typeof d.value === "function" && !vale.includes(k) && !Object.hasOwn(copia, k)) copia[k] = function (...args) { pedidos.push(k === "render" || k === "paint" || k === "renderExplorer" ? `renomear(${texto([(this.explorer || args[0] || this).renaming])})` : `${nome}${k}(${texto(args)})`); };
  }
  return copia;
}

// Abre o menu por `abrir` e escolhe cada opção. Devolve { "Abrir": "openItem(board:1)", ... } na ordem do menu
async function opcoes({ global, arquivos, vale, chave, tipo, outros = [], preparar = () => {}, abrir }) {
  const respostas = {};
  let nomes = null;
  for (let i = 0; nomes === null || i < nomes.length; i++) {
    const p = abrirPagina({ globais: globais(), arquivos }), { ctx } = p, pedidos = [];
    for (const nome of outros) {
      const real = ctx[nome];
      ctx[nome] = new Proxy(real, { get: (alvo, k) => (k in alvo && typeof alvo[k] !== "function" ? alvo[k] : k === "isPlaced" ? alvo[k] : (...args) => { pedidos.push(`${nome}.${String(k)}(${texto(args)})`); }) });
    }
    if (chave) {
      p.a.dataset.key = chave;
      Object.assign(p.a.dataset, { kind: tipo || chave.split(":")[0], id: chave.slice(chave.indexOf(":") + 1) });
      p.a.classList.add("latex-studio-ex-tile");
    } else for (const t of [p.a, p.b]) t.remove();
    const alvo = global.split(".").reduce((o, k) => o[k], ctx), janela = anotado(alvo, [...vale, "split", "folderSvg"], pedidos);
    janela.el = p.$("#janela");
    janela.$ = (id) => (id === "grid" ? p.grade : p.caminho);
    preparar(janela, p);
    abrir(janela, p);
    assert.ok(p.menu(), "o menu abriu");
    assert.equal(p.menu().querySelector(".pd-ctx-hub-name").textContent, chave ? "Artigo.pdf" : "Aulas");
    nomes ??= p.botoes().map((b) => b.getAttribute("aria-label"));
    pedidos.length = 0;
    p.clicar(i);
    await new Promise((r) => setImmediate(r));
    respostas[nomes[i]] = pedidos.join(" + ");
  }
  return respostas;
}
const porChave = (global, file, outros) => (chave, mais) => opcoes({ global, arquivos: [file], outros, chave, vale: ["openMenu"], abrir: (j) => j.openMenu(400, 300, chave || null), ...mais });

test("Lousa e Quadro", async () => {
  for (const [menu, item, nova, dono, copiar, baixar] of [
    [porChave("BoardFiles", "modulos/lousa/board-files.js", ["BoardEditor"]), "board", "board", "Nova lousa", "BoardEditor.duplicateBoardFile(1)", "BoardEditor.exportBoardFile(1)"],
    [porChave("KanbanFiles", "modulos/quadro/kanban-file-manager.js", ["KanbanBoard"]), "quadro", "quadro", "Novo quadro", "KanbanBoard.duplicateKanbanFile(1)", "KanbanBoard.downloadKanbanFile(1)"]
  ]) {
    const k = `${item}:1`, um = await menu(k);
    assert.deepEqual(um, { Abrir: `openItem(${k})`, Renomear: `renomear(${k})`, "Criar cópia": um["Criar cópia"], "Baixar JSON": baixar, Excluir: `remove(${k})` });
    assert.ok(um["Criar cópia"].startsWith(copiar));
    assert.deepEqual(await menu("folder:9"), { Abrir: "openItem(folder:9)", Renomear: "renomear(folder:9)", Excluir: "remove(folder:9)" });
    assert.deepEqual(await menu(null), { [dono]: `create(${nova})`, "Nova pasta": "create(folder)" });
  }
});

test("Modelagem 3D: modelo, imagem na cena e fora dela, pasta e vazio", async () => {
  const menu = porChave("Model3DFiles", "modulos/model3d/files-window.js", ["Model3DStudio"]), modelo = await menu("model:1");
  assert.deepEqual(modelo, { Abrir: "openItem(model:1)", Renomear: "renomear(model:1)", Duplicar: modelo.Duplicar, Excluir: "remove(model:1)" });
  assert.ok(modelo.Duplicar.startsWith("Model3DStudio.duplicateModel(1)"));
  const imagem = (nome, acao, id) => ({ [nome]: `Model3DStudio.${acao}(${id})`, "Ver imagem": `openItem(image:${id})`, Renomear: `renomear(image:${id})`, Excluir: `remove(image:${id})` });
  assert.deepEqual(await menu("image:posta"), imagem("Ocultar da cena", "hideImage", "posta"));
  assert.deepEqual(await menu("image:fora"), imagem("Colocar na cena", "placeImage", "fora"));
  assert.deepEqual(Object.keys(await menu("folder:9")), ["Abrir", "Renomear", "Excluir"]);
  assert.deepEqual(await menu(null), { "Novo modelo": "create(model)", "Nova pasta": "create(folder)" });
});

test("Leitor de PDF e Música", async () => {
  const pdf = porChave("PdfFiles", "modulos/pdf/pdf-files.js"), musica = porChave("MusicFiles", "modulos/musica/music-files.js", ["MusicPlayer"]);
  assert.deepEqual(await pdf("file:1"), { Abrir: "openItem(file:1)", Renomear: "renomear(file:1)", Baixar: "download(1)", "Baixar com marcações": "exportMarks(1)", Excluir: "remove(file:1)" });
  assert.deepEqual(Object.keys(await pdf("folder:9")), ["Abrir", "Renomear", "Excluir"]);
  assert.deepEqual(await musica("audio:1"), { Tocar: "openItem(audio:1)", Renomear: "renomear(audio:1)", Baixar: "download(1)", Excluir: "remove(audio:1)" });
  assert.deepEqual(await musica("video:1"), { Tocar: "openItem(video:1)", Renomear: "renomear(video:1)", Excluir: "remove(video:1)" });
  assert.deepEqual(await musica("list:1"), { Abrir: "openItem(list:1)", Tocar: "MusicPlayer.playTrack(1)", Renomear: "renomear(list:1)", Excluir: "remove(list:1)" });
  assert.deepEqual(await musica("item:1"), { Tocar: "openItem(item:1)" });
  const campo = (classe) => ({ preparar: (_, p) => { const c = p.document.createElement("input"); c.setAttribute("class", classe); c.click = () => {}; p.$("#janela").append(c); } });
  const vazioPdf = await pdf(null, campo("pdf-fx-import")), vazioMusica = await musica(null, campo("music-fx-import"));
  assert.deepEqual([Object.keys(vazioPdf), vazioPdf["Nova pasta"]], [["Carregar PDFs", "Nova pasta"], "newFolder()"]);
  assert.deepEqual([Object.keys(vazioMusica), vazioMusica["Adicionar link do YouTube"], vazioMusica["Nova pasta"]], [["Importar áudios", "Adicionar link do YouTube", "Nova pasta"], "showLinkRow(true)", "newFolder()"]);
});

test("Modelos de menu: o modelo padrão não se renomeia nem se exclui", async () => {
  const menu = porChave("PDMenuModelsWin", "componentes/arquivos/modelos-de-menu.js"), modelo = await menu("model:1");
  assert.deepEqual(Object.keys(modelo), ["Ver", "Aplicar", "Renomear", "Duplicar", "Exportar", "Excluir"]);
  assert.deepEqual([modelo.Ver, modelo.Renomear, modelo.Duplicar, modelo.Exportar, modelo.Excluir], ["modelFor(1)", "renomear(model:1)", "duplicate(1)", "exportKey(model:1)", "remove(model:1)"]);
  assert.deepEqual(Object.keys(await menu("model:padrao")), ["Ver", "Aplicar", "Duplicar", "Exportar"]);
  assert.deepEqual(await menu("folder:9"), { Abrir: "enter(9)", Renomear: "renomear(folder:9)", "Exportar pasta": "exportKey(folder:9)", Excluir: "remove(folder:9)" });
});

test("Pasta do computador", async () => {
  const menu = (chave) => opcoes({ global: "DiskFolders", arquivos: ["componentes/arquivos/disk-folders.js"], chave, vale: ["openMenu"], abrir: (j, p) => { const v = { id: "lousa", panel: p.$("#janela"), toJSON: () => "v" }; j.openMenu(v, 400, 300, chave); } });
  const umArquivo = await menu("file:Aulas/a.json"), pasta = await menu("folder:Aulas");
  assert.deepEqual([umArquivo["Abrir uma cópia"], umArquivo.Renomear, umArquivo["Criar cópia"], umArquivo["Excluir do computador"]], ['openItem("v", file:Aulas/a.json)', "renomear(file:Aulas/a.json)", 'duplicate("v", Aulas/a.json)', 'remove("v", file:Aulas/a.json)']);
  assert.deepEqual(Object.keys(pasta), ["Abrir", "Renomear", "Excluir do computador"]);
  assert.deepEqual(await menu(null), { "Salvar aqui: a lousa em uso": 'save("v", false)', "Salvar aqui: todas as lousas": 'save("v", true)', "Nova pasta": 'createFolder("v")', Atualizar: 'refresh("v")' });
});

const BIBLIOTECA = "componentes/arquivos/library-explorer.js", HERDADO = ["openItemMenu", "openBgMenu", "openRound", "itemMenu", "bgMenu", "$"];
const herdeiro = (global, ...mais) => (tipo, id) => opcoes({ global, arquivos: [BIBLIOTECA, ...mais], chave: tipo && `${tipo}:${id}`, tipo, vale: HERDADO, abrir: (j) => (tipo ? j.openItemMenu(tipo, id, 400, 300) : j.openBgMenu(400, 300)) });

test("Biblioteca, Backup em pasta e Tutoriais: cada um com os itens dele", async () => {
  const biblioteca = herdeiro("LibraryExplorer"), backup = herdeiro("FolderSync", "componentes/arquivos/folder-sync.js"), tutoriais = herdeiro("PaperDashTutorials.window", "modulos/tutoriais/tutorial-library.js");
  assert.deepEqual(await biblioteca("file", "p1"), { Abrir: "openItem(file, p1)", Renomear: 'renomear({"kind":"file","id":"p1"})', Excluir: "deleteItem(file, p1)" });
  assert.deepEqual(Object.keys(await biblioteca(null)), ["Novo documento em branco", "Nova pasta", "Importar JSON…", "Abrir Tutorial", "Backup e arquivos"]);
  for (const [id, nome] of [["a.json", "Restaurar"], ["a.PDF", "Abrir no Leitor"]]) assert.deepEqual(await backup("file", id), { [nome]: `openItem(file, ${id})`, Renomear: `renomear({"kind":"file","id":"${id}"})`, Excluir: `deleteItem(file, ${id})` });
  assert.deepEqual(await backup(null), { "Nova pasta": "createFolder()", "Baixar backup (.json)": "downloadCurrent()", "Salvar documento atual aqui": "saveCurrent()", "Salvar toda a biblioteca aqui": "saveAll()", Atualizar: "refresh()" });
  assert.deepEqual(await tutoriais("file", "t.json"), { Assistir: "openItem(file, t.json)", Editar: "edit(t.json)", Renomear: 'renomear({"kind":"file","id":"t.json"})', Excluir: "deleteItem(file, t.json)" });
  assert.deepEqual(Object.keys(await tutoriais("folder", "Aulas")), ["Abrir", "Renomear", "Excluir"]);
  assert.deepEqual(await tutoriais(null), { "Novo tutorial": "createDocument()", "Nova pasta": "createFolder()", "Importar tutorial…": "importDocument()" });
});

test("LaTeX: imagem se insere, .tex pode virar o principal", async () => {
  const menu = (tipo, id) => opcoes({
    global: "LatexStudio", arquivos: ["modulos/latex/editor/latex-explorer.js"], chave: tipo && `${tipo}:${id}`, tipo, vale: ["openExplorerItemMenu", "openExplorerBgMenu", "openExplorerCtx"],
    preparar: (j, p) => { p.grade.setAttribute("id", "latex-studio-ex-grid"); p.caminho.setAttribute("id", "latex-studio-ex-crumbs"); j.explorer = {}; j.getActiveProject = () => ({ files: [{ id: "t", kind: "tex" }, { id: "i", kind: "image", path: "i.png" }, { id: "b", kind: "bib" }] }); },
    abrir: (j) => (tipo ? j.openExplorerItemMenu(tipo, id, 400, 300) : j.openExplorerBgMenu(400, 300))
  });
  assert.deepEqual(await menu("file", "t"), { Abrir: "openExplorerItem(file, t)", Renomear: 'renomear({"kind":"file","id":"t"})', "Definir como principal": "setEntrypoint(t)", Excluir: "deleteExplorerItem(file, t)" });
  const imagem = await menu("file", "i");
  assert.deepEqual(Object.keys(imagem), ["Inserir no texto", "Renomear", "Copiar \\includegraphics", "Excluir"]);
  assert.match(imagem["Inserir no texto"], /^insertImage\(.*"id":"i"/);
  assert.deepEqual(Object.keys(await menu("file", "b")), ["Abrir", "Renomear", "Excluir"]);
  const vazio = await menu(null);
  assert.deepEqual([vazio["Novo arquivo .tex"], vazio["Novo arquivo .bib"], vazio["Nova pasta"]], ["createFile(tex)", "createFile(bib)", "createFolder()"]);
});

test("Markdown: documento, pasta e vazio, com os itens do vínculo", async () => {
  const menu = (tipo, id) => opcoes({
    global: "MarkdownStudioParts", arquivos: ["modulos/markdown/markdown-explorer.js"], chave: tipo && `${tipo}:${id}`, tipo, vale: ["openExplorerItemMenu", "openExplorerBgMenu", "openExplorerCtxMenu"],
    preparar: (j, p) => { p.grade.setAttribute("id", "md-studio-ex-grid"); p.caminho.setAttribute("id", "md-studio-ex-crumbs"); j.explorer = {}; for (const k of ["createNewDoc", "createNewFolder", "triggerImport", "deleteItem"]) j[k] ||= () => {}; j.getDocById = () => ({}); j.linkMenuItems = () => [{ label: "Atualizar agora", onClick() {} }, { label: "Desvincular", onClick() {} }]; },
    abrir: (j) => (tipo ? j.openExplorerItemMenu(tipo, id, 400, 300) : j.openExplorerBgMenu(400, 300))
  });
  const doc = await menu("doc", "d"), pasta = await menu("folder", "f");
  assert.deepEqual([Object.keys(doc), doc["Abrir documento"]], [["Abrir documento", "Renomear", "Atualizar agora", "Desvincular", "Excluir"], "openExplorerItem(doc, d)"]);
  assert.deepEqual([Object.keys(pasta), pasta["Abrir pasta"]], [["Abrir pasta", "Renomear", "Excluir"], "openExplorerItem(folder, f)"]);
  assert.deepEqual(Object.keys(await menu(null)), ["Novo documento", "Nova pasta", "Importar .md…"]);
});

test("SPICE, simulações: a janela de verdade abre, exclui só a escolhida, e no vazio cria", () => {
  const abrirSpice = () => {
    const g = globais(), abertas = [];
    g.localStorage.setItem("paperdash-spice-simulacoes", JSON.stringify({ version: 1, seededTemplateIds: [], folders: [{ id: "f", name: "Filtros", parentId: null }], files: [{ id: "s1", name: "RC", parentId: null, netlist: "", schematic: { components: [], wires: [] } }, { id: "s2", name: "RL", parentId: null, netlist: "", schematic: { components: [], wires: [] } }] }));
    const p = abrirPagina({ globais: g, arquivos: ["modulos/spice/exemplos/spice-examples-explorer.js"] }), caixa = p.document.createElement("div");
    p.$("#janela").append(caixa);
    p.ctx.SpiceExamplesExplorer.mount(caixa, { onLoadExample: (s) => abertas.push(s.id), onStartNewSimulation: (pasta) => abertas.push(`nova em ${pasta}`) });
    const tile = (id) => caixa.querySelectorAll(".spice-ex-tile").find((t) => t.dataset.id === id), nomes = () => p.botoes().map((b) => b.getAttribute("aria-label"));
    const direito = (id) => p.mandar(id ? tile(id) : caixa.querySelector(".spice-ex-grid"), "contextmenu", { clientX: 400, clientY: 300 }), guardados = () => JSON.parse(g.localStorage.getItem("paperdash-spice-simulacoes")).files.map((f) => f.id);
    return { ...p, abertas, direito, nomes, guardados };
  };
  const p = abrirSpice();
  p.direito("s2");
  assert.deepEqual(p.nomes(), ["Abrir simulação", "Renomear", "Excluir"]);
  p.clicar(0);
  p.direito("s2");
  p.clicar(2);
  assert.deepEqual([p.abertas, p.guardados()], [["s2"], ["s1"]]);
  p.direito("f");
  assert.deepEqual(p.nomes(), ["Abrir pasta", "Renomear", "Excluir"]);
  p.direito(null);
  assert.deepEqual(p.nomes(), ["Nova simulação", "Nova pasta"]);
  p.clicar(0);
  assert.equal(p.abertas.at(-1), "nova em null");
});

test("SPICE, modelos: a pasta do sistema não se renomeia nem se exclui", () => {
  const p = abrirPagina({ globais: globais(), arquivos: ["modulos/spice/modelos/spice-models-explorer.js", "modulos/spice/modelos/spice-models-window.js"] }), caixa = p.document.createElement("div");
  p.$("#janela").append(caixa);
  p.ctx.SpiceModelsExplorer.mount(caixa, {});
  const tile = caixa.querySelector(".spice-ex-tile"), nomes = () => p.botoes().map((b) => [b.getAttribute("aria-label"), b.disabled]);
  p.mandar(tile, "contextmenu", { clientX: 400, clientY: 300 });
  assert.deepEqual(nomes(), [["Abrir pasta", false], ["Renomear", true], ["Excluir", true]]);
  p.mandar(caixa.querySelector(".spice-ex-grid"), "contextmenu", { clientX: 700, clientY: 500 });
  assert.deepEqual(nomes().map(([n]) => n), ["Novo arquivo de modelo", "Novo arquivo de design", "Criar subcircuito do esquema", "Nova pasta"]);
});
