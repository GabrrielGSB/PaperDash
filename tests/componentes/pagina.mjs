// Uma página de mentira para testar componentes sem navegador: elementos, seletores simples, eventos com captura, campos de
// texto com cursor e um relógio que só anda quando o teste manda.

const parseSelector = (text) => text.split(/,(?![^[]*\])/).map((one) => one.trim().match(/(?:\[[^\]]*\]|[^\s[])+/g).map((part) => ({
  tag: /^[a-z][\w-]*/i.exec(part)?.[0].toUpperCase(),
  id: /#((?:\\.|[\w-])+)/.exec(part.replace(/\[[^\]]*\]/g, ""))?.[1],
  classes: [...part.replace(/\[[^\]]*\]/g, "").matchAll(/\.([\w-]+)/g)].map((m) => m[1]),
  attrs: [...part.matchAll(/\[([\w-]+)(?:([$^]?)="((?:\\.|[^"\\])*)")?\]/g)].map(([, name, how, value]) => ({ name, how, value: value?.replace(/\\(.)/g, "$1") }))
})));
const fits = (el, p) => (!p.tag || el.tagName === p.tag) && (!p.id || el.id === p.id) && p.classes.every((c) => el.classList.contains(c)) &&
  p.attrs.every(({ name, how, value }) => { const has = el.getAttribute(name); return has !== null && (value === undefined || (how === "^" ? has.startsWith(value) : how === "$" ? has.endsWith(value) : has === value)); });
const matches = (el, selector) => parseSelector(selector).some((parts) => {
  if (!fits(el, parts.at(-1))) return false;
  let i = parts.length - 2;
  for (let up = el.parentElement; up && i >= 0; up = up.parentElement) if (fits(up, parts[i])) i--;
  return i < 0;
});

class Target {
  constructor() { this.on = []; }
  addEventListener(type, fn, capture = false) { this.on.push({ type, fn, capture: capture === true || !!capture?.capture }); }
  removeEventListener(type, fn, capture = false) { this.on = this.on.filter((l) => l.type !== type || l.fn !== fn || l.capture !== !!capture); }
}

