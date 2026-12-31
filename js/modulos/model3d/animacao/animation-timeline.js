/* A linha do tempo do modo Animação, embaixo da cena: botões, régua, uma linha por peça e os quadros-chave. Completa o
   window.Model3DStudio; o que muda na animação está em animation.js. Durante um arraste só a tela muda: grava-se ao soltar. */
import { EASES, KEYS as JOINT, pickOf, snapTime, trackOf } from "./animation-core.js";
import { WAYS } from "./animation-tools.js";

const S = window.Model3DStudio;
const esc = (v) => escapeHtml(v);
const text = (v, casas = 2) => v.toFixed(casas).replace(".", ",");
const read = (v) => parseFloat(String(v).replace(",", "."));
const svg = (d, fill) => `<svg width="14" height="14" viewBox="0 0 24 24" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  play: svg("M7 4l13 8-13 8z", true), pause: svg("M6 4h4v16H6zM14 4h4v16h-4z", true), back: svg("M5 4h3v16H5zM20 4v16L9 12z", true), next: svg("M16 4h3v16h-3zM4 4l11 8-11 8z", true),
  translate: svg("M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"), rotate: svg("M20 12a8 8 0 1 1-2.300-5.600M20 3v5h-5"), loop: svg("M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"),
  curves: svg("M3 20C10 20 9 4 21 4M3 4v16h18"), trail: svg("M4 19c4-1 3-7 8-8s6-1 8-6M4 19h.01M12 11h.01M20 5h.01"), ghosts: svg("M4 9h9v9H4zM8 9V6h9v9h-4M12 6V3h9v9h-4"), mark: svg("M6 21V4h12l-3 4 3 4H6"), aim: svg("M12 3v5M12 16v5M3 12h5M16 12h5M12 12h.01"),
  glb: svg("M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"), add: svg("M12 5v14M5 12h14"), camera: svg("M3 7h11v10H3zM14 11l7-4v10l-7-4"), eye: svg("M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6"), hidden: svg("M3 3l18 18M10.500 5.200A10 10 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.700M6.500 6.700A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 4.500-1.100"), film: svg("M4 5h16v14H4zM8 5v14M16 5v14M4 12h16"), name: svg("M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"), copy: svg("M8 8h12v12H8zM4 16V4h12"), remove: svg("M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"), close: svg("M6 6l12 12M18 6L6 18"),
};
const button = (act, label, icon, more = "", words = "") => `<button type="button" class="m3d-btn" data-anim="${act}" title="${label}" aria-label="${label}" ${more}>${icon}${words}</button>`;
const KEYS = { position: "Posição", rotation: "Rotação", visible: "Mostrar", opacity: "Opacidade", color: "Cor" };
const READY = [["joints", "Movimento das juntas"], ["swing", "Abrir e fechar"], ["explode", "Desmontar e montar"], ["mount", "Montar peça a peça"], ["spin", "Volta da câmera"]];
const EXPLODE = { kind: "explode" }, CAMERA = { kind: "camera" };
const NAMES = 150, LEFT = NAMES + 12; // largura da coluna dos nomes, e onde fica o 0 s: a folga deixa o primeiro quadro inteiro
// Tamanho da área das faixas, guardado: lê-lo logo depois de mexer na tela obrigaria o navegador a refazer o layout na hora. O
// ResizeObserver, no fim, o mantém certo
let room = null;
const roomOf = (panel) => { if (room?.panel !== panel) { const scroll = panel.querySelector(".m3d-anim-scroll"); room = { panel, width: scroll.clientWidth, height: scroll.clientHeight }; } return room; };
let zoom = 1, renaming = false, dragging = false;

// Segundos entre dois riscos da régua, para os números não se encostarem
const stepFor = (scale) => [0.1, 0.2, 0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600].find((s) => s * scale >= 46) || 1200;

Object.assign(S, {
  animPanel() {
    const stage = this.root?.querySelector(".m3d-stage");
    if (!stage) return null;
    let panel = stage.querySelector(".m3d-anim");
    if (!panel) {
      panel = document.createElement("section");
      panel.className = "m3d-anim";
      panel.setAttribute("aria-label", "Linha do tempo da animação");
      panel.innerHTML = '<div class="m3d-anim-bar"></div><div class="m3d-anim-scroll"><div class="m3d-anim-body"></div></div>';
      stage.appendChild(panel);
      bind(panel);
    }
    return panel;
  },
  // Pontos por segundo: no zoom 1, a animação inteira cabe na largura
  animScale(animation) {
    const width = roomOf(this.animPanel()).width - LEFT - 24;
    return (Math.max(120, width) / animation.seconds) * zoom;
  },

  drawAnimation() {
    const stage = this.root?.querySelector(".m3d-stage"), mode = this.anim;
    stage?.classList.toggle("animating", !!mode);
    if (stage?.classList.contains("curving") !== !!mode?.curves) room = null; // o painel muda de altura
    stage?.classList.toggle("curving", !!mode?.curves);
    stage?.querySelector(".m3d-animate-btn")?.classList.toggle("on", !!mode);
    if (!mode) { stage?.querySelector(".m3d-anim")?.remove(); renaming = false; return; }
    const panel = this.animPanel(), animation = this.currentAnimation(), shown = animation || { seconds: 5, fps: 30, tracks: [] }, look = mode.pose && this.selectedLook();
    if (!panel) return;
    const kinds = new Set(shown.tracks.flatMap((t) => (t.keys || []).filter((k) => mode.picked.has(pickOf(t, k.t))).map((k) => (Array.isArray(k.ease) ? "" : k.ease))));
    panel.querySelector(".m3d-anim-bar").innerHTML = `
      ${renaming && animation ? `<input class="m3d-field" data-k="name" value="${esc(animation.name)}" aria-label="Nome da animação">`
        : `<select class="m3d-field" data-k="pick" aria-label="Animação"${animation ? "" : " disabled"}>${this.animations().map((a) => `<option value="${esc(a.id)}"${a.id === mode.id ? " selected" : ""}>${esc(a.name)}</option>`).join("") || "<option>Animação 1</option>"}</select>`}
      <select class="m3d-field m3d-anim-ready-made" data-k="preset" aria-label="Movimentos prontos" title="Põe um movimento pronto na animação aberta"><option value="">Prontos…</option>${READY.filter(([k]) => this.canPreset(k)).map(([k, words]) => `<option value="${k}">${words}</option>`).join("")}</select>
      ${button("new", "Nova animação", ICON.add)}${animation ? button("rename", "Mudar o nome", ICON.name) + button("copy", "Duplicar a animação", ICON.copy) + button("remove", "Apagar a animação", ICON.remove) : ""}
      <span class="m3d-sep"></span>
      ${button("back", "Quadro-chave anterior", ICON.back)}${button("run", "Tocar (Espaço)", ICON.play)}${button("next", "Próximo quadro-chave", ICON.next)}
      ${button("loop", "Repetir", ICON.loop, `aria-pressed="${!!shown.loop}"`)}
      <label class="m3d-anim-time"><input class="m3d-field" data-k="t" inputmode="decimal" aria-label="Instante, em segundos"> / <input class="m3d-field" data-k="seconds" inputmode="decimal" value="${text(shown.seconds)}" aria-label="Duração, em segundos"> s</label>
      <span class="m3d-sep"></span>
      ${button("translate", "Setas de mover", ICON.translate, `aria-pressed="${mode.tool === "translate"}"`)}${button("rotate", "Setas de girar", ICON.rotate, `aria-pressed="${mode.tool === "rotate"}"`)}
      ${button("record", "Gravar poses: cada movimento vira um quadro no cursor", '<i class="m3d-anim-dot"></i>', `aria-pressed="${mode.record}"`, " Gravar poses")}
      ${button("key", "Gravar um quadro no cursor (K)", '<i class="m3d-anim-gem"></i>', "", " Quadro")}
      ${mode.picked.size ? `<select class="m3d-field" data-k="ease" aria-label="Movimento até o próximo quadro" title="Movimento deste quadro até o próximo">${kinds.size === 1 && !kinds.has("") ? "" : `<option value="" selected>${kinds.size === 1 ? "Personalizada" : "Vários"}</option>`}${Object.entries(EASES).map(([k, e]) => `<option value="${k}"${kinds.size === 1 && kinds.has(k) ? " selected" : ""}>${e.label}</option>`).join("")}</select>` : ""}
      ${this.noteBar(shown)}
      ${look && !mode.note && !mode.mark ? `<span class="m3d-sep"></span>${button("visible", look.visible ? "Esconder a peça a partir daqui" : "Mostrar a peça a partir daqui", look.visible ? ICON.eye : ICON.hidden, `aria-pressed="${!look.visible}"`)}<input type="range" min="0" max="100" value="${Math.round(look.opacity * 100)}" data-k="opacity" title="Opacidade da peça" aria-label="Opacidade da peça"><input type="color" value="${look.color}" data-k="color" title="Cor da peça" aria-label="Cor da peça">` : ""}
      <span class="m3d-anim-tools">${button("mark", "Pôr um marcador no cursor (M)", ICON.mark)}${button("trail", "Rastro: o caminho das peças selecionadas", ICON.trail, `aria-pressed="${!!mode.trail}"`)}${button("ghosts", "Fantasmas: as poses antes e depois do cursor", ICON.ghosts, `aria-pressed="${!!mode.ghosts}"`)}${button("curves", "Editor de curvas", ICON.curves, `aria-pressed="${!!mode.curves}"`)}</span>
      <label class="m3d-anim-zoom" title="Zoom da linha do tempo"><input type="range" min="1" max="12" step="0.25" value="${zoom}" data-k="zoom" aria-label="Zoom da linha do tempo"></label>
      ${button("movie", "Gravar em vídeo ou GIF", ICON.film, shown.tracks.length || shown.notes ? "" : "disabled")}${button("glb", "Exportar o modelo animado (.glb), para Blender e páginas da web", ICON.glb, shown.tracks.length ? "" : "disabled")}${button("close", "Fechar o modo Animação", ICON.close)}`;
    if (typeof ColorPicker !== "undefined") ColorPicker.fields(panel.querySelector(".m3d-anim-bar")); // cor da legenda
    this.drawAnimationRows();
    if (renaming) { const input = panel.querySelector('[data-k="name"]'); if (input && document.activeElement !== input) { input.focus(); input.select(); } }
  },

  // O que está escolhido na régua ou nas legendas, para editar
  noteBar({ marks = [], notes = [] }) {
    const { anim: mode } = this, mark = marks.find((m) => m.id === mode.mark), n = notes.find((x) => x.id === mode.note), pick = (k, now, list, label) => `<select class="m3d-field" data-k="${k}" aria-label="${label}" title="${label}">${list.map(([v, words]) => `<option value="${v}"${v === now ? " selected" : ""}>${words}</option>`).join("")}</select>`;
    if (mark) return `<span class="m3d-sep"></span><input class="m3d-field" data-k="markname" value="${esc(mark.name)}" aria-label="Nome do marcador">${button("unmark", "Tirar o marcador", ICON.remove)}`;
    if (!n) return "";
    return `<span class="m3d-sep"></span><input class="m3d-field m3d-anim-words" data-k="notetext" value="${esc(n.text)}" placeholder="${n.part ? "Sem texto" : "Legenda"}" aria-label="Texto">
      ${n.part ? pick("noteway", n.way, Object.entries(WAYS).map(([k, [arrow]]) => [k, arrow]), "De que lado fica o texto") + button("aim", mode.aiming ? "Clique no ponto da peça" : "Apontar para outro ponto", ICON.aim, `aria-pressed="${!!mode.aiming}"`) : pick("noteplace", n.place || "bottom", [["bottom", "Embaixo"], ["middle", "No meio"], ["top", "Em cima"]], "Lugar da legenda")}
      ${pick("notesize", n.size || "m", [["s", "Pequena"], ["m", "Média"], ["l", "Grande"]], "Tamanho")}<input type="color" value="${n.color}" data-k="notecolor" title="Cor" aria-label="Cor">${button("unnote", "Tirar", ICON.remove)}`;
  },

  // held: a faixa em arraste no editor de curvas
  drawAnimationRows(held) {
    const mode = this.anim, panel = this.animPanel(), animation = this.currentAnimation(), shown = animation || { seconds: 5, tracks: [] };
    const scale = this.animScale(shown), last = Math.max(shown.seconds, ...shown.tracks.flatMap((t) => (t.keys || []).map((k) => k.t)), ...(shown.notes || []).map((n) => n.to), ...(shown.marks || []).map((m) => m.t)), width = Math.ceil(last * scale) + 24;
    const step = stepFor(scale), marks = Array.from({ length: Math.floor(last / step + 1e-6) + 1 }, (_, i) => i * step);
    const gem = (t, picks, label) => `<button type="button" class="m3d-anim-key${picks.every((p) => mode.picked.has(p)) ? " on" : ""}" style="left:${(t * scale).toFixed(1)}px" data-picks="${esc(picks.join(" "))}" data-t="${t}" aria-label="${esc(label)}, quadro em ${text(t)} s" title="${text(t)} s"></button>`;
    // As faixas de uma junta ficam na peça que ela move
    const groups = new Map(), joints = new Map((this.model.joints || []).map((j) => [j.id, j]));
    const label = (t) => (t.target.kind === "joint" ? `${JOINT[t.target.key]?.label || t.target.key} da junta` : KEYS[t.target.key] || esc(t.target.key));
    for (const track of shown.tracks.filter((t) => (t.target.kind === "part" || t.target.kind === "joint") && t.keys)) {
      const id = track.target.kind === "part" ? track.target.id : joints.get(track.target.id)?.child || "";
      groups.set(id, [...(groups.get(id) || []), track]);
    }
    const rows = [...groups].map(([id, tracks]) => {
      const f = this.model.features.find((x) => x.id === id), name = f?.name || (id ? "Peça apagada" : "Junta apagada"), open = !mode.closed.has(id), at = new Map();
      for (const t of tracks) for (const k of t.keys) at.set(k.t, [...(at.get(k.t) || []), pickOf(t, k.t)]);
      return `<div class="m3d-anim-row${this.selection.includes(id) ? " picked" : ""}${f ? "" : " lost"}" data-part="${esc(id)}">
          <div class="m3d-anim-name"><button type="button" data-anim="fold" aria-expanded="${open}" aria-label="${open ? "Recolher" : "Abrir"} ${esc(name)}">▸</button><button type="button" data-anim="part" title="${esc(name)}">${esc(name)}</button></div>
          <div class="m3d-anim-lane" style="width:${width}px">${[...at].map(([t, picks]) => gem(t, picks, name)).join("")}</div></div>`
        + (open ? tracks.map((t) => `<div class="m3d-anim-row sub" data-part="${esc(id)}" data-track="${esc(t.id)}"><div class="m3d-anim-name"><span>${label(t)}</span></div><div class="m3d-anim-lane" style="width:${width}px">${t.keys.map((k) => gem(k.t, [pickOf(t, k.t)], `${name}, ${label(t)}`)).join("")}</div></div>`).join("") : "");
    }).join("");
    const apart = trackOf(shown, EXPLODE), opens = apart || this.canPreset("explode");
    const explode = opens ? `<div class="m3d-anim-row explode" data-explode><div class="m3d-anim-name"><span title="Vista explodida">Explodir</span><input type="range" min="0" max="100" data-k="explode" aria-label="Quanto a vista explodida está aberta"><button type="button" data-anim="stagger" aria-pressed="${!!apart?.stagger}"${apart ? "" : " disabled"} title="Uma peça de cada vez" aria-label="Uma peça de cada vez">1·2·3</button></div>
          <div class="m3d-anim-lane" style="width:${width}px">${(apart?.keys || []).map((k) => gem(k.t, [pickOf(apart, k.t)], "Vista explodida")).join("")}</div></div>` : "";
    // Parâmetros: um valor no cursor ou uma fórmula. O que já está calculado aparece em verde
    const animated = shown.tracks.filter((t) => t.target.kind === "param"), free = this.parameters().filter((v) => !animated.some((t) => t.target.name === v.name));
    const params = animated.map((track) => {
      const { name } = track.target, known = this.parameters().some((v) => v.name === name), words = track.pieces ? track.pieces.map((p) => p.expr).join(" · ") : track.expr;
      return `<div class="m3d-anim-row param${known ? "" : " lost"}" data-param="${esc(name)}"><div class="m3d-anim-name"><span title="${esc(name)}">${esc(name)}</span><input class="m3d-field" data-k="param" value="" ${words !== undefined ? `data-words="=${esc(words)}"` : ""} ${known ? "" : "disabled"} title="Um número grava no cursor. = e uma conta com t vale para a animação toda, como =20 + 5*t. Vazio tira da animação." aria-label="Valor de ${esc(name)}"></div>
          <div class="m3d-anim-lane" style="width:${width}px"><b class="m3d-anim-ready"></b>${words !== undefined ? `<em style="width:${(shown.seconds * scale).toFixed(1)}px" title="${esc(words)}">ƒ ${esc(words)}</em>` : track.keys.map((k) => gem(k.t, [pickOf(track, k.t)], name)).join("")}</div></div>`;
    }).join("") + (free.length ? `<div class="m3d-anim-row param"><div class="m3d-anim-name"><select data-k="newparam" aria-label="Animar um parâmetro"><option value="">＋ Parâmetro…</option>${free.map((v) => `<option value="${esc(v.name)}">${esc(v.name)}</option>`).join("")}</select></div><div class="m3d-anim-lane" style="width:${width}px"></div></div>` : "");
    const seen = trackOf(shown, CAMERA), views = this.model.views || [];
    const camera = `<div class="m3d-anim-row camera" data-camera><div class="m3d-anim-name"><span>Câmera</span>${button("camera", "Gravar a vista atual no cursor", ICON.camera)}${button("through", "Ver pela câmera da animação", ICON.eye, `aria-pressed="${mode.through}"${seen ? "" : " disabled"}`)}${views.length ? `<select data-k="view" aria-label="Gravar uma vista salva no cursor" title="Gravar uma vista salva no cursor"><option value="">▾</option>${views.map((v) => `<option value="${esc(v.id)}">${esc(v.name)}</option>`).join("")}</select>` : ""}</div>
          <div class="m3d-anim-lane" style="width:${width}px">${(seen?.keys || []).map((k) => gem(k.t, [pickOf(seen, k.t)], "Câmera")).join("")}</div></div>`;
    const notes = `<div class="m3d-anim-row notes"><div class="m3d-anim-name"><span>Legendas</span>${button("note", "Nova legenda no cursor", "", "", "T")}${button("arrow", "Nova seta para a peça selecionada", "", "", "↗")}</div><div class="m3d-anim-lane" style="width:${width}px"></div></div>${(shown.notes || []).map((n) => `<div class="m3d-anim-row sub notes"><div class="m3d-anim-name"><span title="${esc(n.text)}">${n.part ? "↗ " : ""}${esc(n.text) || "Seta"}</span></div><div class="m3d-anim-lane" style="width:${width}px"><button type="button" class="m3d-anim-span${n.id === mode.note ? " on" : ""}" data-note="${esc(n.id)}" style="left:${(n.from * scale).toFixed(1)}px;width:${((n.to - n.from) * scale).toFixed(1)}px" title="${esc(n.text)}: de ${text(n.from)} a ${text(n.to)} s">${esc(n.text)}</button></div></div>`).join("")}`;
    const ready = READY.filter(([k]) => this.canPreset(k)).map(([k, words]) => `<button type="button" class="m3d-btn" data-anim="preset" data-preset="${k}">${words}</button>`).join(" ");
    const body = panel.querySelector(".m3d-anim-body");
    body.style.width = `${LEFT + width}px`;
    body.innerHTML = `<div class="m3d-anim-row ruler"><div class="m3d-anim-name"><span class="m3d-anim-note" role="status"></span></div><div class="m3d-anim-lane" style="width:${width}px">${marks.map((t) => `<span style="left:${(t * scale).toFixed(1)}px">${text(t, step < 1 ? 1 : 0)}</span>`).join("")}${(shown.marks || []).map((m) => `<button type="button" class="m3d-anim-mark${m.id === mode.mark ? " on" : ""}" data-mark="${esc(m.id)}" data-t="${m.t}" style="left:${(m.t * scale).toFixed(1)}px" title="${esc(m.name)}, ${text(m.t)} s">${esc(m.name)}</button>`).join("")}</div></div>
      ${mode.curves ? this.curvesHTML(scale, width, Math.max(60, roomOf(panel).height - 24), held) : (rows || apart || seen || animated.length ? camera + explode : "") + (rows || apart || seen || animated.length ? rows + params + notes : "") || `<p class="m3d-anim-empty">Leve o cursor a um instante, mova uma peça com as setas e aperte <b>K</b>. Com <b>Gravar poses</b> ligado, cada movimento vira um quadro sozinho.${ready ? `<span>Ou comece por um pronto: ${ready}</span>` : ""}</p>${camera}${explode}${params}${notes}`}
      <i class="m3d-anim-end" style="left:${(LEFT + shown.seconds * scale).toFixed(1)}px"></i><i class="m3d-anim-cursor"></i>`;
    this.moveAnimationCursor();
    this.drawReady();
  },
  // Trechos com as formas já calculadas
  drawReady() {
    const animation = this.anim && this.currentAnimation(), bars = animation && this.animPanel()?.querySelectorAll(".m3d-anim-ready");
    if (!bars?.length) return;
    const scale = this.animScale(animation), html = this.readySpans(animation).map(([a, b]) => `<i style="left:${(a * scale).toFixed(1)}px;width:${Math.max(2, (b - a) * scale).toFixed(1)}px"></i>`).join("");
    for (const bar of bars) bar.innerHTML = html;
  },

  // Só o que muda a cada quadro tocado
  moveAnimationCursor() {
    const mode = this.anim, panel = mode && this.animPanel();
    if (!panel?.querySelector(".m3d-anim-cursor")) return;
    const scale = this.animScale(this.currentAnimation() || { seconds: 5 }), playing = !!this.timelineRun?.playing, at = mode.t * scale;
    panel.querySelector(".m3d-anim-cursor").style.transform = `translateX(${(LEFT + at).toFixed(1)}px)`;
    const input = panel.querySelector('[data-k="t"]'), run = panel.querySelector('[data-anim="run"]'), note = panel.querySelector(".m3d-anim-note");
    if (input && document.activeElement !== input) input.value = text(mode.t);
    if (run && run.dataset.playing !== String(playing)) { run.dataset.playing = String(playing); run.innerHTML = playing ? ICON.pause : ICON.play; }
    const slide = panel.querySelector('[data-k="explode"]'), open = this.timelineRun?.playing ? this.shownExplode : mode.pose?.explode;
    const eye = panel.querySelector('[data-anim="visible"]'), look = eye && !playing && this.selectedLook();
    if (look) {
      const fade = panel.querySelector('[data-k="opacity"]'), color = panel.querySelector('[data-k="color"]');
      if (document.activeElement !== fade) fade.value = Math.round(look.opacity * 100);
      if (document.activeElement !== color) color.value = look.color;
      if (eye.getAttribute("aria-pressed") !== String(!look.visible)) { eye.setAttribute("aria-pressed", String(!look.visible)); eye.innerHTML = look.visible ? ICON.eye : ICON.hidden; }
    }
    if (slide && document.activeElement !== slide) slide.value = Math.round((open || 0) * 100);
    const said = mode.loose.size ? "Não gravada: aperte K" : mode.pose?.waiting && !playing ? "Calculando formas…" : mode.pose?.blocked && !playing ? "Parada no contato" : "";
    for (const box of panel.querySelectorAll('[data-k="param"]')) if (document.activeElement !== box) { const name = box.closest("[data-param]").dataset.param; box.value = box.dataset.words && !playing ? box.dataset.words : text(this.paramNow(name) || 0).replace(/,?0+$/, ""); }
    if (note && note.textContent !== said) note.textContent = said;
    // Tocando com zoom, a régua acompanha o cursor
    const scroll = panel.querySelector(".m3d-anim-scroll"), room = roomOf(panel).width - NAMES;
    if (playing && (at < scroll.scrollLeft || at > scroll.scrollLeft + room - 20)) scroll.scrollLeft = Math.max(0, at - 20);
    this.drawTraces();
  },
});

/* ---------------- mouse e toque ---------------- */
function bind(panel) {
  const scroll = panel.querySelector(".m3d-anim-scroll"), body = panel.querySelector(".m3d-anim-body");
  const timeAtX = (x) => (x - body.getBoundingClientRect().left - LEFT) / S.animScale(S.currentAnimation() || { seconds: 5 });
  let last = null; // o último clique no vazio
  // Arraste até soltar: `move(e)` a cada passo e `end(e)` no fim. Esc ou perder o ponteiro: end(null)
  const drag = (down, move, end) => {
    dragging = true;
    const stop = new AbortController(), on = (type, fn) => window.addEventListener(type, fn, { signal: stop.signal, capture: true });
    const finish = (e) => { stop.abort(); dragging = false; end(e); };
    on("pointermove", (e) => { if (e.pointerId === down.pointerId) move(e); });
    on("pointerup", (e) => { if (e.pointerId === down.pointerId) finish(e); });
    on("pointercancel", (e) => { if (e.pointerId === down.pointerId) finish(null); });
    on("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); finish(null); } });
  };

  for (const type of ["pointerdown", "wheel", "contextmenu"]) panel.addEventListener(type, (e) => e.stopPropagation());
  panel.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    // Zoom em volta do mouse
    e.preventDefault();
    const t = timeAtX(e.clientX), x = e.clientX - scroll.getBoundingClientRect().left - LEFT;
    zoom = Math.min(12, Math.max(1, zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
    S.drawAnimation();
    scroll.scrollLeft = t * S.animScale(S.currentAnimation() || { seconds: 5 }) - x;
  }, { passive: false });

  panel.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const key = e.target.closest(".m3d-anim-key"), lane = e.target.closest(".m3d-anim-lane"), span = e.target.closest(".m3d-anim-span"), mark = e.target.closest(".m3d-anim-mark"), plot = e.target.closest(".m3d-curve-plot");
    if ((span || mark || plot) && S.anim) {
      // Sair de um campo grava o que foi escrito e refaz a tela: segue com o elemento novo
      document.activeElement?.blur?.();
      const again = (el, words) => (el.isConnected ? el : body.querySelector(words));
      if (span) return grabNote(e, again(span, `[data-note="${span.dataset.note}"]`));
      if (mark) return grabMark(e, again(mark, `[data-mark="${mark.dataset.mark}"]`));
      return S.curvePointer(e, again(plot, ".m3d-curve-plot"), drag, timeAtX);
    }
    if (key) return grabKey(e, key);
    if (!lane || !S.anim) return;
    e.preventDefault();
    document.activeElement?.blur?.();
    if (lane.parentElement.classList.contains("ruler")) {
      S.seekAnimation(timeAtX(e.clientX));
      return drag(e, (ev) => S.seekAnimation(timeAtX(ev.clientX)), () => {});
    }
    // No vazio: um retângulo escolhe quadros; um clique só solta os que estavam escolhidos
    const add = e.shiftKey || e.ctrlKey || e.metaKey, box = document.createElement("i"), part = lane.parentElement.dataset.explode !== undefined ? "explode" : lane.parentElement.dataset.camera !== undefined ? "camera" : lane.parentElement.dataset.param ? `param:${lane.parentElement.dataset.param}` : lane.parentElement.dataset.part;
    box.className = "m3d-anim-box";
    const base = body.getBoundingClientRect(), rect = (ev) => { const l = Math.min(e.clientX, ev.clientX), t = Math.min(e.clientY, ev.clientY); return { left: l, top: t, right: Math.max(e.clientX, ev.clientX), bottom: Math.max(e.clientY, ev.clientY) }; };
    drag(e, (ev) => {
      const r = rect(ev);
      if (!box.isConnected && (r.right - r.left > 4 || r.bottom - r.top > 4)) body.appendChild(box);
      Object.assign(box.style, { left: `${r.left - base.left}px`, top: `${r.top - base.top}px`, width: `${r.right - r.left}px`, height: `${r.bottom - r.top}px` });
    }, (ev) => {
      const picked = new Set(add ? S.anim.picked : []);
      if (ev && box.isConnected) {
        const r = rect(ev);
        for (const k of body.querySelectorAll(".m3d-anim-key")) { const q = k.getBoundingClientRect(), x = (q.left + q.right) / 2, y = (q.top + q.bottom) / 2; if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) k.dataset.picks.split(" ").forEach((p) => picked.add(p)); }
      }
      const plain = ev && !box.isConnected;
      box.remove();
      if (!ev || !S.anim) return;
      // Dois cliques na linha de uma peça: um quadro ali, com a pose daquele instante. O dblclick do navegador não serve: a linha é
      // refeita entre um clique e o outro
      const again = plain && part && last?.part === part && ev.timeStamp - last.time < 400 && Math.abs(ev.clientX - last.x) < 6;
      last = plain && !again ? { part, x: ev.clientX, time: ev.timeStamp } : null;
      if (again && part === "camera") { S.anim.t = snapTime(S.currentAnimation() || { seconds: 5, fps: 30 }, timeAtX(ev.clientX)); return S.keyCamera(); } // a vista de agora, sem ir antes para a da animação
      if (again && part.startsWith("param:")) { S.seekAnimation(timeAtX(ev.clientX)); return trackOf(S.currentAnimation(), { kind: "param", name: part.slice(6) })?.keys ? S.addParam(part.slice(6)) : undefined; }
      if (again && part === "explode") { S.seekAnimation(timeAtX(ev.clientX)); return S.recordValues([{ target: EXPLODE, v: S.anim.pose.explode || 0, rest: 0 }]); }
      if (again && S.model.features.some((f) => f.id === part)) {
        S.seekAnimation(timeAtX(ev.clientX));
        if (!S.selection.includes(part)) S.select(part);
        return S.keyHere();
      }
      Object.assign(S.anim, { picked, note: null, mark: null, aiming: false });
      S.drawAnimation();
    });
  });

  // Legenda ou seta: o meio leva, as pontas mudam quando ela aparece e some
  function grabNote(e, span) {
    e.preventDefault();
    document.activeElement?.blur?.();
    const mode = S.anim, animation = S.currentAnimation(), n = animation.notes.find((x) => x.id === span.dataset.note), scale = S.animScale(animation), box = span.getBoundingClientRect(), near = Math.min(8, box.width / 4), side = e.clientX - box.left < near ? "from" : box.right - e.clientX < near ? "to" : "";
    let next = null;
    drag(e, (ev) => {
      if (!next && Math.abs(ev.clientX - e.clientX) < 4) return;
      const by = (ev.clientX - e.clientX) / scale, frame = 1 / animation.fps, long = n.to - n.from;
      if (side === "from") next = { from: Math.min(n.to - frame, snapTime(animation, n.from + by)), to: n.to };
      else if (side === "to") next = { from: n.from, to: Math.max(n.from + frame, snapTime(animation, n.to + by)) };
      else { const from = Math.min(Math.max(0, animation.seconds - long), snapTime(animation, n.from + by)); next = { from, to: Math.round((from + long) * 1e6) / 1e6 }; }
      Object.assign(span.style, { left: `${next.from * scale}px`, width: `${(next.to - next.from) * scale}px` });
    }, (ev) => {
      if (S.anim !== mode) return;
      Object.assign(mode, { note: n.id, mark: null, aiming: false, picked: new Set() });
      if (ev && next) S.editNote(n.id, next);
      else if (ev && (mode.t < n.from || mode.t > n.to)) S.seekAnimation((n.from + n.to) / 2); // para ela aparecer enquanto é editada
      S.drawAnimation();
    });
  }
  function grabMark(e, flag) {
    e.preventDefault();
    document.activeElement?.blur?.();
    const mode = S.anim, animation = S.currentAnimation(), id = flag.dataset.mark, from = Number(flag.dataset.t), scale = S.animScale(animation);
    let t = null;
    drag(e, (ev) => { if (t === null && Math.abs(ev.clientX - e.clientX) < 4) return; t = snapTime(animation, from + (ev.clientX - e.clientX) / scale); flag.style.left = `${t * scale}px`; }, (ev) => {
      if (S.anim !== mode) return;
      Object.assign(mode, { mark: id, note: null, aiming: false, picked: new Set() });
      if (ev && t !== null) S.editMark(id, { t });
      if (ev) S.seekAnimation(t ?? from);
      S.drawAnimation();
    });
  }

  function grabKey(e, key) {
    e.preventDefault();
    document.activeElement?.blur?.();
    Object.assign(S.anim, { note: null, mark: null, aiming: false });
    const mode = S.anim, own = key.dataset.picks.split(" "), was = own.every((p) => mode.picked.has(p)), add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!was) mode.picked = new Set([...(add ? mode.picked : []), ...own]);
    const chosen = () => [...body.querySelectorAll(".m3d-anim-key")].filter((k) => k.dataset.picks.split(" ").some((p) => mode.picked.has(p)));
    for (const k of body.querySelectorAll(".m3d-anim-key")) k.classList.toggle("on", k.dataset.picks.split(" ").every((p) => mode.picked.has(p)));
    const animation = S.currentAnimation(), scale = S.animScale(animation), from = Number(key.dataset.t), first = Math.min(...[...mode.picked].map((p) => Number(p.slice(p.lastIndexOf("|") + 1)))), items = chosen();
    let by = 0, moved = false;
    drag(e, (ev) => {
      if (!moved && Math.abs(ev.clientX - e.clientX) < 4) return;
      moved = true;
      by = Math.max(-first, snapTime(animation, from + (ev.clientX - e.clientX) / scale) - from);
      for (const k of items) k.style.left = `${((Number(k.dataset.t) + by) * scale).toFixed(1)}px`;
      key.title = `${text(from + by)} s`;
    }, (ev) => {
      if (S.anim !== mode) return;
      if (!ev) return S.drawAnimation();
      if (moved && Math.abs(by) > 1e-6) return S.movePicked(by, ev.altKey);
      if (!moved) {
        // Um clique: vai até o quadro. Com Shift, tira ou põe na escolha
        if (add && was) own.forEach((p) => mode.picked.delete(p));
        else if (!add) { mode.picked = new Set(own); S.seekAnimation(from); }
      }
      S.drawAnimation();
    });
  }

  // Um botão não tira o foco do campo ao ser apertado: o campo gravaria e refaria a barra no meio do clique, que se perderia
  panel.addEventListener("mousedown", (e) => { if (e.target.closest("[data-anim]") && document.activeElement?.matches?.(".m3d-anim input, .m3d-anim select")) e.preventDefault(); });
  panel.addEventListener("click", (e) => {
    if (e.target.closest("[data-anim]") && panel.contains(document.activeElement) && document.activeElement.matches("input, select")) document.activeElement.blur();
    const b = e.target.closest("[data-anim]"), mode = S.anim, key = e.target.closest(".m3d-anim-key");
    e.stopPropagation();
    // Enter num quadro com o foco do teclado
    if (key && e.detail === 0) { mode.picked = new Set(key.dataset.picks.split(" ")); S.seekAnimation(Number(key.dataset.t)); return S.drawAnimation(); }
    if (!b || !mode) return;
    const act = b.dataset.anim, part = b.closest("[data-part]")?.dataset.part, animation = S.currentAnimation();
    if (act === "close") S.closeAnimation();
    else if (act === "run") S.runAnimation();
    else if (act === "back" || act === "next") S.jumpAnimation(act === "next" ? 1 : -1);
    else if (act === "new") S.pickAnimation(S.addAnimation());
    else if (act === "copy") S.pickAnimation(S.addAnimation(animation));
    else if (act === "remove") { S.removeAnimation(animation.id); showToast(`"${animation.name}" apagada. Ctrl+Z traz de volta.`, "info"); }
    else if (act === "rename") { renaming = true; S.drawAnimation(); }
    else if (act === "loop") S.editAnimation((a) => { a.loop = !a.loop; });
    else if (act === "translate" || act === "rotate") { S.mode = act; S.renderAnimation(); }
    else if (act === "record") { mode.record = !mode.record; if (mode.record && mode.loose.size) S.recordValues([...mode.loose.values()]); S.drawAnimation(); }
    else if (act === "key") S.keyHere();
    else if (act === "stagger") S.staggerExplode();
    else if (act === "camera") S.keyCamera();
    else if (act === "through") S.lookThrough();
    else if (act === "visible") { S.poseLook("visible", !S.selectedLook().visible); }
    else if (act === "movie") S.openRecord(animation.id);
    else if (act === "glb") S.exportModel("glb");
    else if (act === "preset") S.presetAnimation(b.dataset.preset);
    else if (act === "mark") S.markHere();
    else if (act === "unmark") S.editMark(mode.mark, null);
    else if (act === "trail" || act === "ghosts") S.toggleTrace(act);
    else if (act === "curves") { mode.curves = !mode.curves; S.drawAnimation(); }
    else if (act === "graph") { mode.curve = b.dataset.graph; mode.picked = new Set(); S.drawAnimation(); }
    else if (act === "note" || act === "arrow") S.addNote(act === "arrow");
    else if (act === "unnote") S.editNote(mode.note, null);
    else if (act === "aim") { mode.aiming = !mode.aiming; if (mode.aiming) showToast("Clique no ponto da peça que a seta deve mostrar.", "info"); S.drawAnimation(); }
    else if (act === "fold") { if (!mode.closed.delete(part)) mode.closed.add(part); S.drawAnimation(); }
    else if (act === "part" && S.model.features.some((f) => f.id === part)) S.select(part, e.shiftKey || e.ctrlKey || e.metaKey);
  });

  const change = (e) => {
    e.stopPropagation();
    const { k } = e.target.dataset, { value } = e.target, v = read(value);
    if (k === "pick") S.pickAnimation(value);
    else if (k === "t") { e.target.blur(); if (Number.isFinite(v)) S.seekAnimation(v); S.moveAnimationCursor(); }
    else if (k === "seconds") { if (v > 0) S.editAnimation((a) => { a.seconds = v; }); S.drawAnimation(); }
    else if (k === "ease" && value) S.easePicked(value);
    else if (k === "opacity") { e.target.blur(); S.poseLook("opacity", v / 100); }
    else if (k === "color") S.poseLook("color", value);
    else if (k === "param") S.writeParam(e.target.closest("[data-param]").dataset.param, value);
    else if (k === "newparam" && value) S.addParam(value);
    else if (k === "view" && value) S.keyCamera(S.model.views.find((x) => x.id === value));
    else if (k === "explode") { e.target.blur(); S.poseExplode(v / 100); }
    else if (k === "name") endRename(value);
    else if (k === "preset" && value) S.presetAnimation(value);
    else if (k === "keyvalue") S.writeKey(Number(e.target.dataset.c), value);
    else if (k === "markname") S.editMark(S.anim.mark, { name: value.trim() || "Marcador" });
    else if (k.startsWith("note")) S.editNote(S.anim.note, { [k.slice(4)]: value });
  };
  const endRename = (value) => {
    if (!renaming) return;
    renaming = false;
    if (value?.trim() && value.trim() !== S.currentAnimation()?.name) S.editAnimation((a) => { a.name = value.trim(); });
    S.drawAnimation();
  };
  panel.addEventListener("change", change);
  panel.addEventListener("input", (e) => {
    e.stopPropagation();
    // Arrastando, só mostra; ao soltar (change), grava se Gravar poses estiver ligado
    if (e.target.dataset.k === "explode") return S.previewExplode(e.target.value / 100);
    if (e.target.dataset.k === "opacity") return S.previewValues(S.lookValues("opacity", e.target.value / 100));
    if (e.target.dataset.k === "color") return S.previewValues(S.lookValues("color", e.target.value));
    if (e.target.dataset.k !== "zoom") return;
    zoom = Number(e.target.value);
    S.drawAnimationRows();
  });
  panel.addEventListener("focusout", (e) => { if (e.target.dataset.k === "name") setTimeout(() => endRename(), 0); });
  panel.addEventListener("keydown", (e) => {
    if (!e.target.matches("input, select")) return;
    e.stopPropagation();
    if (e.key === "Enter") e.target.blur();
    else if (e.key === "Escape") { if (renaming) endRename(); else S.drawAnimation(); }
  });
  new ResizeObserver(() => { const old = room; room = { panel, width: scroll.clientWidth, height: scroll.clientHeight }; if (old?.width !== room.width || (S.anim?.curves && old?.height !== room.height)) { requestAnimationFrame(() => { if (S.anim && panel.isConnected && !dragging) S.drawAnimationRows(); }); } }).observe(scroll);
}

/* ---------------- teclado ---------------- */
const listening = (e) => S.anim && APP.activeTab === "model3d" && S.root?.isConnected && !S.sketch && !S.tool && !e.target.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu']");
window.addEventListener("keydown", (e) => {
  if (dragging || !listening(e) || e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key.toLowerCase(), { picked } = S.anim;
  if (key === " " && e.target.closest?.("button:focus-visible")) return; // o botão com o foco do teclado
  if (key === " ") S.runAnimation();
  else if (key === "k") S.keyHere();
  else if (key === "m") S.markHere();
  else if (key === ",") S.stepAnimation(-1);
  else if (key === ".") S.stepAnimation(1);
  else if ((key === "delete" || key === "backspace") && picked.size) S.deletePicked();
  else if ((key === "delete" || key === "backspace") && S.anim.note) S.editNote(S.anim.note, null);
  else if ((key === "delete" || key === "backspace") && S.anim.mark) S.editMark(S.anim.mark, null);
  else if (key === "escape" && S.anim.aiming) { S.anim.aiming = false; S.drawAnimation(); }
  else if (key === "escape" && picked.size) { picked.clear(); S.drawAnimation(); }
  else return;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
const MARK = "Quadros-chave copiados do PaperDash";
window.addEventListener("copy", (e) => {
  if (!listening(e) || !S.anim.picked.size || !S.copyPicked()) return;
  e.clipboardData.setData("text/plain", MARK);
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);
window.addEventListener("paste", (e) => {
  if (!listening(e) || e.clipboardData.getData("text/plain") !== MARK) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  S.pasteKeys();
}, true);
