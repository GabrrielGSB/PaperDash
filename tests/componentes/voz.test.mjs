// O ditado e os comandos de voz, com um reconhecedor de mentira: o texto entra uma vez só e no lugar certo, os modos param quando
// devem, e os comandos fazem os cliques gravados sem que a frase vá para o texto.
//   node tests/componentes/voz.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { openPage } from "./pagina.mjs";

const [gestures, code] = ["gestos", "voz"].map((name) => readFileSync(new URL(`../../js/componentes/${name}.js`, import.meta.url), "utf8"));
const CMD = "paperdash-voz-comandos";

function open({ commands, html = "", ...options } = {}) {
  const recs = [];
  class Recognition {
    constructor() { recs.push(this); this.results = []; }
    start() { this.on = true; }
    stop() { if (this.on) { this.on = false; this.stopped = true; } }
    abort() { this.on = false; }
  }
  Recognition.prototype.processLocally = false;
  const page = openPage({ Recognition, ...options, storage: { ...(commands ? { [CMD]: JSON.stringify(commands) } : {}), ...options.storage } });
  page.add('<header id="app-header"><button id="header-voice-btn" data-voice-btn data-header-action-id="voz"></button></header>');
  page.add('<textarea id="campo"></textarea>');
  if (html) page.add(html);
  vm.createContext(page.context);
  for (const file of [gestures, code]) vm.runInContext(file, page.context);
  const $ = (id) => page.doc.getElementById(id), field = $("campo"), mic = $("header-voice-btn");
  const api = {
    ...page, $, field, mic, recs, voice: page.context.PaperVoice, rec: () => recs.at(-1),
    // O reconhecedor devolve um resultado: provisório (o mesmo é trocado) ou final
    hear(text, isFinal = false, others = []) {
      const r = recs.at(-1), result = Object.assign([text, ...others].map((transcript) => ({ transcript })), { isFinal });
      if (r.results.length && !r.results.at(-1).isFinal) r.results.pop();
      r.results.push(result);
      r.onresult({ results: r.results });
      return page.wait(20);
    },
    say: (text, others) => api.hear(text, true, others),
    end() { const r = recs.at(-1); r.on = false; r.onend(); return page.wait(0); },
    down: (el, init) => page.send(el, "pointerdown", { pointerId: 1, pointerType: "mouse", ...init }),
    up: (el, init) => page.send(el, "pointerup", { pointerId: 1, pointerType: "mouse", ...init }),
    tap(el = mic) { api.down(el); api.up(el); },
    // Um clique da pessoa, com tempo para não virar clique duplo
    async click(el) { api.down(el); api.up(el); page.send(el, "click", { detail: 1 }); await page.wait(600); },
    key: (key, code = key, init = {}, type = "keydown") => page.send(page.doc.activeElement, type, { key, code, ...init }),
    write(text, from = text.length, to = from) { field.value = text; field.focus(); field.setSelectionRange(from, to); }
  };
  return api;
}

/* ---------- ditado ---------- */

test("o provisório anda no texto e o final entra uma vez só, com maiúscula e espaço", async () => {
  const p = open();
  p.write("");
  p.tap();
  assert.equal(p.voice.listening, true);
  await p.hear("olá");
  await p.hear("olá mundo");
  assert.equal(p.field.value, "Olá mundo");
  assert.deepEqual([p.field.at, p.field.to], [0, 9], "o provisório fica destacado");
  await p.say("olá mundo.");
  assert.equal(p.field.value, "Olá mundo. ");
  await p.hear("tudo"); await p.say("tudo bem");
  assert.equal(p.field.value, "Olá mundo. Tudo bem ");
});

test("no meio de um parágrafo, no lugar da seleção e depois de uma quebra de linha", async () => {
  const p = open();
  p.write("Um dois três", 3, 7);
  p.tap(); await p.hear("quatro"); await p.say("quatro");
  assert.equal(p.field.value, "Um quatro três");
  const q = open();
  q.write("linha sem ponto\n");
  q.tap(); await q.say("outra");
  assert.equal(q.field.value, "linha sem ponto\nOutra ");
});

