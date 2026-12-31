// Troca de fonte: a geral e a de cada módulo, o bloqueio, a aplicação na página, as fontes adicionadas e o backup.
//   node tests/componentes/fontes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";
import { openPage } from "./pagina.mjs";

const code = (file) => readFileSync(new URL(`../../js/componentes/${file}`, import.meta.url), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));
const fontData = (mark = "wOF2") => new TextEncoder().encode(`${mark}0123456789abcdef`).buffer;

function fakeIndexedDB() {
  const rows = new Map();
  const later = (request) => (setImmediate(() => request.onsuccess?.()), request);
  return {
    rows,
    open: () => later({ result: {
      close() {}, createObjectStore() {},
      transaction() {
        const tx = {};
        const done = (result) => (setImmediate(() => tx.oncomplete?.()), { result });
        tx.objectStore = () => ({
          get: (name) => done(rows.get(name)),
          put: (record) => (rows.set(record.name, record), done()),
          delete: (name) => (rows.delete(name), done())
        });
        return tx;
      }
    } })
  };
}

// Página de mentira com três módulos: um de várias abas, um comum e um com painel próprio
function open(storage = {}, { fetch, onLine = true, screen = false } = {}) {
  const tabs = [["estudo", "Visão Geral"], ["estudo", "Seções"], ["lousa", "Lousa"], ["pdf", "PDF"]].map(([module, label]) => ({ module, label, icon: "" }));
  const indexedDB = fakeIndexedDB();
  const installed = new Set();
  const page = openPage({ storage, extras: {
    indexedDB, APP: { activeTab: "lousa" }, TextEncoder, URL,
    getOrderedModules: () => tabs, ModuleState: { canOpen: () => true },
    allModules: () => [{ id: "lousa" }, { id: "pdf", ownPanel: true }], moduleOfTab: (id) => ({ id }),
    encodeBackupBinary: (buffer) => ({ $bin: "ArrayBuffer", data: Buffer.from(buffer).toString("base64") }),
    decodeBackupBinary: (v) => (v?.data ? new Uint8Array(Buffer.from(v.data, "base64")).buffer : v),
    queueMicrotask, FontFace: class { constructor(family) { this.family = family; } async load() {} },
    fetch
  } });
  const { context, doc } = page;
  context.navigator.onLine = onLine;
  const attrs = new Map(), style = new Map();
  doc.documentElement = {
    setAttribute: (k, v) => attrs.set(k, v), removeAttribute: (k) => attrs.delete(k),
    style: { setProperty: (k, v) => style.set(k, v), removeProperty: (k) => style.delete(k) }
  };
  doc.fonts = { add: (face) => installed.add(face.family), delete: (face) => installed.delete(face.family) };
  vm.createContext(context);
  vm.runInContext(code("fontes.js"), context);
  if (screen) vm.runInContext(code("fontes-tela.js"), context);
  return { ...page, F: context.PDFonts, attrs, style, installed, indexedDB };
}

test("sem escolha nenhuma, a página fica como sempre foi", () => {
  const { F, attrs, style } = open();
  assert.deepEqual(plain(F.state()), { app: "inter", modulos: {} });
  assert.equal(attrs.has("data-pd-font"), false);
  assert.equal(style.size, 0);
});

test("o módulo segue a geral, pode ter a própria e a geral fica bloqueada", () => {
  const { F, attrs, style, context } = open();
  assert.equal(F.setApp("serifada"), true);
  assert.match(style.get("--pd-font"), /Georgia/);

  F.setModule("lousa", "sistema");
  assert.ok(attrs.has("data-pd-font"));
  assert.match(style.get("--pd-font"), /system-ui/); // aba aberta: a Lousa
  assert.match(style.get("--pd-font-app"), /Georgia/); // cabeçalho e barra lateral
  assert.equal(F.setApp("inter"), false);
  assert.deepEqual(plain(F.modules().map((m) => [m.id, m.label, m.font])), [["estudo", "Estudo", null], ["lousa", "Lousa", "sistema"], ["pdf", "PDF", null]]);

  context.APP.activeTab = "estudo";
  F.apply();
  assert.match(style.get("--pd-font"), /Georgia/);

  const before = F.followAll();
  assert.equal(F.different().length, 0);
  assert.equal(F.setApp("inter"), true);
  F.restoreModules(before);
  assert.equal(F.effective("lousa"), "sistema");
});

test("escolher no módulo a fonte da geral é seguir a geral", () => {
  const { F } = open();
  F.setModule("lousa", "inter");
  assert.deepEqual(plain(F.state().modulos), {});
});

test("o leitor de PDF, ao lado de outra aba, fica com a fonte dele", () => {
  const { F, add, style } = open();
  const panel = add('<div id="pdf-panel"></div>');
  const own = new Map();
  panel.style.setProperty = (k, v) => own.set(k, v);
  F.setModule("pdf", "serifada");
  assert.match(own.get("--pd-font"), /Georgia/);
  assert.match(style.get("--pd-font"), /Inter/);
});

test("fonte guardada com valor estranho é ignorada", () => {
  const { F } = open({ "paperdash-fontes": JSON.stringify({ app: 'pc:x";}body{', modulos: { lousa: "qualquer" } }) });
  assert.deepEqual(plain(F.state()), { app: "inter", modulos: {} });
});

