// O seletor de cor: conta-gotas, cores recentes, a faixa de cores prontas e o campo de cor do navegador.
//   node tests/componentes/seletor-de-cor.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openPage } from "./pagina.mjs";

const code = readFileSync(new URL("../../js/componentes/seletor-de-cor.js", import.meta.url), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));

function open({ picked = "#AABBCC", supported = true, storage = {} } = {}) {
  const result = { value: picked };
  const extras = { AbortController, queueMicrotask };
  if (supported) extras.EyeDropper = class {
    async open() {
      if (result.value) return { sRGBHex: result.value };
      throw Object.assign(new Error("desistiu"), { name: "AbortError" });
    }
  };
  const page = openPage({ storage, extras });
  vm.createContext(page.context);
  page.context.dispatchEvent = (e) => page.send(page.win, e.type); // o aviso de que as cores mudaram
  vm.runInContext(code, page.context);
  return { ...page, C: page.context.ColorPicker, result };
}

test("as recentes guardam só o que foi capturado: 8, a mais nova primeiro, sem repetir", async () => {
  const { C, result } = open();
  for (let i = 1; i <= 9; i++) {
    result.value = `#00000${i}`;
    await C.pick();
  }
  result.value = "#000005";
  assert.equal(await C.pick(), "#000005");
  assert.deepEqual(plain(C.recent()), ["#000005", "#000009", "#000008", "#000007", "#000006", "#000004", "#000003", "#000002"]);
  result.value = null;
  assert.equal(await C.pick(), null);
  assert.equal(C.recent().length, 8);
});

test("sem a função no navegador, o botão não existe, mas as recentes guardadas aparecem", async () => {
  const { C, add, body } = open({ supported: false, storage: { "paperdash-cores-recentes": '["#123456","lixo"]' } });
  assert.equal(await C.pick(), null);
  assert.deepEqual(plain(C.recent()), ["#123456"]);
  C.open({ anchorEl: null });
  assert.equal(body.querySelector(".kb-color-dropper"), null);
  assert.equal(body.querySelector(".pd-color-recent").getAttribute("data-color"), "#123456");
  const bar = add("<div></div>");
  C.strip(bar, { onApply() {} });
  assert.equal(bar.querySelector(".pd-color-dropper-round"), null);
  assert.ok(bar.querySelector(".pd-color-recent"));
});

test("na janelinha, a cor capturada só preenche; Aplicar confirma", async () => {
  const { C, body, send, settle } = open();
  const applied = [];
  C.open({ initialHex: "#111111", onApply: (hex) => applied.push(hex) });
  send(body.querySelector(".kb-color-dropper"), "click");
  await settle();
  assert.equal(body.querySelector("[data-cp-hex]").value, "#aabbcc");
  assert.equal(body.querySelector(".pd-color-recent").getAttribute("data-color"), "#aabbcc");
  assert.deepEqual(applied, []);
  send(body.querySelector("[data-cp-apply]"), "click");
  assert.deepEqual(applied, ["#aabbcc"]);
});

test("na faixa, o conta-gotas já aplica; redesenhar não repete", async () => {
  const { C, add, send, settle } = open();
  const bar = add("<div></div>"), applied = [];
  const draw = () => C.strip(bar, { onApply: (hex) => applied.push(hex) });
  draw();
  draw();
  assert.equal(bar.querySelectorAll(".pd-color-strip").length, 2);
  assert.equal(bar.querySelectorAll(".pd-color-dropper-round").length, 1);
  send(bar.querySelector(".pd-color-dropper-round"), "click");
  await settle();
  assert.deepEqual(applied, ["#aabbcc"]);
});

test("o campo de cor do navegador passa a abrir a janelinha e avisa como antes", () => {
  const { C, add, body, send } = open();
  const input = add('<input type="color" aria-label="Cor da curva">');
  input.value = "#222222";
  const events = [];
  for (const type of ["input", "change"]) input.addEventListener(type, () => events.push(type));
  C.field(input);
  C.field(input);
  const click = send(input, "click");
  assert.equal(click.defaultPrevented, true);
  assert.equal(body.querySelector(".kb-color-title").textContent, "Cor da curva");
  body.querySelector("[data-cp-hex]").value = "#333333";
  send(body.querySelector("[data-cp-hex]"), "input");
  send(body.querySelector("[data-cp-apply]"), "click");
  assert.equal(input.value, "#333333");
  assert.deepEqual(events, ["input", "change"]);
});

const saved = '["#000003","#000002","#000001"]'; // a mais nova primeiro

test("na faixa: normais, capturadas (a mais nova por último), + e conta-gotas, sem repetir as normais", () => {
  const { C, add } = open({ storage: { "paperdash-cores-recentes": saved } });
  const bar = add('<div><button data-color="#000002"></button><button class="is-custom"></button></div>');
  // a página de mentira não tem insertBefore nem nextSibling
  bar.insertBefore = (node, ref) => { const list = bar.childNodes; node.parentElement = bar; list.splice(ref ? list.indexOf(ref) : list.length, 0, node); };
  const plus = bar.querySelector(".is-custom");
  Object.defineProperty(plus, "nextSibling", { get: () => bar.childNodes[bar.childNodes.indexOf(plus) + 1] || null });
  C.strip(bar, { onApply() {}, skip: ["#000002"] });
  const order = bar.querySelectorAll("button").map((b) => (b === plus ? "+" : b.classList.contains("pd-color-dropper-round") ? "gotas" : b.getAttribute("data-color")));
  assert.deepEqual(order, ["#000002", "#000001", "#000003", "+", "gotas"]);
});

test("segurar mostra o ×; o clique que solta não escolhe; o seguinte apaga", async () => {
  const { C, add, send, wait } = open({ storage: { "paperdash-cores-recentes": saved } });
  const bar = add("<div></div>"), applied = [];
  C.strip(bar, { onApply: (hex) => applied.push(hex) });
  const color = bar.querySelector(".pd-color-recent");
  send(color, "pointerdown");
  await wait(600);
  assert.ok(color.classList.contains("is-armed"));
  send(color, "pointerup");
  send(color, "click");
  assert.equal(C.recent().length, 3);
  send(color, "pointerdown");
  send(color, "click");
  assert.deepEqual(plain(C.captured()), ["#000002", "#000003"]);
  assert.deepEqual(applied, []);
});

test("Delete apaga; Esc desarma sem chegar ao menu de baixo", async () => {
  const { C, add, body, send, wait, win } = open({ storage: { "paperdash-cores-recentes": saved } });
  C.open({ anchorEl: add("<button></button>") });
  const first = () => body.querySelector(".pd-color-recent");
  send(first(), "pointerdown");
  await wait(600);
  let reached = false;
  win.addEventListener("keydown", () => { reached = true; }, true);
  send(first(), "keydown", { key: "Escape" });
  assert.equal(first().classList.contains("is-armed"), false);
  assert.equal(reached, false);
  send(first(), "keydown", { key: "Delete" });
  assert.deepEqual(plain(C.captured()), ["#000002", "#000003"]);
  assert.equal(body.querySelectorAll(".pd-color-recent").length, 2); // a janela se redesenhou
});