test("o navegador para sem fechar a frase: nada se perde, e o contínuo recomeça", async () => {
  const p = open();
  p.write("");
  p.tap(); await p.hear("primeira parte"); await p.end();
  assert.equal(p.field.value, "Primeira parte ");
  await p.wait(250);
  assert.equal(p.recs.length, 2);
  await p.say("segunda");
  assert.equal(p.field.value, "Primeira parte segunda ");
  await p.end(); p.tap(); // para enquanto espera o reinício
  assert.equal(p.mic.classList.contains("is-listening"), false);
  await p.wait(3000);
  assert.equal(p.recs.length, 2, "não volta sozinho depois de parar");
});

test("digitar encerra na hora: fica o que foi ouvido, e um final atrasado não entra", async () => {
  const p = open();
  p.write("");
  p.tap(); await p.hear("uma frase");
  p.key("x", "KeyX");
  assert.equal(p.voice.listening, false);
  assert.deepEqual([p.field.at, p.field.to], [9, 9], "a tecla não substitui o provisório");
  p.rec().onresult({ results: [Object.assign([{ transcript: "uma frase inteira" }], { isFinal: true })] });
  assert.equal(p.field.value, "Uma frase");
});

test("mudou de campo: o ditado vai junto, sem repetir", async () => {
  const p = open({ html: '<textarea id="outro"></textarea>' });
  p.write("");
  p.tap(); await p.hear("no primeiro");
  p.$("outro").focus();
  assert.equal(p.field.value, "No primeiro");
  await p.say("no primeiro agora no segundo");
  assert.equal(p.$("outro").value, "Agora no segundo ");
  assert.equal(p.field.value, "No primeiro");
});

test("texto mudado por fora não é apagado", async () => {
  const p = open();
  p.write("abc ");
  p.tap(); await p.hear("um");
  p.field.value = "outra pessoa escreveu isto ";
  await p.say("um dois");
  assert.equal(p.field.value, "outra pessoa escreveu isto um dois ");
});

test("na faixa ou desligado, o documento só recebe o final", async () => {
  const p = open({ storage: { "paperdash-voz-interim": "bolha" } });
  p.write("Troque ISTO aqui", 7, 11);
  p.tap(); await p.hear("por aquilo");
  assert.equal(p.field.value, "Troque ISTO aqui");
  assert.equal(p.doc.querySelector(".pd-voice-said").textContent, "por aquilo");
  await p.say("por aquilo");
  assert.equal(p.field.value, "Troque por aquilo aqui");
  const q = open({ storage: { "paperdash-voz-interim": "off" } });
  q.write(""); q.tap();
  assert.equal(q.rec().interimResults, false);
});

test("modos: frase única, silêncio e segurar", async () => {
  const one = open({ storage: { "paperdash-voz-modo": "frase" } });
  one.write(""); one.tap(); await one.say("só esta");
  assert.equal(one.voice.listening, false);
  assert.equal(one.rec().continuous, false);

  const quiet = open({ storage: { "paperdash-voz-modo": "toque", "paperdash-voz-silencio": "1500" } });
  quiet.write(""); quiet.tap(); await quiet.wait(1200); await quiet.hear("oi"); await quiet.wait(1200);
  assert.equal(quiet.voice.listening, true);
  await quiet.wait(900);
  assert.equal(quiet.voice.listening, false);

  const hold = open({ storage: { "paperdash-voz-modo": "segurar" } });
  hold.write(""); hold.down(hold.mic);
  assert.equal(hold.voice.listening, true);
  await hold.wait(500); hold.up(hold.mic);
  assert.equal(hold.voice.listening, false);
  await hold.say("chegou depois de soltar");
  assert.equal(hold.field.value, "Chegou depois de soltar ");
});

test("arrastar o botão pelo menu não liga o microfone", () => {
  const p = open();
  p.write(""); p.down(p.mic); p.send(p.mic, "pointermove", { pointerId: 1, clientX: 200 }); p.up(p.mic, { clientX: 200 });
  assert.equal(p.recs.length, 0);
});

