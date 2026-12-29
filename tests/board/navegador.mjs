// Abre o app em um navegador à parte (Edge ou Chrome, sem janela e com perfil temporário) para medir e conferir a Lousa.
// Não é um teste: quem mede importa `abrirNavegador`. Precisa do servidor local (py server/paperdash_server.py 8123).
//   node tests/board/navegador.mjs              tabela de tempos das lousas de teste
//   node tests/board/navegador.mjs --lento 4    o mesmo, com o processador 4 vezes mais lento
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { montar, abrirLousa } from "./carga.mjs";

const LUGARES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
];
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export async function abrirNavegador({ url = "http://localhost:8123/index.html", largura = 1280, altura = 800, dpr = 1, toque = false, escuro = false } = {}) {
  const exe = LUGARES.find((p) => fs.existsSync(p));
  if (!exe) throw new Error("Nenhum Edge ou Chrome encontrado.");
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "pd-lousa-"));
  const child = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${perfil}`, `--window-size=${largura},${altura}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-sync", "--mute-audio", "--js-flags=--expose-gc", "--enable-precise-memory-info", "about:blank"], { stdio: "ignore" });
  const porta = path.join(perfil, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(porta); i++) await esperar(100);
  const port = fs.readFileSync(porta, "utf8").split("\n")[0];
  let page = null;
  for (let i = 0; i < 50 && !page; i++) { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); if (!page) await esperar(100); }
  const ws = new WebSocket(page.webSocketDebuggerUrl), pending = new Map(), erros = [];
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error("Sem conexão com o navegador.")); });
  let seq = 0;
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data), wait = pending.get(msg.id);
    if (wait) { pending.delete(msg.id); if (msg.error) wait.reject(new Error(msg.error.message)); else wait.resolve(msg.result); }
    if (msg.method === "Runtime.exceptionThrown") erros.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") erros.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
    if (msg.method === "Inspector.targetCrashed") { for (const w of pending.values()) w.reject(new Error("A aba fechou (falta de memória?).")); pending.clear(); }
  };
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  // Roda uma função dentro da página e devolve o resultado
  const rodar = async (fn, ...args) => {
    const { result, exceptionDetails } = await cdp("Runtime.evaluate", { expression: `(${fn})(${args.map((a) => JSON.stringify(a)).join(",")})`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  await Promise.all([cdp("Page.enable"), cdp("Runtime.enable"), cdp("Inspector.enable")]);
  await cdp("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: dpr, mobile: toque });
  if (toque) await cdp("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: escuro ? "dark" : "light" }] });
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true }); // sem janela, a página acharia que está em segundo plano
  await cdp("Network.enable");
  await cdp("Network.setBypassServiceWorker", { bypass: true });
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `try { navigator.serviceWorker.register = () => new Promise(() => {}); } catch (_) {} // com ele, os módulos não escolhidos sumiriam ao recarregar
      try { localStorage.setItem("paperdash-teste", "1"); localStorage.setItem("theme", "${escuro ? "dark" : "light"}"); } catch (_) {}` });
  await cdp("Page.navigate", { url });
  for (let i = 0; ; i++) {
    const ok = await rodar(() => typeof BoardEditor !== "undefined" && !!BoardEditor.board && typeof switchTab === "function").catch(() => false);
    if (ok) break;
    if (i > 200) throw new Error("O app não abriu em 40 segundos.");
    await esperar(200);
  }
  await rodar(() => switchTab("lousa"));
  await esperar(500);
  return {
    cdp, rodar, erros, esperar,
    lento: (rate) => cdp("Emulation.setCPUThrottlingRate", { rate }),
    async foto(file) { const { data } = await cdp("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(file, Buffer.from(data, "base64")); return file; },
    mouse: (type, x, y, extra = {}) => cdp("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !extra.buttons ? "none" : "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, ...extra }),
    toque: (type, pontos) => cdp("Input.dispatchTouchEvent", { type, touchPoints: pontos.map(([x, y], id) => ({ x, y, id })) }),
    async fechar() {
      await cdp("Browser.close").catch(() => {});
      ws.close();
      await esperar(400);
      child.kill();
      for (let i = 0; i < 10; i++) { try { fs.rmSync(perfil, { recursive: true, force: true }); break; } catch (_) { await esperar(300); } }
    }
  };
}

// Põe uma lousa de teste na tela, sem gravar no banco. Lousas enormes são montadas dentro da página, para não passar pela conexão
export async function porLousa(nav, tipo, n, zoom = 1) {
  const board = montar(tipo, n, porLousa.B ||= abrirLousa().B);
  const text = JSON.stringify(board), PART = 8e6;
  await nav.rodar(() => { window.__carga = []; });
  for (let i = 0; i < text.length; i += PART) await nav.rodar((s) => { window.__carga.push(s); }, text.slice(i, i + PART));
  return nav.rodar(async (view) => {
    const B = BoardEditor, id = B.getBoardId(), board = JSON.parse(window.__carga.join(""));
    window.__carga = null;
    B.scheduleSave = (noted) => { if (!noted) B.noteAnything(); }; // avisa o diário, sem gravar no banco
    B.assetCache.set("img_carga", window.__imagem ||= (() => { const c = document.createElement("canvas"); c.width = 900; c.height = 600; const x = c.getContext("2d"); for (let i = 0; i < 4000; i++) { x.fillStyle = `hsl(${i % 360} 80% ${30 + i % 50}%)`; x.fillRect((i * 97) % 900, (i * 61) % 600, 60, 40); } return c.toDataURL("image/png"); })());
    B.clearSelection();
    B.resetHistory();
    B.board = APP.boardMemory[id] = { ...board, board_id: id, viewport: { panX: 40, panY: 40, zoom: view } };
    const t = performance.now();
    B.renderNodesAndSvg();
    B.applyViewportTransform();
    document.getElementById("board-world").getBoundingClientRect();
    const ms = performance.now() - t;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { ms, total: performance.now() - t };
  }, zoom);
}

// Chama `passo(i)` uma vez por quadro durante `ms` e devolve o ritmo: { fps, pior, p95 }
export const ritmo = (nav, passo, ms = 1500, prepara = "() => {}") => nav.rodar(`async (ms) => {
  const passo = ${passo}; await (${prepara})();
  const at = []; let i = 0; const fim = performance.now() + ms;
  await new Promise((done) => { const tick = (now) => { at.push(performance.now()); if (performance.now() > fim) return done(); passo(i++); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const d = at.slice(1).map((t, k) => t - at[k]).slice(1).sort((a, b) => a - b), sum = d.reduce((a, b) => a + b, 0);
  return d.length ? { fps: Math.round(d.length / sum * 1000), pior: Math.round(d.at(-1)), p95: Math.round(d[Math.floor(d.length * 0.95)] || d.at(-1)), quadros: d.length } : { fps: 0, pior: Math.round(at.at(-1) - at[0]) || ms, p95: 0, quadros: 0 };
}`, ms);

// Os gestos medidos. Cada um anda um passo por quadro
export const GESTOS = {
  mover: { passo: "(i) => { const v = BoardEditor.board.viewport; v.panX -= 6; v.panY -= 3; BoardEditor.applyViewportTransform(); }" },
  zoom: { passo: "(i) => { BoardEditor.zoomAtPoint(BoardEditor.board.viewport.zoom * (i % 60 < 30 ? 1.01 : 1 / 1.01), 600, 400); }" },
  arrastar: {
    prepara: `() => { const B = BoardEditor; B.setTool("select"); const n = B.board.nodes[0], p = B.worldToScreen(n.x + n.w / 2, n.y + n.h / 2), r = document.getElementById("board-viewport").getBoundingClientRect(); window.__x = r.left + p.x; window.__y = r.top + p.y;
      const el = document.querySelector('[data-node-id="' + n.id + '"]'); const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: "mouse", button: 0, buttons: 1 }); window.__ev = ev; (el || document.getElementById("board-viewport")).dispatchEvent(ev("pointerdown", window.__x, window.__y)); }`,
    passo: "(i) => { window.dispatchEvent(window.__ev('pointermove', window.__x + i * 2, window.__y + i)); }", fim: "() => { window.dispatchEvent(window.__ev('pointerup', window.__x, window.__y)); }"
  },
  borracha: {
    prepara: `() => { const B = BoardEditor; B.setTool("erase"); window.__ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: "mouse", button: 0, buttons: 1 }); document.getElementById("board-viewport").dispatchEvent(window.__ev("pointerdown", 700, 700)); }`,
    passo: "(i) => { window.dispatchEvent(window.__ev('pointermove', 300 + (i * 5) % 800, 300 + (i * 3) % 400)); }", fim: "() => { window.dispatchEvent(window.__ev('pointerup', 300, 300)); BoardEditor.setTool('select'); }"
  }
};
export async function gesto(nav, nome, ms) {
  const g = GESTOS[nome], r = await ritmo(nav, g.passo, ms, g.prepara);
  if (g.fim) await nav.rodar(g.fim);
  return r;
}

// Escreve um traço de `pontos` pontos e mede quanto a página para ao soltar a caneta
export const escrever = (nav, pontos = 60) => nav.rodar(async (n) => {
  const B = BoardEditor, vp = document.getElementById("board-viewport"), frame = () => new Promise(requestAnimationFrame);
  const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: "mouse", button: 0, buttons: 1 });
  B.setTool("draw");
  await frame(); await frame();
  let t = performance.now();
  vp.dispatchEvent(ev("pointerdown", 400, 300));
  const comeco = performance.now() - t;
  for (let i = 0; i < n; i++) { window.dispatchEvent(ev("pointermove", 400 + i * 4, 300 + Math.sin(i / 4) * 60)); if (i % 4 === 3) await frame(); }
  await frame();
  t = performance.now();
  window.dispatchEvent(ev("pointerup", 400 + n * 4, 300));
  const soltar = performance.now() - t;
  await frame(); await frame();
  const total = performance.now() - t;
  B.setTool("select");
  return { comeco: Math.round(comeco), soltar: Math.round(soltar), total: Math.round(total) };
}, pontos);

