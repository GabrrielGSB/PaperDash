// Macros de voz no backup: parte própria, restauração que só acrescenta e backups antigos (voz.js + backup-config.js)
//   node tests/componentes/macros-backup.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { openPage } from "./pagina.mjs";

const source = (path) => readFileSync(new URL(`../../js/${path}`, import.meta.url), "utf8");
const FILES = ["componentes/gestos.js", "componentes/voz.js", "base/backup.js", "componentes/arquivos/backup-config.js", "componentes/arquivos/backup-preview.js"].map(source);
const CMD = "paperdash-voz-comandos", IDS = "paperdash-voz-elementos";

const step = (seletor, elemento) => ({ seletor, ...(elemento && { elemento, em: "dom" }) });
const macro = (id, frase, ...acoes) => ({ id, frases: [frase], acoes: acoes.length ? acoes : [step("#a")], ligado: true });

// Um aparelho com o que estiver em `storage`
function device({ commands, elements, storage = {} } = {}) {
  const page = openPage({
    storage: { ...(commands && { [CMD]: JSON.stringify(commands) }), ...(elements && { [IDS]: JSON.stringify(elements) }), ...storage },
    extras: {}
  });
  const { context, saved } = page;
  Object.defineProperty(context.localStorage, "length", { get: () => saved.size });
  context.localStorage.key = (i) => [...saved.keys()][i];
  Object.assign(context, {
    APP: { currentPaper: null }, DB: { available: false }, Blob, TextEncoder,
    escapeHtml: (s) => String(s), allModules: () => [{ id: "biblioteca", startup: ["backup-config.js"] }],
    leaveProjectModules: async () => {}, enterProjectModules() {}, loadBootModulesData: async () => {}, renderActiveModule() {}, showToast() {}
  });
  vm.createContext(context);
  for (const file of FILES) vm.runInContext(file, context);
  const read = (key) => JSON.parse(saved.get(key) || "null");
  return {
    saved, page,
    openCommands: () => context.PaperVoice.openCommands(),
    preview: context.BackupPreview,
    macros: () => read(CMD) || [],
    map: () => read(IDS) || {},
    backup: async (options) => JSON.parse(JSON.stringify((await context.buildPaperBackupPayload(null, { allowNoPaper: true, ...options })).payload)),
    restore: async (payload) => (await context.restoreBackupPayload(JSON.parse(JSON.stringify(payload)))).join(" | ")
  };
}

const old = (commands, elements, extra = {}) => ({
  type: "backup", app_settings: { [CMD]: JSON.stringify(commands), ...(elements && { [IDS]: JSON.stringify(elements) }), ...extra }
});

test("backup novo: os macros são um item próprio, contado em macros, e não se repetem nas configurações", async () => {
  const d = device({ commands: [macro("c1", "um"), macro("c2", "dois")], elements: { E1: { id: "n1" }, "@ultimo": { id: "n1" } }, storage: { "paperdash-voz-modo": "toque" } });
  const payload = await d.backup();
  assert.equal(payload.voice_macros.commands.length, 2);
  assert.deepEqual(Object.keys(payload.voice_macros.elements), ["E1"]);
  assert.deepEqual(payload.app_settings, { "paperdash-voz-modo": "toque" });
  const item = d.preview.inspect(payload).items.find((i) => i.key === "voice_macros");
  assert.equal(item.title, "Macros de voz");
  assert.equal(item.detail, "2 macros");
});

test("desmarcar só os macros, ou só as configurações gerais", async () => {
  const d = device({ commands: [macro("c1", "um")], storage: { "paperdash-voz-modo": "toque" } });
  const payload = await d.backup();
  const keys = Object.keys(payload);
  const semMacros = d.preview.filterPayload(payload, keys.filter((k) => k !== "voice_macros"));
  assert.equal(semMacros.voice_macros, undefined);
  assert.ok(!JSON.stringify(semMacros).includes(CMD) && !("voice_macros" in semMacros));
  const semGerais = d.preview.filterPayload(payload, keys.filter((k) => k !== "app_settings"));
  assert.equal(semGerais.app_settings, undefined);
  assert.equal(semGerais.voice_macros.commands.length, 1);
});

test("sem macros gravados, a parte não aparece", async () => {
  const d = device({ elements: { E1: { id: "n1" } }, storage: { "paperdash-voz-modo": "toque" } });
  assert.equal((await d.backup()).voice_macros, undefined);
});