test("sem campo, sem suporte, no Opera e com erro: avisa e não finge que ouve", async () => {
  const p = open();
  p.tap(); await p.wait(400);
  assert.equal(p.recs.length, 0);
  assert.match(p.toasts[0][0], /campo de texto/);

  for (const options of [{ userAgent: "Chrome OPR/110" }, { extras: { SpeechRecognition: undefined } }]) {
    const none = open(options);
    none.write(""); none.tap(); await none.wait(400);
    assert.equal(none.voice.supported, false);
    assert.equal(none.recs.length, 0);
    assert.match(none.toasts[0][0], /não reconhece voz/);
  }
  const denied = open();
  denied.write(""); denied.tap(); denied.rec().onerror({ error: "not-allowed" }); await denied.end();
  assert.match(denied.toasts[0][0], /microfone/);
  assert.equal(denied.mic.classList.contains("is-listening"), false);
  await denied.wait(3000);
  assert.equal(denied.recs.length, 1);
});

test("no aparelho sem o idioma: passa para o serviço do navegador", async () => {
  const p = open({ storage: { "paperdash-voz-local": "1" } });
  p.write(""); p.tap();
  assert.equal(p.rec().processLocally, true);
  p.rec().onerror({ error: "service-not-allowed" }); await p.end(); await p.wait(250);
  assert.equal(p.recs.length, 2);
  assert.equal(p.rec().processLocally, false);
  assert.equal(p.voice.listening, true);
});

test("tecla para falar: atribuir, segurar, soltar, e ela não digita", async () => {
  const p = open({ html: '<div id="app-voice-options"></div>' });
  p.voice.renderSettings(p.$("app-voice-options"));
  p.voice.assignKey();
  assert.equal(p.key("F9").defaultPrevented, true);
  assert.equal(p.saved.get("paperdash-voz-tecla"), "F9");
  p.write("");
  assert.equal(p.key("F9").defaultPrevented, true);
  assert.equal(p.voice.listening, true);
  p.key("F9", "F9", { repeat: true });
  await p.hear("falando");
  p.key("F9", "F9", {}, "keyup");
  assert.equal(p.voice.listening, false);
  await p.say("falando");
  assert.equal(p.field.value, "Falando ");
  p.voice.setSetting("tecla-ativa", "0");
  assert.equal(p.key("F9").defaultPrevented, undefined, "desligada, a tecla volta a ser do app");
});

/* ---------- comandos ---------- */

const step = (id, rotulo) => ({ tipo: "click", seletor: `#${id}`, rotulo, contexto: "" });
const PANEL = '<div><button id="a">Menu</button><button id="b">Exportar</button><button id="c">Confirmar</button></div>';
function clicks(p, ...ids) {
  const log = [];
  for (const id of ids) p.$(id).addEventListener("click", () => log.push(id));
  return log;
}

test("comando: clica uma vez, a frase não entra no texto e a seleção volta", async () => {
  const p = open({ html: PANEL, commands: [{ id: "1", frases: ["Abrir o menu"], acoes: [step("a", "Menu")], ligado: true }] });
  const log = clicks(p, "a");
  p.write("Texto meu", 6, 9);
  p.tap(); await p.hear("abrir"); await p.hear("abrir o menu");
  assert.equal(p.field.value, "Texto meu", "o começo do comando aparece fora do documento");
  await p.wait(600);
  assert.deepEqual(log, ["a"]);
  await p.hear("abrir o menu"); await p.say("Abrir o menu."); await p.wait(200);
  assert.deepEqual(log, ["a"], "uma vez por frase");
  assert.equal(p.field.value, "Texto meu");
  await p.say("seu");
  assert.equal(p.field.value, "Texto seu ");
});