// Compara o que está na página com um desenho feito do zero. Devolve a lista de diferenças (vazia: tudo certo)
export const conferirTela = (nav) => nav.rodar(async () => {
  const B = BoardEditor, live = B._live, out = [], frame = () => new Promise(requestAnimationFrame);
  for (let i = 0; i < 200 && (i < 3 || B._cameraRaf || (B._far?.wanted && !B._far.on)); i++) await frame();
  if (B._far?.on) return B._far.wanted ? [] : ["a pintura de longe ficou na tela"]; // na visão de longe não há elementos na página
  if (B._far?.wanted) return ["a pintura de longe não ficou pronta"];
  const clean = (el) => {
    const copy = el.cloneNode(true), typed = [...el.querySelectorAll("textarea")].map((t) => t.value);
    copy.querySelectorAll("textarea").forEach((t, i) => { t.textContent = typed[i]; }); // vale o que está escrito, não o texto de quando o campo foi criado
    copy.querySelectorAll(".board-resize-handle").forEach((h) => h.remove());
    copy.querySelectorAll(".typing-rise-shell").forEach((s) => s.replaceWith(...[...s.querySelectorAll("textarea, input")]));
    copy.querySelectorAll(".typing-rise-input").forEach((t) => { t.classList.remove("typing-rise-input"); t.removeAttribute("style"); });
    copy.querySelectorAll("textarea, input").forEach((t) => { t.removeAttribute("style"); t.className = ""; });
    copy.querySelectorAll(".is-connected").forEach((p) => p.classList.remove("is-connected"));
    copy.querySelectorAll(".cpp-port-dot, canvas").forEach((d) => { d.removeAttribute("style"); if (d.tagName === "CANVAS") d.remove(); });
    return copy.innerHTML.replace(/\s+/g, " ").replace(/> </g, "><").trim();
  };
  const seen = new Set();
  const wanted = B.wantedEntries(0);
  for (const e of wanted) {
    seen.add(`${e.kind}:${e.id}`);
    const one = live[e.kind].get(e.id);
    if (!one) { out.push(`falta ${e.kind} ${e.id}`); continue; }
    if (!one.el.isConnected) out.push(`solto ${e.id}`);
    if (one.item !== e.item || e.item !== B.findItem(e.kind, e.id)) out.push(`objeto velho ${e.id}`);
    const [fresh] = B.withCppPass(() => B.makeElements([B.itemHTML(e.kind, e.item)]));
    if (clean(fresh) !== clean(one.el)) out.push(`diferente ${e.kind} ${e.id}: ${clean(one.el).slice(0, 150)} <> ${clean(fresh).slice(0, 150)}`);
    if (e.kind === "node") {
      const s = one.el.style, n = e.item, near = (a, b) => Math.abs(parseFloat(a) - b) < 0.01;
      if (!near(s.left, n.x) || !near(s.top, n.y) || !near(s.width, n.w) || !near(s.height, n.h)) out.push(`lugar ${e.id}: ${s.left} ${s.top} ${s.width} ${s.height} <> ${n.x} ${n.y} ${n.w} ${n.h}`);
      if (one.el.classList.contains("is-selected") !== B.isItemSelected("node", e.id)) out.push(`seleção ${e.id}`);
    }
    if (one.el.style.zIndex !== String(B.editingNodeId === e.id ? 1999999999 : B.depthReader()(e.kind, e.item))) out.push(`altura ${e.id}: ${one.el.style.zIndex}`);
    const box = B.getElementBox(e.kind, e.item);
    if (box && Math.abs(box.minX - e.x0) + Math.abs(box.maxY - e.y1) > 0.01) out.push(`índice ${e.id}`);
  }
  const total = document.querySelectorAll("#board-nodes > *").length + document.querySelectorAll("#board-world > .board-slices > *").length, known = live.node.size + live.arrow.size + live.stroke.size + live.cad.size;
  if (total !== known) out.push(`${total} na página, ${known} nas fichas`);
  // Ninguém à vista ficou de fora do índice
  const [x0, y0, x1, y1] = B.viewBox(0);
  for (const [kind, list] of B.elementLists()) for (const item of list) {
    const b = B.getElementBox(kind, item);
    if (b && b.minX <= x1 && b.maxX >= x0 && b.minY <= y1 && b.maxY >= y0 && !B.isHidden(item) && !seen.has(`${kind}:${item.id}`)) out.push(`fora do índice ${kind} ${item.id}`);
  }
  return out.slice(0, 12);
});

