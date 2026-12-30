/* Tirar o fundo de uma imagem da Lousa: a janela com a prévia, aplicar e voltar à original. As contas estão em board-bg-cut.js e
   os modelos de IA, em board-bg-models.js. O recorte vira outra imagem; a de antes fica guardada só neste aparelho. */
(() => {
  // O que quem é dono do projeto concluiu sobre cada modelo, para ajudar a escolher outro. Vazio: aparece como "A escrever"
  const CONCLUSIONS = { "u2netp": "", "ormbg": "", "birefnet-lite-512": "", "inspyrenet-fast": "" };

  const PREVIEW = 640; // lado máximo da prévia; ao aplicar, a conta é refeita no tamanho real
  const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const icon = (paths, width = 2) => `<svg fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
  const CLOSE = `<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18L18 6M6 6l12 12"/></svg>`;
  const SAVE = `<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>`;
  const el = (id) => document.getElementById(`board-cut-${id}`);

  let cut = null; // a janela aberta: { nodeId, sourceId, full, small, ... }; null se está fechada

  const pixelsOf = (picture, w, h) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(picture, 0, 0, w, h);
    return { data: ctx.getImageData(0, 0, w, h).data, w, h };
  };

  async function readPicture(dataUrl) {
    const picture = new Image();
    picture.src = dataUrl;
    await picture.decode();
    const w = picture.naturalWidth || 320, h = picture.naturalHeight || 240, scale = Math.min(1, PREVIEW / Math.max(w, h));
    return { full: pixelsOf(picture, w, h), small: pixelsOf(picture, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))) };
  }

  // O recorte em uma das duas cópias da imagem → { data, box }: os pontos e a parte que fica
  function compute(image) {
    const { data, w, h } = image, C = window.BoardBgCut;
    let out = data;
    if (cut.mode === "canvas") out = C.cutColor(data, w, h, cut);
    else if (cut.ai) out = C.applyMask(data, C.growMask(cut.ai.mask, cut.ai.size, w, h));
    const whole = { x: 0, y: 0, w, h };
    return { data: out, box: cut.trim ? C.bounds(out, w, h) : C.bounds(out, w, h) && whole };
  }

  /* ---------- a janela ---------- */

  const segment = (name, label, options, now) => `<div class="board-cut-segment" role="radiogroup" aria-label="${label}" style="--n:${options.length}">${options.map(([id, text]) =>
    `<button type="button" role="radio" data-${name}="${id}" aria-checked="${id === now}">${text}</button>`).join("")}</div>`;
  const slider = (name, label, value) => `<label class="board-cut-slider"><span>${label}<output>${value}</output></span><input type="range" class="board-cut-range" data-range="${name}" min="0" max="60" value="${value}" style="--val:${value / 0.6}"></label>`;
  const trimToggle = (on) => `<button type="button" class="opt-toggle" data-trim role="switch" aria-checked="${on}"><b>Cortar sobras transparentes</b></button>`;

  function windowHtml() {
    return `
      <section id="board-cut-win" class="radial-ed-win board-cut-win" role="dialog" aria-label="Tirar fundo" tabindex="-1">
        <div class="board-settings-list">
          <h2>Tirar fundo</h2>
          <div class="board-cut-mode" role="radiogroup" aria-label="Modo de tirar o fundo">
            <button type="button" class="opt-toggle" role="radio" data-mode="canvas" aria-checked="true"><b>Rápido</b></button>
            <button type="button" class="opt-toggle is-ai" role="radio" data-mode="ai" aria-checked="false"><b>IA</b></button>
          </div>
          <div class="board-cut-line" data-only="ai" hidden>
            <button type="button" id="board-cut-run" class="nav-icon-3d header-action-3d board-cut-run" data-active="true">Gerar prévia com IA</button>
            <span id="board-cut-time" class="board-cut-time" hidden></span>
          </div>
          <div id="board-cut-preview" class="board-cut-preview" data-back="grid"><canvas id="board-cut-canvas"></canvas></div>
          ${segment("back", "Fundo de teste", [["grid", "Xadrez"], ["light", "Claro"], ["dark", "Escuro"]], "grid")}
          <div data-only="canvas">
            ${segment("area", "Onde tirar", [["edges", "Apenas bordas"], ["all", "Toda a imagem"]], "edges")}
            ${slider("tolerance", "Tolerância", cut.tolerance)}
            ${slider("softness", "Suavização", cut.softness)}
            ${trimToggle(cut.trim)}
          </div>
          <div data-only="ai" hidden>
            <div id="board-cut-models" class="board-cut-models"></div>
            <div id="board-cut-ask" class="board-cut-ask" hidden></div>
            <progress id="board-cut-progress" max="1" value="0" aria-label="Download do modelo" hidden></progress>
            ${trimToggle(cut.trim)}
          </div>
          <div id="board-cut-status" role="status"></div>
        </div>
        <button type="button" id="board-cut-info" class="files-win-help" title="Informações sobre os modelos" aria-label="Informações sobre os modelos" aria-expanded="false" hidden>${icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>', 1.8)}</button>
        <button type="button" id="board-cut-close" class="radial-ed-close-btn" title="Fechar" aria-label="Fechar">${CLOSE}</button>
        <button type="button" id="board-cut-save" class="radial-ed-save-btn" title="Aplicar na imagem da lousa" aria-label="Aplicar na imagem da lousa">${SAVE}</button>
      </section>`;
  }

  const status = (text = "") => { const box = el("status"); if (box) box.textContent = text; };

  function setMode(mode) {
    cut.mode = mode;
    for (const b of cut.root.querySelectorAll("[data-mode]")) b.setAttribute("aria-checked", b.dataset.mode === mode);
    for (const part of cut.root.querySelectorAll("[data-only]")) part.hidden = part.dataset.only !== mode;
    el("info").hidden = mode !== "ai";
    if (mode !== "ai") closeInfo();
    else renderModels();
    status();
    schedulePreview();
  }

  function schedulePreview() {
    if (cut && !cut.frame) cut.frame = requestAnimationFrame(() => { if (cut) { cut.frame = 0; paintPreview(); } });
  }

  function paintPreview() {
    const canvas = el("canvas");
    if (!canvas) return;
    const { data, box } = compute(cut.small);
    cut.shown = box || { x: 0, y: 0, w: cut.small.w, h: cut.small.h };
    canvas.width = cut.shown.w;
    canvas.height = cut.shown.h;
    canvas.getContext("2d").putImageData(new ImageData(data, cut.small.w, cut.small.h), -cut.shown.x, -cut.shown.y);
    if (cut.mode === "canvas") status(box ? "" : "Não sobrou nada da imagem. Diminua a tolerância.");
  }

  // Um clique na prévia escolhe a cor do fundo; com Shift, ou segurando o dedo, soma outra cor e outro ponto de partida
  function pickColor(e, more = e.shiftKey) {
    if (cut.mode !== "canvas" || cut.busy || !cut.shown) return;
    const canvas = el("canvas"), r = canvas.getBoundingClientRect(), { small, shown } = cut;
    const x = shown.x + (e.clientX - r.left) / r.width * shown.w, y = shown.y + (e.clientY - r.top) / r.height * shown.h;
    const color = window.BoardBgCut.colorAt(small.data, small.w, small.h, Math.floor(x), Math.floor(y));
    if (!color) return;
    const seed = [x / small.w, y / small.h];
    cut.colors = more ? [...cut.colors, color] : [color];
    cut.seeds = more ? [...cut.seeds, seed] : [seed];
    schedulePreview();
  }

  // O dedo ou a caneta parado por meio segundo vale como o Shift. O clique que vem ao soltar não conta de novo
  const HOLD = 500, STILL = 10;
  let hold = null; // { x, y, timer, done }
  function endHold() {
    if (hold) clearTimeout(hold.timer);
  }
  function startHold(e) {
    endHold();
    hold = null;
    if (e.pointerType === "mouse" || !e.isPrimary || e.target.id !== "board-cut-canvas") return;
    const mine = hold = { x: e.clientX, y: e.clientY, done: false };
    mine.timer = setTimeout(() => { if (!cut || hold !== mine) return; mine.done = true; pickColor(e, true); }, HOLD);
  }
  function moveHold(e) {
    if (hold && !hold.done && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > STILL) endHold();
  }

  // Enquanto baixa ou calcula, nada fecha a janela: a conta ficaria sem dono
  function setBusy(busy) {
    cut.busy = busy;
    for (const b of cut.root.querySelectorAll("button, input")) b.disabled = busy;
    cut.root.setAttribute("aria-busy", busy);
  }

  /* ---------- modelos ---------- */

  function modelRow(model) {
    const { chosen, installed } = cut, has = installed.has(model.id), { sizeText } = BoardEditor.bgModels;
    const label = has ? `Desinstalar ${model.name}` : `Instalar ${model.name} (${sizeText(model.size)})`;
    return `<div class="board-cut-model${model.id === chosen ? " is-on" : ""}">
      <button type="button" class="board-cut-name" data-model="${model.id}" aria-pressed="${model.id === chosen}">${escapeHtml(model.name)}</button>
      <button type="button" class="nav-icon-3d header-action-3d board-ctx-btn${has ? " is-danger" : ""}" data-${has ? "uninstall" : "install"}="${model.id}" title="${label}" aria-label="${label}">${icon(BoardEditor.CONTEXT_ICONS[has ? "delete" : "png"])}</button>
    </div>`;
  }

  // Fechada, a pilha mostra só o escolhido. O miolo é refeito a cada vez: nenhuma animação antiga prende a altura dele
  function renderModels() {
    const list = el("models");
    if (!list || !cut.installed) return;
    const { LIST } = BoardEditor.bgModels, chosen = LIST.find((m) => m.id === cut.chosen), all = [chosen, ...LIST.filter((m) => m !== chosen)];
    const label = cut.expanded ? "Recolher os modelos" : "Ver os outros modelos";
    list.className = `board-cut-models ${cut.expanded ? "is-open" : "is-closed"}`;
    list.innerHTML = `<div class="board-cut-flow">${(cut.expanded ? all : [chosen]).map(modelRow).join("")}</div>
      <button type="button" class="board-cut-fold" data-fold aria-expanded="${cut.expanded}" title="${label}" aria-label="${label}">${icon('<path d="M6 9.5l6 6 6-6"/>', 2.4)}</button>`;
    if (cut.busy) setBusy(true);
  }

  // Os outros modelos surgem da pilha, em sequência, e voltam para ela na ordem inversa
  async function foldModels() {
    if (cut.folding) return;
    const mine = cut, flow = () => el("models")?.querySelector(".board-cut-flow");
    if (calm()) { cut.expanded = !cut.expanded; return renderModels(); }
    mine.folding = true;
    const move = (opening, from, to) => {
      const box = flow(), cards = [...box.children].slice(1), step = (box.firstElementChild.offsetHeight || 44) + 8;
      box.classList.add("is-moving");
      const runs = cards.map((card, i) => {
        const inside = { opacity: 0, transform: `translateY(${-(i + 1) * step}px) scale(0.96)` }, out = { opacity: 1, transform: "none" };
        return card.animate(opening ? [inside, out] : [out, inside], { duration: 330, delay: (opening ? i : cards.length - 1 - i) * 50, easing: EASE, fill: opening ? "backwards" : "forwards" });
      });
      runs.push(box.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 400, easing: EASE, fill: opening ? "none" : "forwards" }));
      if (!opening) el("models").querySelector(".board-cut-fold svg").style.transform = "none";
      return Promise.all(runs.map((a) => a.finished)).catch(() => {});
    };
    try {
      const before = flow().offsetHeight;
      if (cut.expanded) {
        const first = flow().firstElementChild, style = getComputedStyle(flow());
        await move(false, before, first.offsetHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom));
        mine.expanded = false;
        if (cut === mine) renderModels();
      } else {
        cut.expanded = true;
        renderModels();
        await move(true, before, flow().offsetHeight);
      }
    } finally {
      mine.folding = false;
      if (cut === mine) flow()?.classList.remove("is-moving");
    }
  }

  function chooseModel(id) {
    cut.chosen = id;
    BoardEditor.bgModels.choose(id);
    askInstall(null);
    status();
    renderModels();
  }

  // O tamanho aparece antes de baixar: no celular não há o nome que surge ao passar o mouse
  function askInstall(id) {
    const box = el("ask");
    if (!box) return;
    box.hidden = !id;
    if (!id) return void (box.innerHTML = "");
    const { byId, sizeText } = BoardEditor.bgModels, model = byId(id);
    box.innerHTML = `<p>Baixar o <b>${escapeHtml(model.name)}</b>? Ocupa ${sizeText(model.size)} neste aparelho.</p><div>
      <button type="button" class="nav-icon-3d header-action-3d board-cut-run" data-ask="">Agora não</button>
      <button type="button" class="nav-icon-3d header-action-3d board-cut-run" data-active="true" data-ask="${id}">Baixar</button></div>`;
  }

  // Uma tarefa longa da janela: trava os botões e mostra o erro, se a mesma janela ainda estiver aberta
  async function work(task) {
    const mine = cut;
    status();
    setBusy(true);
    let message = "";
    try { await task(mine); } catch (e) { if (e.name !== "AbortError") { console.warn("Tirar fundo:", e); message = e.message; } }
    if (cut !== mine) return;
    mine.installed = await BoardEditor.bgModels.installed().catch(() => new Set());
    if (cut !== mine) return;
    setBusy(false);
    renderModels();
    status(message);
  }

  function installModel(id) {
    askInstall(null);
    return work(async (mine) => {
      const bar = el("progress");
      bar.hidden = false;
      bar.value = 0;
      try {
        await BoardEditor.bgModels.install(id, (part) => { bar.value = part; });
        mine.chosen = id;
        BoardEditor.bgModels.choose(id);
        if (cut !== mine) showToast(`${BoardEditor.bgModels.byId(id).name} instalado.`, "success");
      } finally { bar.hidden = true; }
    });
  }

  function runModel() {
    return work(async (mine) => {
      const button = el("run"), label = button.textContent, time = el("time");
      button.innerHTML = `${icon(BoardEditor.CONTEXT_ICONS.running).replace("<svg", '<svg class="is-turning"')} Gerando…`;
      time.hidden = true;
      try {
        const result = await BoardEditor.bgModels.run(mine.chosen, mine.full);
        if (cut !== mine) return;
        mine.ai = result;
        time.textContent = `${(result.ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s · ${result.backend === "webgpu" ? "placa de vídeo" : "processador"}`;
        time.hidden = false;
        paintPreview();
      } finally { button.textContent = label; }
    });
  }

  /* ---------- informações sobre os modelos ---------- */

  function openInfo() {
    const { LIST, sizeText } = BoardEditor.bgModels, card = document.createElement("section");
    card.id = "board-cut-card";
    card.className = "radial-ed-win board-cut-win is-info";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Sobre os modelos");
    card.innerHTML = `<div class="board-settings-list"><h2>Sobre os modelos</h2>${LIST.map((m) => `<article>
        <h3>${escapeHtml(m.name)}</h3>
        <p>${sizeText(m.size)} · entrada de ${m.input} × ${m.input}${m.cpu ? " · só no processador" : ""}</p>
        <p>Licença ${escapeHtml(m.license)}, de ${escapeHtml(m.author)}</p>
        <p class="board-cut-note">${escapeHtml(CONCLUSIONS[m.id]) || "<i>Conclusões: a escrever.</i>"}</p>
      </article>`).join("")}</div>
      <button type="button" class="radial-ed-close-btn" data-close-info title="Fechar" aria-label="Fechar informações">${CLOSE}</button>`;
    card.style.setProperty("--win-h", `${el("win").offsetHeight}px`);
    cut.root.append(card);
    el("info").setAttribute("aria-expanded", "true");
    if (!calm()) card.animate([{ opacity: 0 }, { opacity: 1 }], 160);
    card.querySelector("[data-close-info]").focus({ preventScroll: true });
  }

  function closeInfo() {
    const card = el("card");
    if (!card) return false;
    card.remove();
    el("info")?.setAttribute("aria-expanded", "false");
    return true;
  }

  /* ---------- abrir, fechar e aplicar ---------- */

  // A janela cresce do botão que a abriu e, ao fechar, volta para ele, como as outras da Lousa
  function animateWindow(win, origin, closing) {
    if (!origin || calm()) return null;
    const box = win.getBoundingClientRect(), dx = origin.x + origin.width / 2 - (box.x + box.width / 2), dy = origin.y + origin.height / 2 - (box.y + box.height / 2);
    const small = { transform: `translate(${dx}px, ${dy}px) scale(${origin.width / box.width}, ${origin.height / box.height})`, opacity: 0 }, full = { transform: "none", opacity: 1 };
    return win.animate(closing ? [full, small] : [small, full], { duration: closing ? 240 : 420, easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : EASE, fill: closing ? "forwards" : "none" });
  }

  function onClick(e) {
    const b = e.target.closest("button");
    if (e.target.closest("#board-cut-canvas")) {
      if (!hold?.done) pickColor(e);
      hold = null;
      return;
    }
    if (!b || !cut) return;
    const { mode, back, area, model, install, uninstall, ask } = b.dataset;
    const mark = (name) => { for (const one of b.parentElement.children) one.setAttribute("aria-checked", one.dataset[name] === b.dataset[name]); };
    if (mode) { if (mode !== cut.mode) setMode(mode); }
    else if (back) { mark("back"); el("preview").dataset.back = back; }
    else if (area) { mark("area"); cut.everywhere = area === "all"; schedulePreview(); }
    else if ("trim" in b.dataset) {
      cut.trim = !cut.trim;
      for (const one of cut.root.querySelectorAll("[data-trim]")) one.setAttribute("aria-checked", cut.trim); // o mesmo nos dois modos
      schedulePreview();
    }
    else if (model) { if (!cut.folding) chooseModel(model); }
    else if ("fold" in b.dataset) foldModels();
    else if (install) { if (!cut.folding) askInstall(install); }
    else if (uninstall) { if (!cut.folding) work(() => BoardEditor.bgModels.uninstall(uninstall)); }
    else if (ask !== undefined) { if (ask) installModel(ask); else askInstall(null); }
    else if ("closeInfo" in b.dataset) { closeInfo(); el("info").focus({ preventScroll: true }); }
    else if (b.id === "board-cut-run") runModel();
    else if (b.id === "board-cut-info") { if (!closeInfo()) openInfo(); }
    else if (b.id === "board-cut-close") BoardEditor.closeImageCut();
    else if (b.id === "board-cut-save") save();
  }

  function onInput(e) {
    const { range } = e.target.dataset, value = Number(e.target.value);
    if (!range) return;
    cut[range] = value;
    e.target.style.setProperty("--val", value / 0.6);
    e.target.closest("label").querySelector("output").textContent = value;
    schedulePreview();
  }

  async function save() {
    if (cut.busy) return;
    if (cut.mode === "ai" && !cut.ai) return status("Gere a prévia com IA antes de aplicar.");
    const mine = cut, { nodeId, sourceId, full, mode } = mine, { data, box } = compute(full);
    if (!box) return status("Não sobrou nada da imagem para aplicar.");
    const canvas = document.createElement("canvas");
    canvas.width = box.w;
    canvas.height = box.h;
    canvas.getContext("2d").putImageData(new ImageData(data, full.w, full.h), -box.x, -box.y);
    const whole = box.w === full.w && box.h === full.h, crop = whole ? null : [box.x / full.w, box.y / full.h, box.w / full.w, box.h / full.h];
    setBusy(true);
    let done = false, message = "";
    try {
      done = await BoardEditor.applyProcessedImageAsset(nodeId, canvas.toDataURL("image/png"), { mode, sourceId, crop, ratio: full.w / full.h, assetId: mine.assetId });
      if (!done) message = "A imagem mudou enquanto a janela estava aberta. Feche e abra de novo.";
    } catch (e) {
      console.warn("Tirar fundo:", e);
      message = e?.name === "QuotaExceededError" ? "Não há espaço neste aparelho para guardar a imagem." : "Não foi possível guardar a imagem.";
    }
    if (cut !== mine) return;
    setBusy(false);
    if (done) BoardEditor.closeImageCut();
    else status(message);
  }

  Object.assign(BoardEditor, {
    // origin: o botão que abriu, ou o retângulo de onde a janela cresce
    async openImageCut(nodeId, origin = null) {
      const n = this.findItem("node", nodeId), stage = document.getElementById("board-viewport");
      if (!stage || n?.type !== "image" || cut?.busy || this.refuseLocked(n)) return;
      this.closeImageCut({ now: true });
      const from = origin?.getBoundingClientRect ? origin.getBoundingClientRect() : origin;
      // De uma imagem já recortada, parte-se da original, se ela ainda está aqui
      const first = n.originalAssetId && await ImageStore.load(n.originalAssetId), sourceId = first ? n.originalAssetId : n.assetId;
      const dataUrl = first || await ImageStore.load(n.assetId), assetId = n.assetId;
      let picture = null;
      try { picture = dataUrl && await readPicture(dataUrl); } catch (e) { console.warn("Tirar fundo:", e); }
      if (!picture) return showToast("Não foi possível abrir esta imagem.", "error");
      if (cut || !stage.isConnected || this.findItem("node", nodeId) !== n || n.assetId !== assetId) return;
      const color = window.BoardBgCut.sampleBackground(picture.small.data, picture.small.w, picture.small.h);
      cut = {
        ...picture, nodeId, sourceId, assetId, from, mode: "canvas", colors: color ? [color] : [], seeds: [], everywhere: false, tolerance: 10, softness: 15, trim: true,
        ai: null, chosen: this.bgModels.chosen(), installed: null, expanded: false, busy: false
      };
      const root = cut.root = document.createElement("div");
      root.className = "board-cut-root";
      root.innerHTML = windowHtml();
      // A Lousa atrás não recebe os toques da janela
      for (const type of ["pointerdown", "dblclick", "wheel", "contextmenu"]) root.addEventListener(type, (e) => e.stopPropagation());
      root.addEventListener("pointerdown", startHold);
      root.addEventListener("pointermove", moveHold);
      for (const type of ["pointerup", "pointercancel"]) root.addEventListener(type, endHold);
      root.addEventListener("contextmenu", (e) => { if (e.target.id === "board-cut-canvas") e.preventDefault(); }); // segurar o dedo abriria o menu do navegador
      root.addEventListener("click", (e) => { e.stopPropagation(); onClick(e); });
      root.addEventListener("input", onInput);
      root.addEventListener("keydown", (e) => e.stopPropagation()); // Delete e os atalhos da Lousa agiriam na imagem
      stage.append(root);
      paintPreview();
      const win = el("win"), mine = cut;
      animateWindow(win, from, false);
      win.focus({ preventScroll: true });
      const installed = await this.bgModels.installed().catch(() => new Set());
      if (cut !== mine) return;
      cut.installed = installed;
      renderModels();
    },

    // now: sem animação, como ao trocar de aba ou de projeto. O modelo que estava calculando para; um download continua
    closeImageCut({ now = false } = {}) {
      if (!cut) return;
      const { root, from, busy, frame } = cut;
      closeInfo();
      cancelAnimationFrame(frame);
      if (busy) this.bgModels.stop();
      cut = null;
      const win = root.querySelector(".board-cut-win");
      for (const one of root.querySelectorAll("[id]")) one.removeAttribute("id");
      root.classList.add("is-leaving");
      const animation = now ? null : animateWindow(win, from, true);
      if (animation) animation.onfinish = animation.oncancel = () => root.remove();
      else root.remove();
    },

    imageCutOpen: () => !!cut?.root.isConnected,

    leaveProject() { this.closeImageCut({ now: true }); },

    // Troca a imagem do elemento pelo recorte. O arquivo é gravado antes: se faltar espaço, nada muda na Lousa.
    // sourceId: a imagem de que o recorte partiu; ratio: a proporção dela; crop: a parte que ficou, de 0 a 1 (null: inteira).
    // assetId: a imagem que o elemento mostrava; se já é outra, devolve false
    async applyProcessedImageAsset(nodeId, pngDataUrl, { mode = "canvas", sourceId = null, crop = null, ratio = 0, assetId = null } = {}) {
      const newId = this.genId("img"), board = this.board, C = window.BoardBgCut;
      if (DB.available) await DB.saveBoardAsset({ asset_id: newId, data_url: pngDataUrl, mime: "image/png", created_at: new Date().toISOString() });
      const n = this.board === board ? this.findItem("node", nodeId) : null;
      if (n?.type !== "image" || (assetId && n.assetId !== assetId) || this.refuseLocked(n)) return false;
      this.assetCache.set(newId, pngDataUrl);
      this.pushHistory();
      const source = sourceId || n.assetId, whole = source === n.originalAssetId ? this.wholeImageBox(n) : n;
      const full = ratio || n.aspectRatio || n.w / n.h;
      Object.assign(n, whole === n ? {} : whole);
      if (C.isCrop(crop)) Object.assign(n, C.cropBox(n, full, crop));
      n.aspectRatio = C.isCrop(crop) ? full * crop[2] / crop[3] : full;
      n.originalAssetId = source;
      n.assetId = newId;
      n.bgRemoved = { mode, ...(C.isCrop(crop) && { crop: crop.map((v) => Number(v.toFixed(5))) }) };
      this.scheduleSave();
      this.renderNodesAndSvg();
      this.updateToolbarUI();
      return true;
    },

    // O lugar da imagem inteira, se as sobras foram cortadas
    wholeImageBox(n) {
      const crop = n.bgRemoved?.crop;
      return window.BoardBgCut.isCrop(crop) ? window.BoardBgCut.uncropBox(n, n.aspectRatio, crop) : n;
    },

    // Se a original desta imagem está neste aparelho. A primeira resposta pode ser false enquanto o banco procura; ao achar, o menu circular se refaz
    hasOriginalImage(n) {
      const id = n?.originalAssetId;
      if (!id || n.type !== "image") return false;
      if (this.assetCache.has(id)) return true;
      if (DB.available && !this._soughtOriginals.has(id)) {
        this._soughtOriginals.add(id);
        ImageStore.load(id).then((url) => { if (url && this.radialOpened && this.contextMenuPage === "node-image") this.renderRadialMenu(); }, () => {});
      }
      return false;
    },
    _soughtOriginals: new Set(),

    async restoreOriginalImage(nodeId) {
      const n = this.findItem("node", nodeId), id = n?.originalAssetId;
      if (!id || n.type !== "image" || this.refuseLocked(n)) return false;
      const url = await ImageStore.load(id);
      if (!url) { showToast("A imagem original não está mais neste aparelho.", "info"); return false; }
      if (this.findItem("node", nodeId) !== n || n.originalAssetId !== id) return false;
      this.pushHistory();
      const crop = n.bgRemoved?.crop;
      if (window.BoardBgCut.isCrop(crop)) {
        const ratio = n.aspectRatio * crop[3] / crop[2];
        Object.assign(n, this.wholeImageBox(n));
        n.aspectRatio = ratio;
      }
      n.assetId = id;
      delete n.originalAssetId;
      delete n.bgRemoved;
      this.scheduleSave();
      this.renderNodesAndSvg();
      this.updateToolbarUI();
      return true;
    }
  });

  // Clicar fora fecha sem aplicar; o clique segue para onde foi
  document.addEventListener("pointerdown", (e) => {
    if (!cut || cut.busy || cut.root.contains(e.target) || !cut.root.isConnected) return;
    if (e.target.closest?.('#board-context-menu, [onclick*="openImageCut"]')) return; // quem abre não cancela
    BoardEditor.closeImageCut();
  }, true);

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !BoardEditor.imageCutOpen() || BoardEditor.radialOpened) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (cut.busy) return;
    if (closeInfo()) el("info")?.focus({ preventScroll: true });
    else BoardEditor.closeImageCut();
  }, true);
})();