test("comando: aceita alternativas e acentos; no meio de um texto, desligado ou fora da tela, não clica", async () => {
  const commands = [{ id: "1", frases: ["ação"], acoes: [step("a", "Menu")] }, { id: "2", frases: ["parado"], acoes: [step("b", "Exportar")], ligado: false }, { id: "3", frases: ["sumiu"], acoes: [step("z", "Sumido")] }];
  const p = open({ html: PANEL, commands }), log = clicks(p, "a", "b");
  p.write(""); p.tap();
  await p.say("assão", ["acao"]); await p.wait(100);
  assert.deepEqual(log, ["a"]);
  await p.say("a ação foi boa"); await p.say("parado"); await p.wait(100);
  assert.deepEqual(log, ["a"]);
  assert.equal(p.field.value, "A ação foi boa parado ");
  await p.say("sumiu");
  assert.match(p.toasts.at(-1)[0], /Sumido.*não está na tela/);
});

test("comando sem campo de texto: ouve só para os comandos, e segue depois que a tela muda", async () => {
  const p = open({ html: PANEL, commands: [{ id: "1", frases: ["trocar"], acoes: [step("a", "Menu")] }] });
  p.$("a").addEventListener("click", () => p.field.remove());
  p.tap();
  assert.equal(p.voice.listening, true);
  p.field.focus(); await p.say("trocar"); await p.wait(500);
  assert.equal(p.field.isConnected, false);
  assert.equal(p.voice.listening, true);
});

test("sequência: na ordem, com espera, e o formato antigo de uma ação continua valendo", async () => {
  const p = open({ html: PANEL, commands: [{ id: "1", frases: ["exportar tudo"], acoes: [step("a", "Menu"), step("b", "Exportar"), step("c", "Confirmar")] }, { id: "2", frases: ["antigo"], acao: step("a", "Menu") }] });
  const log = clicks(p, "a", "b", "c");
  p.$("b").hidden = true;
  p.$("a").addEventListener("click", () => p.context.setTimeout(() => { p.$("b").hidden = false; }, 900)); // a tela demora a abrir
  p.write(""); p.tap(); await p.say("exportar tudo"); await p.wait(80);
  assert.deepEqual(log, ["a"]);
  await p.wait(200); await p.say("exportar tudo"); // já está rodando: não empilha
  await p.wait(2000);
  assert.deepEqual(log, ["a", "b", "c"]);
  await p.say("antigo"); await p.wait(100);
  assert.deepEqual(log, ["a", "b", "c", "a"]);
});

test("sequência: cancelar ou não achar um passo para o resto e diz qual foi", async () => {
  const commands = [{ id: "1", frases: ["vai"], acoes: [step("a", "Menu"), step("b", "Exportar"), step("c", "Confirmar")] }];
  const p = open({ html: PANEL, commands }), log = clicks(p, "a", "b", "c");
  p.write(""); p.tap(); await p.say("vai"); await p.wait(100);
  p.key("Escape"); await p.wait(3000);
  assert.deepEqual(log, ["a"]);
  assert.match(p.toasts.at(-1)[0], /passo 2/);
  assert.equal(p.voice.listening, true, "o primeiro Esc para só a sequência");

  const q = open({ html: PANEL, commands }), other = clicks(q, "a", "c");
  q.$("b").remove(); q.write(""); q.tap(); await q.say("vai"); await q.wait(4000);
  assert.deepEqual(other, ["a"]);
  assert.match(q.toasts.at(-1)[0], /passo 2.*Exportar.*não está na tela/);
});

test("sequência: espera a pergunta de confirmação ser respondida", async () => {
  const p = open({ html: PANEL, commands: [{ id: "1", frases: ["vai"], acoes: [step("a", "Menu"), step("b", "Exportar")] }] });
  p.add('<div id="confirm-modal" hidden><button id="sim">Excluir</button></div>');
  const log = clicks(p, "a", "b");
  p.$("a").addEventListener("click", () => { p.$("confirm-modal").hidden = false; });
  p.write(""); p.tap(); await p.say("vai"); await p.wait(10000);
  assert.deepEqual(log, ["a"]);
  p.$("confirm-modal").hidden = true; await p.wait(500);
  assert.deepEqual(log, ["a", "b"]);
});

/* ---------- janela de comandos ---------- */

const act = (p, what) => p.click(p.doc.querySelector(`.pd-voice-win [data-do="${what}"]`));
const guarded = (p) => JSON.parse(p.saved.get(CMD));
function phrases(p, text) { const box = p.doc.querySelector("[data-frases]"); box.value = text; p.send(box, "input"); }

