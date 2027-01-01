// Tamanho do título do cabeçalho em Configurações > Personalização:
// mesmo ícone e sensibilidade da roda da lousa, limite dinâmico pela altura do cabeçalho e sem efeito de sumir.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

function makeEl(id, { rectH = 0, clientHeight = 0, classes = [], attrs = {}, style = {} } = {}) {
  const classSet = new Set(classes);
  const attrMap = new Map(Object.entries(attrs));
  const props = new Map();
  const children = new Map();
  const el = {
    id,
    clientHeight,
    dataset: {},
    textContent: "",
    _rectH: rectH,
    _closest: null,
    style: {
      ...style,
      setProperty(k, v) { props.set(k, v); },
      removeProperty(k) { props.delete(k); },
      getPropertyValue(k) { return props.get(k) || ""; }
    },
    classList: {
      contains(c) { return classSet.has(c); },
      toggle(c, force) {
        const on = force === undefined ? !classSet.has(c) : !!force;
        if (on) classSet.add(c); else classSet.delete(c);
        return on;
      }
    },
    getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
    setAttribute(k, v) { attrMap.set(k, String(v)); },
    removeAttribute(k) { attrMap.delete(k); },
    getBoundingClientRect() { return { height: el._rectH }; },
    closest(sel) { return el._closest?.[sel] || null; },
    querySelector(sel) { return children.get(sel) || null; },
    _children: children,
    _props: props
  };
  return el;
}

function setupEnv({ actionsH = 42.4, metaVisible = true, metaH = 16, flexDirection = "row" } = {}) {
  let now = 0;
  const store = new Map();
  const header = makeEl("app-header", { attrs: { "data-collapsed": "false" } });
  const collapsible = makeEl("header-collapsible", { clientHeight: actionsH + 24 });
  const stack = makeEl("stack", {});
  const titleEl = makeEl("header-paper-title", {});
  titleEl._closest = { ".header-title-stack": stack };
  const metaEl = makeEl("header-paper-meta", { rectH: metaH, classes: metaVisible ? [] : ["is-empty"] });
  const actionsBar = makeEl("header-actions-bar", { rectH: actionsH });
  const badgeEl = makeEl("badge", {});
  const btnEl = makeEl("header-title-size-btn", {});
  btnEl._children.set("[data-header-title-size-badge]", badgeEl);
  const resetEl = makeEl("header-title-size-reset", { classes: ["hidden"] });
  const siblingEl = makeEl("other-setting", { style: { opacity: "" } });

  const byId = new Map([
    ["app-header", header],
    ["header-collapsible", collapsible],
    ["header-paper-title", titleEl],
    ["header-paper-meta", metaEl],
    ["header-actions-bar", actionsBar],
    ["header-title-size-btn", btnEl],
    ["header-title-size-reset", resetEl],
    ["other-setting", siblingEl]
  ]);

  const computed = new Map([
    [collapsible, { paddingTop: "12px", paddingBottom: "12px", flexDirection, minHeight: "0px" }],
    [stack, { minHeight: "40px" }],
    [titleEl, { fontSize: "16px" }]
  ]);

  const ctx = vm.createContext({
    Math,
    Number,
    String,
    Object,
    Array,
    Set,
    Map,
    JSON,
    parseFloat,
    performance: { now: () => now },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    escapeHtml: (s) => String(s),
    getComputedStyle: (el) => computed.get(el) || {},
    document: {
      getElementById: (id) => byId.get(id) || null,
      querySelector: () => null,
      addEventListener: () => {}
    },
    window: {
      addEventListener: () => {}
    }
  });
  ctx.window.window = ctx.window;

  vm.runInContext(readFileSync(new URL("../../js/base/cabecalho.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(readFileSync(new URL("../../js/componentes/roda-de-ajuste.js", import.meta.url), "utf8"), ctx);

  const wheel = (deltaY, wait = 100) => {
    now += wait;
    let prevented = false, stopped = false;
    ctx.window.HeaderTitleSize.onWheel({
      deltaY,
      deltaX: 0,
      deltaMode: 0,
      ctrlKey: false,
      preventDefault() { prevented = true; },
      stopPropagation() { stopped = true; }
    });
    return { prevented, stopped };
  };

  return { ctx, H: ctx.window.HeaderTitleSize, header, actionsBar, metaEl, badgeEl, resetEl, siblingEl, store, wheel };
}

test("reaproveita o ícone de tamanho de texto da lousa na seção Personalização", () => {
  const { H } = setupEnv();
  const html = H.renderSettingsHtml();
  assert.ok(html.includes('d="M4 7V5h16v2M12 5v14m-3 0h6"'), "deve usar o mesmo path SVG do botão node-size da lousa");
  assert.ok(html.includes("onwheel=\"HeaderTitleSize.onWheel(event)\""));
  assert.ok(html.includes("data-header-title-size-badge"));
  assert.ok(!html.includes("Role a roda do mouse no ícone"), "não deve renderizar o texto auxiliar abaixo do título");
});

test("roda do mouse ajusta o tamanho em tempo real com a mesma sensibilidade e sem ocultar outros elementos", () => {
  const { H, header, badgeEl, siblingEl, store, wheel } = setupEnv({ actionsH: 42.4, metaVisible: true, metaH: 16 });
  H.init();
  assert.equal(H.getCurrentSize(), 16);

  // Movimento pequeno de touchpad ainda não dispara passo (mesmo wheelStepper da lousa)
  const small = wheel(-30, 100);
  assert.equal(small.prevented, true);
  assert.equal(small.stopped, true);
  assert.equal(H.loadSavedSize(), null);

  // Um clique da roda do mouse sobe 1px
  wheel(-100, 100);
  assert.equal(H.getCurrentSize(), 17);
  assert.equal(header.getAttribute("data-custom-title-size"), "true");
  assert.equal(header.style.getPropertyValue("--header-title-size"), "17px");
  assert.equal(badgeEl.textContent, "17px");
  assert.equal(store.get("paperdash-header-title-size"), "17");
  assert.equal(siblingEl.style.opacity, "", "não deve aplicar efeito de sumir/opacidade nos outros elementos");
});

test("limite máximo acompanha a altura vertical atual do cabeçalho e respeita o mínimo", () => {
  const { H, actionsBar, metaEl, wheel } = setupEnv({ actionsH: 42.4, metaVisible: true, metaH: 16 });
  const maxWithSubtitle = H.getMaxSize(); // floor((42.4 - 16) / 1.15) = 22
  assert.equal(maxWithSubtitle, 22);

  // Tenta subir muito além do limite
  for (let i = 0; i < 30; i++) wheel(-100, 100);
  assert.equal(H.getCurrentSize(), maxWithSubtitle);

  // Sem subtítulo, sobra mais espaço vertical no mesmo cabeçalho
  metaEl.classList.toggle("is-empty", true);
  const maxWithoutSubtitle = H.getMaxSize(); // floor(42.4 / 1.15) = 36
  assert.ok(maxWithoutSubtitle > maxWithSubtitle);

  // Com cabeçalho mais alto (ex.: cronômetro visível), o limite sobe junto
  actionsBar._rectH = 54;
  const maxTallerHeader = H.getMaxSize(); // floor(54 / 1.15) = 46
  assert.ok(maxTallerHeader > maxWithoutSubtitle);

  // Tenta descer muito abaixo do mínimo (10px)
  for (let i = 0; i < 40; i++) wheel(100, 100);
  assert.equal(H.getCurrentSize(), 10);

  // Voltar ao padrão limpa o ajuste salvo
  H.reset();
  assert.equal(H.loadSavedSize(), null);
});
