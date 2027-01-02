// Indicadores de sub-opções (bolinhas radialSlotDots + legenda) no menu circular do 3D Studio, igual à Lousa.
// node tests/model3d/radial-slot-dots.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const radialPath = path.resolve(here, "../../js/modulos/model3d/studio-radial.js");

function makeDom() {
  const listeners = new Map();
  const makeNode = (tag) => {
    const attrs = new Map();
    const evs = new Map();
    return {
      tag,
      id: "",
      className: "",
      innerHTML: "",
      textContent: "",
      style: {},
      dataset: {},
      children: [],
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k.startsWith("data-")) {
          const prop = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          this.dataset[prop] = String(v);
        }
      },
      getAttribute(k) { return attrs.get(k) ?? null; },
      addEventListener(type, fn) {
        if (!evs.has(type)) evs.set(type, []);
        evs.get(type).push(fn);
      },
      dispatch(type, e = {}) { (evs.get(type) || []).forEach((fn) => fn(e)); },
      querySelectorAll() { return []; },
      querySelector() { return null; },
    };
  };

  const appended = [];
  const win = {
    innerWidth: 1200,
    innerHeight: 800,
    Model3DStudio: {
      closeRadial() {},
      radialInner(p) { return `<svg>${p}</svg>`; },
      swapRadialItem(menu, btn, [, label]) { btn.dataset.label = label; },
      holdShape() {},
      TOOL_VARIANTS: {
        line: {
          Shift: ["lineguide", "Linha de construção", "M0 0"],
          Control: ["linecenter", "Linha de centro", "M1 1"],
        },
        fillet: {
          Shift: ["chamfer", "Chanfro", "M2 2"],
        },
      },
    },
    radialSlotDots(spots) {
      win._lastSpots = spots;
      if (!spots.length) return "";
      return `<svg class="radial-slot-dots">${spots.map((s) => `<g data-angle="${s.angle}">${s.dots.map((d) => `<circle class="${d}"/>`).join("")}</g>`).join("")}</svg>`;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, e = {}) { (listeners.get(type) || []).forEach((fn) => fn(e)); },
  };

  const doc = {
    body: { appendChild(el) { appended.push(el); } },
    createElement(tag) {
      const el = makeNode(tag);
      let buttons = [];
      let dotGroups = [];
      const cap = makeNode("div");
      const ring = makeNode("div");
      Object.defineProperty(el, "innerHTML", {
        get() { return el._html || ""; },
        set(v) {
          el._html = v;
          buttons = [];
          const btnRe = /<button[^>]*data-item-id="([^"]+)"[^>]*data-label="([^"]*)"/g;
          let m;
          while ((m = btnRe.exec(v))) {
            const b = makeNode("button");
            b.dataset.itemId = m[1];
            b.dataset.label = m[2];
            buttons.push(b);
          }
          dotGroups = [];
          const gRe = /<g data-angle="([^"]+)">([\s\S]*?)<\/g>/g;
          while ((m = gRe.exec(v))) {
            const g = makeNode("g");
            g.dataset.angle = m[1];
            const circles = [];
            const cRe = /<circle class="([^"]*)"\/>/g;
            let cm;
            while ((cm = cRe.exec(m[2]))) {
              const c = makeNode("circle");
              c.setAttribute("class", cm[1]);
              circles.push(c);
            }
            g.querySelectorAll = (sel) => (sel === "circle" ? circles : []);
            dotGroups.push(g);
          }
        },
      });
      el.querySelectorAll = (sel) => {
        if (sel === "[data-item-id]") return buttons;
        if (sel === ":scope > .radial-slot-dots > g") return dotGroups;
        return [];
      };
      el.querySelector = (sel) => {
        if (sel === ".pdf-radial-caption") return cap;
        if (sel === ".pdf-radial-ring") return ring;
        return null;
      };
      el._cap = cap;
      el._buttons = () => buttons;
      el._dotGroups = () => dotGroups;
      return el;
    },
  };

  const code = fs.readFileSync(radialPath, "utf8");
  new Function("window", "document", "requestAnimationFrame", code)(win, doc, (fn) => fn());
  return { win, studio: win.Model3DStudio, appended };
}

test("menu circular gera bolinhas radialSlotDots, destaca variante ativa, mostra legenda e acende ao segurar Shift", () => {
  const { win, studio, appended } = makeDom();
  const items = [
    ["select", "Selecionar", "M0 0"],
    ["line", "Linha", "M1 1"],
  ];

  studio.openRadial(300, 300, items, () => {}, "lineguide", false, "sketch");
  const menu = appended.at(-1);

  assert.equal(win._lastSpots.length, 1, "apenas Linha tem variantes");
  assert.deepEqual(win._lastSpots[0].dots, ["is-active", ""], "variante ativa lineguide deve nascer com is-active");
  assert.match(menu.innerHTML, /class="radial-slot-dots"/);

  const lineBtn = menu._buttons().find((b) => b.dataset.itemId === "line");
  lineBtn.dispatch("mouseenter", {});
  assert.equal(menu._cap.textContent, "Linha · Shift: Linha de construção · Ctrl: Linha de centro");

  // Segurar Shift acende a 1ª bolinha com is-on
  win.dispatch("keydown", { key: "Shift", shiftKey: true });
  const circles = menu._dotGroups()[0].querySelectorAll("circle");
  assert.equal(circles[0].getAttribute("class"), "is-on");
  assert.equal(circles[1].getAttribute("class"), "");

  // Soltar Shift devolve is-active à 1ª bolinha
  win.dispatch("keyup", { key: "Shift", shiftKey: false });
  assert.equal(circles[0].getAttribute("class"), "is-active");
});

test("menu de peça 3D não herda TOOL_VARIANTS do esboço para fillet sem items.variants", () => {
  const { win, studio } = makeDom();
  studio.openRadial(300, 300, [["fillet", "Arredondar", "M0 0"]], () => {}, null, false, "part");
  assert.equal(win._lastSpots.length, 0);
});