export function openPage({ userAgent = "Chrome", Recognition, storage = {}, extras = {} } = {}) {
  let now = 1_000_000, serial = 0, timers = [];
  const after = (ms, fn, every = 0) => { timers.push({ id: ++serial, at: now + (ms || 0), fn, every }); return serial; };
  const drop = (id) => { timers = timers.filter((t) => t.id !== id); };

  class El extends Target {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: tag.toUpperCase(), attrs: new Map(), childNodes: [], parentElement: null, style: { setProperty() {} }, seen: true, cursor: "", at: 0, to: 0, _value: "" });
      const el = this;
      const list = () => (el.attrs.get("class") || "").split(/\s+/).filter(Boolean), save = (l) => el.attrs.set("class", l.join(" "));
      this.classList = { contains: (c) => list().includes(c), add: (...c) => save([...new Set([...list(), ...c])]), remove: (...c) => save(list().filter((x) => !c.includes(x))), toggle: (c, on = !list().includes(c)) => (on ? this.classList.add(c) : this.classList.remove(c)) };
      this.dataset = new Proxy({}, { get: (_, k) => el.getAttribute(`data-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`) ?? undefined, ownKeys: () => [...el.attrs.keys()].filter((n) => n.startsWith("data-")), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
    }
    get localName() { return this.tagName.toLowerCase(); }
    select() { this.setSelectionRange(0, this._value.length); }
    get attributes() { return [...this.attrs].map(([name, value]) => ({ name, value })); }
    getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
    setAttribute(name, value) { this.attrs.set(name, String(value)); }
    get id() { return this.getAttribute("id") || ""; }
    get title() { return this.getAttribute("title") || ""; } set title(v) { this.setAttribute("title", v); }
    get type() { return this.getAttribute("type") || (this.tagName === "INPUT" ? "text" : ""); } set type(v) { this.setAttribute("type", v); }
    get className() { return this.getAttribute("class") || ""; } set className(v) { this.setAttribute("class", v); }
    get disabled() { return this.attrs.has("disabled"); } set disabled(v) { if (v) this.attrs.set("disabled", ""); else this.attrs.delete("disabled"); }
    get hidden() { return this.attrs.has("hidden"); } set hidden(v) { if (v) this.attrs.set("hidden", ""); else this.attrs.delete("hidden"); }
    get children() { return this.childNodes.filter((n) => n instanceof El); }
    get firstElementChild() { return this.children[0] || null; }
    get textContent() { return this.childNodes.map((n) => (n instanceof El ? n.textContent : n)).join(""); }
    set textContent(v) { this.childNodes = [String(v)]; }
    get isConnected() { for (let up = this; up; up = up.parentElement) if (up === body) return true; return false; }
    getClientRects() { for (let up = this; up; up = up.parentElement) if (up.hidden || !up.seen) return []; return this.isConnected ? [1] : []; }
    getBoundingClientRect() { return { left: 100, top: 40, right: 140, bottom: 80, width: 40, height: 40 }; }
    append(...nodes) { for (const n of nodes) { if (n instanceof El) n.parentElement = this; this.childNodes.push(n); } return this; }
    appendChild(n) { this.append(n); return n; }
    remove() { if (this.parentElement) this.parentElement.childNodes = this.parentElement.childNodes.filter((n) => n !== this); this.parentElement = null; }
    contains(el) { for (let up = el; up; up = up.parentElement) if (up === this) return true; return false; }
    matches(selector) { return matches(this, selector); }
    closest(selector) { for (let up = this; up; up = up.parentElement) if (matches(up, selector)) return up; return null; }
    querySelectorAll(selector) { return this.children.flatMap((c) => [...(matches(c, selector) ? [c] : []), ...c.querySelectorAll(selector)]); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    set innerHTML(html) { this.childNodes = []; parse(html, this); }
    // campo de texto
    get value() { return this._value; } set value(v) { this._value = String(v); this.at = this.to = this._value.length; }
    get selectionStart() { return this.at; } get selectionEnd() { return this.to; }
    setSelectionRange(a, b) { this.at = a; this.to = b; }
    setRangeText(text, a, b) { this._value = this._value.slice(0, a) + text + this._value.slice(b); this.at = this.to = a + text.length; }
    focus() { if (doc.activeElement === this) return; doc.activeElement = this; send(this, "focusin"); }
    scrollIntoView() {}
    dispatchEvent(e) { return fire(this, e); }
  }

  function parse(html, root) {
    let at = root;
    for (const [, close, tag, attrs, self, text] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w-:]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g)) {
      const plain = (t) => t.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
      if (text !== undefined) { if (text.trim()) { at.childNodes.push(plain(text)); if (at.tagName === "TEXTAREA") at.value = plain(text); } continue; }
      if (close) { at = at.parentElement; continue; }
      const el = new El(tag);
      for (const [, name, value = ""] of attrs.matchAll(/([\w-:]+)(?:="([^"]*)")?/g)) el.setAttribute(name, plain(value));
      at.append(el);
      if (!self && !["input", "br", "hr"].includes(tag)) at = el;
    }
  }

  // O que está sob o mouse: o teste diz (page.under), e o padrão é nada além da página
  let under = null;
  const doc = new Target(), win = new Target(), body = new El("body");
  class Ev { constructor(type, init = {}) { Object.assign(this, { type, isTrusted: false, detail: 0, button: 0, clientX: 120, clientY: 60 }, init); } preventDefault() { this.defaultPrevented = true; } stopPropagation() { this.stopped = true; } stopImmediatePropagation() { this.stopped = this.halted = true; } }
  function fire(target, e) {
    e.target ??= target;
    const path = [];
    for (let up = target; up; up = up.parentElement) path.push(up);
    if (target instanceof El) path.push(doc);
    if (target !== win) path.push(win);
    for (const [nodes, capture] of [[[...path].reverse(), true], [path, false]]) for (const node of nodes) {
      if (e.stopped) return !e.defaultPrevented;
      for (const l of [...node.on]) if (l.type === e.type && l.capture === capture && !e.halted) l.fn.call(node, e);
    }
    return !e.defaultPrevented;
  }
  const send = (target, type, init = {}) => { const e = new Ev(type, { isTrusted: true, ...init }); fire(target, e); return e; };

  Object.assign(doc, {
    elementFromPoint: () => (under?.isConnected ? under : body), elementsFromPoint: () => [under?.isConnected ? under : body, body],
    body, activeElement: body, hidden: false, readyState: "complete",
    createElement: (tag) => new El(tag), querySelectorAll: (s) => body.querySelectorAll(s), querySelector: (s) => body.querySelector(s),
    getElementById: (id) => body.querySelectorAll("[id]").find((el) => el.id === id) || null,
    execCommand(name, _, text = "") {
      const el = doc.activeElement;
      if (el.value === undefined) return false;
      el.setRangeText(text, el.at, el.to);
      send(el, "input");
      return true;
    }
  });
  const saved = new Map(Object.entries(storage)), toasts = [];
  const localStorage = { getItem: (k) => (saved.has(k) ? saved.get(k) : null), setItem: (k, v) => saved.set(k, String(v)) };
  class FakeDate extends Date { static now() { return now; } }
  const context = {
    document: doc, navigator: { userAgent, onLine: true, language: "pt-BR" }, localStorage, innerWidth: 1200, innerHeight: 800, console,
    SpeechRecognition: Recognition, Date: FakeDate, CSS: { escape: (s) => s }, InputEvent: Ev, PointerEvent: Ev, MouseEvent: Ev, WheelEvent: Ev, KeyboardEvent: Ev, Event: Ev, DragEvent: Ev, DataTransfer: class {}, Element: El, Node: El,
    setTimeout: (fn, ms) => after(ms, fn), clearTimeout: drop, setInterval: (fn, ms) => after(ms, fn, ms), clearInterval: drop,
    requestAnimationFrame: (fn) => after(16, fn), cancelAnimationFrame: drop, getComputedStyle: (el) => ({ cursor: el.cursor, overflow: el.overflow || "visible", position: el.position || "static" }),
    showToast: (msg, kind) => toasts.push([msg, kind]), escapeHtml: (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;"),
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), ...extras
  };
  context.window = context;

  const settle = async () => { for (let i = 0; i < 12; i++) await null; };
  return {
    under(el) { under = el; },
    context, doc, win, body, saved, toasts, send, settle,
    add(html) { const box = new El("div"); parse(html, box); const made = box.children; for (const el of made) body.append(el); return made[0]; },
    // Passa o tempo, disparando na ordem o que estava marcado
    async wait(ms) {
      const end = now + ms;
      await settle();
      for (let next; (next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0]);) {
        now = Math.max(now, next.at);
        if (next.every) next.at = now + next.every;
        else drop(next.id);
        next.fn(now);
        await settle();
      }
      now = end;
    }
  };
}