test("adicionar, usar e remover um arquivo de fonte", async () => {
  const { F, installed, indexedDB } = open();
  const file = (name, data) => ({ name, arrayBuffer: async () => data });
  await assert.rejects(F.addFile(file("texto.ttf", new TextEncoder().encode("isto não é fonte").buffer)), /não é uma fonte/);
  assert.equal(await F.addFile(file("Minha Fonte.woff2", fontData())), "Minha Fonte");
  await assert.rejects(F.addFile(file("minha fonte.ttf", fontData("OTTO"))), /já foi adicionada/);
  assert.ok(installed.has("PD Minha Fonte"));
  assert.match(F.family(), /Inter/);

  F.setApp("add:Minha Fonte");
  F.setModule("lousa", "serifada");
  F.setModule("pdf", "add:Minha Fonte");
  assert.match(F.family(), /^"PD Minha Fonte"/);
  assert.deepEqual(plain(F.usage("Minha Fonte")), ["app"]);

  await F.remove("Minha Fonte");
  assert.deepEqual(plain(F.state()), { app: "inter", modulos: { lousa: "serifada" } });
  assert.equal(installed.size, 0);
  assert.equal(indexedDB.rows.size, 0);
});

test("link: baixa uma vez; site que bloqueia e falta de rede avisam", async () => {
  const ok = open({}, { fetch: async () => ({ ok: true, arrayBuffer: async () => fontData() }) });
  assert.equal(await ok.F.addLink("https://exemplo.test/fontes/Bela%20Vista.woff2"), "Bela Vista");
  assert.equal(ok.F.added()[0].origin, "link");

  const blocked = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(open({}, { fetch: blocked }).F.addLink("https://exemplo.test/a.ttf"), /não deixou baixar/);
  await assert.rejects(open({}, { fetch: blocked, onLine: false }).F.addLink("https://exemplo.test/a.ttf"), /Sem conexão/);
  await assert.rejects(open().F.addLink("arquivo.ttf"), /https/);
});

test("as fontes adicionadas saem no backup e voltam em outro aparelho", async () => {
  const source = open();
  assert.equal(await source.F.backupData(), null);
  await source.F.addFile({ name: "Aula.otf", arrayBuffer: async () => fontData("OTTO") });
  const data = plain(await source.F.backupData());

  const target = open();
  assert.equal(await target.F.restoreBackup(data), 1);
  assert.equal(await target.F.restoreBackup(data), 0);
  assert.deepEqual(plain(target.F.added()), [{ name: "Aula", origin: "arquivo" }]);
  assert.deepEqual(new Uint8Array(target.indexedDB.rows.get("Aula").data), new Uint8Array(fontData("OTTO")));
});

test("a escolha vai nas configurações gerais do backup, e backup antigo não a apaga", async () => {
  const choice = JSON.stringify({ app: "serifada", modulos: { lousa: "sistema" } });
  const source = openApp({ local: { "paperdash-fontes": choice } });
  const { payload } = await source.ctx.buildPaperBackupPayload(null, { allowNoPaper: true });
  assert.equal(payload.app_settings["paperdash-fontes"], choice);
  assert.equal(payload.added_fonts, undefined);

  const target = openApp();
  await target.ctx.restoreBackupPayload(plain(payload));
  assert.equal(target.dump().local["paperdash-fontes"], choice);

  const old = plain(payload);
  delete old.app_settings["paperdash-fontes"];
  old.app_settings["paperdash-theme"] = "dark";
  await target.ctx.restoreBackupPayload(old);
  assert.equal(target.dump().local["paperdash-fontes"], choice);
});

test("a linha do módulo escolhe pela lista, com busca, e volta a seguir a geral", () => {
  const { F, add, body, send } = open({}, { screen: true });
  const menu = add('<div class="menu"></div>');
  const row = F.row("lousa", menu);
  assert.equal(F.row("lousa", menu), row); // redesenhar o menu não repete a linha
  assert.match(row.textContent, /Seguir a geral \(Inter\)/);

  send(row.querySelector(".pd-font-select"), "click");
  const search = body.querySelector(".pd-font-search");
  search.value = "serif";
  send(search, "input");
  const options = body.querySelectorAll(".pd-font-option");
  assert.deepEqual(options.map((o) => o.textContent), ["Serifada do sistema"]);
  send(options[0], "click");
  assert.equal(body.querySelector(".pd-font-pop"), null);
  assert.equal(F.effective("lousa"), "serifada");

  send(menu.querySelector(".pd-font-follow"), "click");
  assert.deepEqual(plain(F.state().modulos), {});
});

test("a seção das Configurações bloqueia a geral, libera para todos e desfaz", () => {
  const { F, add, send } = open({}, { screen: true });
  F.setModule("lousa", "serifada");
  const box = add('<div id="app-font-options"></div>');
  F.renderSettings(box);
  const general = () => box.querySelector(".pd-font-select");
  assert.equal(general().disabled, true);
  assert.match(box.querySelector(".pd-font-lock").textContent, /este módulo usa outra: Lousa/);

  send(box.querySelector(".pd-font-fill"), "click");
  assert.equal(general().disabled, false);
  assert.match(box.querySelector(".pd-font-done").textContent, /Todos usam a fonte do app/);

  send(box.querySelector(".pd-font-done").querySelector(".pd-font-link"), "click");
  assert.equal(F.effective("lousa"), "serifada");
  assert.equal(general().disabled, true);
});

test("Esc fecha só a lista", () => {
  const { F, add, body, send, win } = open({}, { screen: true });
  const row = F.row("pdf", add("<div></div>"));
  send(row.querySelector(".pd-font-select"), "click");
  let reached = false;
  win.addEventListener("keydown", () => { reached = true; }, true);
  send(body.querySelector(".pd-font-search"), "keydown", { key: "Escape" });
  assert.equal(body.querySelector(".pd-font-pop"), null);
  assert.equal(reached, false);
});
