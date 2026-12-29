// O traço enquanto é feito, na Lousa e no Leitor de PDF: a previsão da ponta e o que é refeito a cada quadro.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";
import { paper, unlike } from "./papel.mjs";

const cwd = fileURLToPath(new URL("../../", import.meta.url)), read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const LiveInk = vm.runInThisContext(`${read("js/componentes/traco-ao-vivo.js")}; LiveInk`);
const move = (x, y, ahead = [], pointerType = "pen") => ({ clientX: x, clientY: y, pointerType, getPredictedEvents: () => ahead.map(([a, b]) => ({ clientX: a, clientY: b })) });
const far = (list, x, y) => (list.length ? Math.round(Math.hypot(list.at(-1).x - x, list.at(-1).y - y) * 10) / 10 : 0);

test("nenhuma tela usa o modo de baixa latência, que no tablet deixa preto tudo o que está atrás", () => {
  const files = globSync("js/**/*.js", { cwd }).filter((file) => /\bdesynchronized["']?\s*[:=]/.test(readFileSync(cwd + file, "utf8")));
  assert.deepEqual(files, []);
});

test("o brilho do laser não usa filter, que refaria um desfoque da tela inteira a cada quadro", () => {
  assert.ok(!/pdf-live-ink[^{}]*\{[^}]*filter\s*:/.test(read("css/modulos/pdf.css").replace(/\/\*[\s\S]*?\*\//g, "")));
});

test("a ponta anda um quadro à frente, mais em um risco reto, e nunca além do limite", () => {
  const go = (dx, dy, options, straight = 3) => { const track = { x: 0, y: 0, dx: 20, dy: 0, straight }; return far(LiveInk.ahead(track, move(dx, dy, [[dx * 1.5, dy * 1.5], [dx * 4, dy * 4]]), options), dx, dy); };
  assert.equal(go(20, 0), 30, "segue reto há 4 quadros: um quadro e meio");
  assert.equal(go(20, 0, {}, 1), 20, "reto por um instante, como em uma letra");
  assert.equal(go(16, 0), 16, "freando, vai virar");
  assert.equal(go(12, 16), 20, "virou: só um quadro");
  assert.equal(go(12, 16, { bold: true }), 30, "o laser arrisca também na curva");
  assert.deepEqual([go(90, 0), go(90, 0, {}, 0)], [40, 28]);
  assert.equal(go(90, 0, { max: 64, bold: true }), 64);
  assert.equal(go(3, 0), 0, "devagar, não prevê");
});

test("com o mouse, sem previsão do navegador ou com ela para trás, a ponta fica na caneta", () => {
  const track = () => ({ x: 0, y: 0 });
  assert.equal(LiveInk.ahead(track(), move(30, 0, [[45, 0]], "mouse")).length, 0);
  assert.equal(LiveInk.ahead(track(), { clientX: 30, clientY: 0, pointerType: "pen" }).length, 0);
  assert.equal(LiveInk.ahead(track(), move(30, 0, [[20, 0], [45, 0]])).length, 0);
});

test("refazer só o que mudou dá o mesmo desenho que refazer tudo, também com o brilho em camadas", () => {
  for (const layers of [LiveInk.PLAIN, [[12, 0.2], [4, 0.5], [0, 1]]]) {
    const live = paper(), fresh = paper(), look = { color: "#000", line: 3, sx: 300, sy: 240, ox: 0, oy: 0, clip: [0, 0, 300, 240], layers };
    const spot = (i) => [0.5 + Math.sin(i / 7) * 0.4, 0.5 + Math.sin(i / 5) * 0.4], st = LiveInk.stroke(look); // cruza por cima de si mesmo
    const old = LiveInk.stroke({ ...look, points: [[0.1, 0.5], [0.4, 0.52], [0.9, 0.5]] }); // um traço de antes, no mesmo lugar
    LiveInk.draw(live.ctx, old);
    for (let i = 0; i < 90; i++) {
      st.points.push(spot(i));
      st.guess = i % 3 ? [spot(i + 1.5)] : [];
      LiveInk.draw(live.ctx, st, [old, st]);
    }
    LiveInk.redraw(fresh.ctx, st, [old, st]);
    assert.equal(unlike(live.px, fresh.px), 0);
    st.guess = [];
    LiveInk.draw(live.ctx, st, [old, st]);
    fresh.px.clear();
    LiveInk.redraw(fresh.ctx, st, [old, st]);
    assert.equal(unlike(live.px, fresh.px), 0, "a previsão saiu sem deixar rastro");
    assert.ok(live.px.size > 1500);
  }
});