async function tabela() {
  const args = process.argv.slice(2), rate = args.includes("--lento") ? Number(args[args.indexOf("--lento") + 1]) || 4 : 1;
  const casos = [["misturada", 1000], ["misturada", 5000], ["cpp", 200], ["giz", 500]];
  const nav = await abrirNavegador({ largura: 1280, altura: 800, dpr: 2 });
  console.log(`Processador ${rate === 1 ? "normal" : `${rate} vezes mais lento`}, tela 1280 × 800 em 2x. FPS (pior quadro)`);
  try {
    for (const [tipo, n] of casos) {
      await nav.lento(rate);
      const abrir = await porLousa(nav, tipo, n), out = {};
      for (const nome of ["mover", "zoom", ...(tipo === "giz" ? [] : ["arrastar"])]) out[nome] = await gesto(nav, nome, 1200);
      const e = await escrever(nav);
      console.log(`${tipo} ${n}`.padEnd(18), `abrir ${Math.round(abrir.total)} ms`.padEnd(16), Object.entries(out).map(([k, r]) => `${k} ${r.fps} (${r.pior})`.padEnd(20)).join(""), `soltar o traço ${e.total} ms`);
    }
    if (nav.erros.length) console.log("Erros na página:", [...new Set(nav.erros)].slice(0, 5));
  } finally { await nav.fechar(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await tabela();