test("cópia de tutorial (library: false) sai sem macros nem configurações", async () => {
  const d = device({ commands: [macro("c1", "um")], storage: { "paperdash-voz-modo": "toque" } });
  const payload = await d.backup({ library: false });
  assert.equal(payload.voice_macros, undefined);
  assert.equal(payload.app_settings, undefined);
  assert.ok(!JSON.stringify(payload).includes("paperdash-voz"));
});

test("backup antigo, com os macros em app_settings, entra em um aparelho vazio e não duplica depois", async () => {
  const d = device();
  const file = old([{ id: "c1", frases: ["um"], acao: step("#a"), ligado: true }, macro("c2", "dois", step("#b", "E1"))], { E1: { id: "n1" } });
  assert.match(await d.restore(file), /Macros de voz: 2 entraram, 0 já existiam/);
  assert.equal(d.macros().length, 2);
  assert.equal(d.map().E1.id, "n1");
  assert.match(await d.restore(file), /0 entraram, 2 já existiam/);
  assert.equal(d.macros().length, 2);
});

test("backup antigo sobre macros mais novos não apaga nenhum", async () => {
  const d = device({ commands: [macro("c1", "um"), macro("c9", "novo")] });
  await d.restore(old([macro("c1", "um")]));
  assert.deepEqual(d.macros().map((c) => c.id), ["c1", "c9"]);
});

test("mesmo id com conteúdo diferente: o atual fica e o do backup entra como cópia, uma vez só", async () => {
  const d = device({ commands: [macro("c1", "um", step("#a"))] });
  const file = old([macro("c1", "outra frase", step("#b"))]);
  assert.match(await d.restore(file), /1 entrou, 0 já existiam/);
  const [mine, copy] = d.macros();
  assert.equal(mine.acoes[0].seletor, "#a");
  assert.notEqual(copy.id, "c1");
  assert.equal(copy.ligado, true);
  await d.restore(file);
  assert.equal(d.macros().length, 2);
});

test("frase repetida com ações diferentes: o do backup entra desativado", async () => {
  const d = device({ commands: [macro("c1", "Abrir o Menu", step("#a"))] });
  assert.match(await d.restore(old([macro("c2", "abrir o menu", step("#b"))])), /1 entrou \(1 desativado por frase repetida\)/);
  assert.equal(d.macros()[0].ligado, true);
  assert.equal(d.macros()[1].ligado, false);
});

test("mesmo ID de elemento para coisas diferentes: o do backup ganha outro nome e o atual não muda", async () => {
  const d = device({ commands: [macro("c1", "um", { seletor: "#a", cria: [{ nome: "E1" }] })], elements: { E1: { id: "meu" } } });
  const file = old([macro("c2", "dois", { seletor: "#b", cria: [{ nome: "E1" }] }, { seletor: "#c", elemento: "E1", em: "dom", fim: { elemento: "E2" } })],
    { E1: { id: "dele" }, E2: { id: "outro" } });
  await d.restore(file);
  const [mine, theirs] = d.macros(), [cria, age] = theirs.acoes;
  assert.equal(mine.acoes[0].cria[0].nome, "E1");
  assert.equal(cria.cria[0].nome, "E3");
  assert.equal(age.elemento, "E3");
  assert.equal(age.fim.elemento, "E2");
  assert.equal(d.map().E1.id, "meu");
  assert.equal(d.map().E3.id, "dele");
  assert.equal(d.map().E2.id, "outro");
  await d.restore(file);
  assert.equal(d.macros().length, 2, "restaurar de novo não duplica a cópia com o nome trocado");
});

test("um ID usado aqui sem elemento ligado não recebe o elemento do backup", async () => {
  const d = device({ commands: [macro("c1", "um", step("#a", "E1"))] });
  await d.restore(old([macro("c2", "dois", step("#b", "E1"))], { E1: { id: "dele" } }));
  assert.equal(d.map().E1, undefined);
  assert.equal(d.map()[d.macros()[1].acoes[0].elemento].id, "dele");
});

test("dados ruins não travam o resto da restauração", async () => {
  const d = device({ commands: [macro("c1", "um")] });
  const settings = { "paperdash-theme": "dark" };
  await d.restore({ type: "backup", app_settings: { ...settings, [CMD]: "{isto não é json" } });
  assert.equal(d.saved.get("paperdash-theme"), "dark");
  assert.match(await d.restore({ type: "backup", voice_macros: { commands: [null, { id: "x", frases: [], acoes: [step("#a")] }, { id: "y", frases: ["y"], acoes: [] }, macro("c2", "dois")], elements: "nada" } }), /1 entrou, 0 já existiam, 3 ignorados/);
  assert.equal(d.macros().length, 2);
});