test("clique duplo abre a janela; gravar um clique só, com o único botão de gravar", async () => {
  const p = open({ html: PANEL });
  p.tap(); await p.wait(100); p.tap(); await p.wait(500);
  assert.ok(p.doc.querySelector(".pd-voice-win"));
  assert.deepEqual(p.toasts, [], "sem o aviso do primeiro clique");
  await act(p, "gravar"); await p.click(p.$("a")); await act(p, "parar");
  await act(p, "salvar");
  assert.match(p.toasts.at(-1)[0], /frase/);
  await p.wait(600); phrases(p, "abrir\nAbrir!\nmostrar <menu>"); await act(p, "salvar");
  const [command] = guarded(p);
  assert.deepEqual(command.frases, ["Abrir!", "mostrar <menu>"]);
  assert.deepEqual(command.acoes.map((s) => [s.seletor, s.rotulo]), [["#a", "Menu"]]);
  assert.equal("fresh" in command, false);
});

test("gravar sequência: ordem, passos editáveis, regravar um passo e Esc", async () => {
  const p = open({ html: PANEL });
  p.voice.openCommands(); await act(p, "gravar");
  for (const id of ["a", "b", "c"]) await p.click(p.$(id));
  await p.click(p.mic); // o ícone de voz não vira passo
  await act(p, "parar");
  const names = () => p.doc.querySelectorAll(".pd-voice-steps li").map((li) => /“(.+)”/.exec(li.textContent)[1]);
  assert.deepEqual(names(), ["Menu", "Exportar", "Confirmar"]);
  await act(p, "tirar"); await p.click(p.doc.querySelectorAll('[data-do="descer"]')[0]);
  assert.deepEqual(names(), ["Confirmar", "Exportar"]);
  await act(p, "regravar"); await p.click(p.$("a"));
  assert.deepEqual(names(), ["Menu", "Exportar"]);
  await act(p, "mais"); await p.click(p.$("c")); p.key("Escape");
  assert.deepEqual(names(), ["Menu", "Exportar"], "Esc descarta só esta gravação");
  const log = clicks(p, "a", "b");
  await act(p, "testar-rascunho"); await p.wait(600);
  assert.deepEqual(log, ["a", "b"]);
  phrases(p, "exportar"); await act(p, "salvar");
  assert.equal(guarded(p)[0].acoes.length, 2);

  await act(p, "gravar"); await p.click(p.$("a")); await act(p, "parar"); phrases(p, "Exportar."); await act(p, "salvar");
  assert.match(p.toasts.at(-1)[0], /já dispara outro/);
  await act(p, "descartar");
  await act(p, "ligar"); assert.equal(guarded(p)[0].ligado, false);
  await act(p, "excluir"); assert.equal(guarded(p).length, 1); await act(p, "excluir"); assert.equal(guarded(p).length, 0);
});

test("depois de gravar: Ctrl+Enter e Shift+Enter salvam, Enter sozinho não, e Esc cancela", async () => {
  for (const mod of ["ctrlKey", "shiftKey"]) {
    const p = open({ html: PANEL });
    p.voice.openCommands(); await act(p, "gravar"); await p.click(p.$("a")); await act(p, "parar");
    const box = p.doc.querySelector("[data-frases]");
    assert.equal(p.doc.activeElement, box, "o cursor já está no campo da frase");
    assert.equal(p.key("Enter", "Enter", { [mod]: true }).defaultPrevented, true);
    assert.equal(p.saved.has(CMD), false, "sem frase, avisa e não salva");
    phrases(p, "abrir");
    assert.equal(p.key("Enter").defaultPrevented, undefined);
    p.key("Enter", "Enter", { [mod]: true });
    assert.deepEqual(guarded(p)[0].frases, ["abrir"]);
  }
  const q = open({ html: PANEL });
  q.voice.openCommands(); await act(q, "gravar"); await q.click(q.$("a")); await act(q, "parar"); phrases(q, "abrir");
  q.key("Escape", "Escape", { repeat: true });
  assert.ok(q.doc.querySelector("[data-frases]"), "segurar o Esc da gravação não descarta");
  assert.equal(q.key("Escape").defaultPrevented, true);
  assert.equal(q.doc.querySelector("[data-frases]"), null);
  assert.equal(q.saved.has(CMD), false);
  // Escrevendo em outro campo do app, as teclas são dele
  await act(q, "gravar"); await q.click(q.$("a")); await act(q, "parar"); q.write("texto");
  assert.equal(q.key("Escape").defaultPrevented, undefined);
  assert.ok(q.doc.querySelector("[data-frases]"));
});