test("macros ilegíveis neste aparelho não são sobrescritos", async () => {
  const d = device({ storage: { [CMD]: "{quebrado" } });
  assert.match(await d.restore(old([macro("c2", "dois")])), /ilegíveis/);
  assert.equal(d.saved.get(CMD), "{quebrado");
});

test("ida e volta entre dois aparelhos não duplica", async () => {
  const a = device({ commands: [macro("c1", "um", step("#a", "E1"))], elements: { E1: { id: "x" } } });
  const b = device({ commands: [macro("z", "zz", step("#z", "E1"))], elements: { E1: { id: "y" } } });
  await b.restore(await a.backup());
  await a.restore(await b.backup());
  assert.deepEqual(a.macros().map((c) => [c.id, c.ligado]), [["c1", true], ["z", true]]);
});

test("um macro com campo inválido é ignorado sem impedir os outros", async () => {
  const d = device();
  const bad = [macro("b", "dois", { seletor: "#b", elemento: 5 }), macro("c", "três", { seletor: "#c", fim: { elemento: {} } })];
  assert.match(await d.restore({ type: "backup", voice_macros: { commands: [macro("a", "um"), ...bad] } }), /1 entrou, 0 já existiam, 2 ignorados/);
});

test("sem espaço, nem macros nem IDs ficam pela metade, e o resto é restaurado", async () => {
  for (const full of [CMD, IDS]) {
    const d = device({ commands: [macro("c1", "um", step("#a", "E1"))], elements: { E1: { id: "x" } } });
    const before = JSON.stringify([d.macros(), d.map()]), set = d.saved.set.bind(d.saved);
    let failed = false;
    d.saved.set = (key, value) => {
      if (key === full && !failed) { failed = true; throw Object.assign(new Error("q"), { name: "QuotaExceededError" }); }
      return set(key, value);
    };
    const message = await d.restore({ type: "backup", app_settings: { "paperdash-theme": "dark" }, voice_macros: { commands: [macro("c2", "dois", step("#b", "E9"))], elements: { E9: { id: "n" } } } });
    assert.match(message, /não couberam/);
    assert.equal(JSON.stringify([d.macros(), d.map()]), before);
    assert.equal(d.saved.get("paperdash-theme"), "dark");
  }
});

test("desligado continua desligado, e o próprio backup não muda nada", async () => {
  const d = device();
  await d.restore({ type: "backup", voice_macros: { commands: [{ ...macro("c2", "um"), ligado: false }] } });
  assert.equal(d.macros()[0].ligado, false);
  const before = JSON.stringify(d.macros());
  await d.restore(await d.backup());
  assert.equal(JSON.stringify(d.macros()), before);
});

test("ID com nome próprio ganha número, e o mesmo elemento com outro nome é reaproveitado", async () => {
  const d = device({ commands: [macro("c1", "um", step("#a", "Meu nome"), step("#b", "Cartão"))], elements: { "Meu nome": { id: "x" }, "Cartão": { id: "k" } } });
  await d.restore({ type: "backup", voice_macros: { commands: [macro("c2", "dois", step("#c", "Meu nome"), step("#d", "Outro"))], elements: { "Meu nome": { id: "y" }, Outro: { id: "z" } } } });
  assert.equal(d.macros()[1].acoes[0].elemento, "Meu nome 2");
  await d.restore({ type: "backup", voice_macros: { commands: [macro("c3", "três", step("#e", "Meu nome"))], elements: { "Meu nome": { id: "k" } } } });
  assert.equal(d.macros()[2].acoes[0].elemento, "Cartão");
});

test("o elemento em que um arraste termina acompanha o nome novo", async () => {
  const d = device({ commands: [macro("c1", "um", step("#a", "E1"))], elements: { E1: { id: "meu" } } });
  await d.restore({ type: "backup", voice_macros: { commands: [macro("c2", "dois", { ...step("#b", "E2"), fim: { elemento: "E1", x: 5 } })], elements: { E1: { id: "dele" }, E2: { id: "outro" } } } });
  const { elemento, fim } = d.macros()[1].acoes[0];
  assert.deepEqual([elemento, fim.x], ["E2", 5]);
  assert.notEqual(fim.elemento, "E1");
  assert.equal(d.map()[fim.elemento].id, "dele");
});

test("a janela de comandos aberta mostra na hora os macros restaurados", async () => {
  const d = device({ commands: [macro("c1", "primeiro")] });
  d.openCommands();
  const shown = () => d.page.body.querySelectorAll(".pd-voice-cmd").length;
  assert.equal(shown(), 1);
  await d.restore({ type: "backup", voice_macros: { commands: [macro("c2", "segundo")], elements: {} } });
  assert.equal(shown(), 2);
});