test("excluir todos os passos: pede um segundo clique, guarda as frases e deixa gravar outros", async () => {
  const p = open({ html: PANEL });
  p.voice.openCommands(); await act(p, "gravar"); await p.click(p.$("a")); await p.click(p.$("b")); await act(p, "parar"); phrases(p, "abrir");
  const steps = () => p.doc.querySelectorAll(".pd-voice-steps li").length;
  await act(p, "limpar"); assert.equal(steps(), 2, "o primeiro clique só pergunta");
  await act(p, "limpar"); assert.equal(steps(), 0);
  assert.equal(p.doc.querySelector('[data-do="testar-rascunho"]').disabled, true);
  await act(p, "salvar"); assert.match(p.toasts.at(-1)[0], /pelo menos um passo/); assert.equal(p.saved.has(CMD), false);
  await act(p, "mais"); p.key("Escape");
  assert.ok(p.doc.querySelector("[data-frases]"), "desistir de gravar não perde as frases");
  await act(p, "mais"); await p.click(p.$("c")); await act(p, "parar"); await act(p, "salvar");
  const [command] = guarded(p);
  assert.deepEqual([command.frases, command.acoes.map((s) => s.rotulo), "cleared" in command], [["abrir"], ["Confirmar"], false]);
});

test("o limite de passos encerra a gravação", async () => {
  const p = open({ html: `${PANEL}` });
  p.voice.openCommands(); await act(p, "gravar");
  for (let i = 0; i < 45; i++) await p.click(p.$("a"));
  assert.equal(p.doc.querySelectorAll(".pd-voice-steps li").length, 40);
});

test("acha o item de novo sem id: pelos dados, pela ação ou pelo nome, e não pela posição", async () => {
  const p = open({ html: '<nav id="lista"><button data-active="true" data-nav-tab-id="lousa">x</button><button onclick="abrir(\'b\')">y</button><button>Igual</button><button>Outro</button></nav>' });
  const nav = p.$("lista"), [tab, action, , last] = nav.children;
  p.voice.openCommands(); await act(p, "gravar");
  for (const el of [tab, action, last]) await p.click(el);
  await act(p, "parar"); phrases(p, "teste"); await act(p, "salvar");
  assert.deepEqual(guarded(p)[0].acoes.map((s) => s.seletor), ['button[data-nav-tab-id="lousa"]', 'button[onclick="abrir(\'b\')"]', "#lista button"]);
  nav.childNodes.reverse();
  const log = [];
  for (const el of nav.children) el.addEventListener("click", () => log.push(el));
  await act(p, "testar"); await p.wait(1000);
  assert.deepEqual(log, [tab, action, last]);
});

test("dados guardados com defeito não quebram o ditado", async () => {
  for (const bad of ["{", "null", '[null, 3, {"frases": "x"}, {"acoes": [{}]}]']) {
    const p = open({ storage: { [CMD]: bad } });
    p.write(""); p.tap(); await p.say("oi"); p.voice.openCommands();
    assert.equal(p.field.value, "Oi ");
  }
});

test("as escolhas ficam guardadas e valem na hora", () => {
  const p = open();
  p.voice.setSetting("modo", "frase"); p.voice.setSetting("idioma", "en-US"); p.voice.setSetting("capitalizar", "0");
  assert.equal(p.saved.get("paperdash-voz-modo"), "frase");
  p.write(""); p.tap();
  assert.equal(p.rec().lang, "en-US");
  const { modo, capitalizar } = p.voice.settings();
  assert.deepEqual([modo, capitalizar], ["frase", false]);
});
