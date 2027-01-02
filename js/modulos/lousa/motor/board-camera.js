/**
 * A câmera da Lousa: mover e aproximar a tela gastando pouco.
 * - Um desenho por quadro, mesmo que dois dedos mandem vários avisos (`queueCamera`).
 * - Em movimento, o mundo vira uma imagem na placa de vídeo, que só desliza e estica; ao parar, é redesenhado nítido.
 * - O fundo fica em folhas próprias (`#board-backdrop`), que deslizam no tamanho de uma repetição do desenho.
 */
Object.assign(BoardEditor, {
  MOVE_SETTLE: 170, // quanto tempo parada, em ms, até a tela ser redesenhada nítida
  BACKDROP_MAX: 600, // repetição maior do que isto, em px, não ganha folha que desliza: ela seria grande demais para a memória

  // A câmera mudou: aplica no próximo quadro
  queueCamera() {
    this._cameraQueued ||= requestAnimationFrame(() => {
      this._cameraQueued = 0;
      if (this.board) this.applyViewportTransform();
    });
  },

  // Tamanho da tela da Lousa, sem obrigar o navegador a medir de novo
  viewSize() {
    const live = this._live;
    if (live?.width) return [live.width, live.height];
    const vp = document.getElementById("board-viewport");
    return [vp?.clientWidth || 0, vp?.clientHeight || 0];
  },

  applyViewportTransform() {
    const world = document.getElementById("board-world");
    if (!world || !this.board) return;
    const { panX, panY, zoom } = this.board.viewport;
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    if (this._worldZoom !== zoom || this._zoomHost !== world) this.spreadZoom(world, zoom);
    this.markMoving(world);
    this.placeBackdrop();
    this.farPlace();
    this.renderZoomLabel();
    this.positionContextBar();
    this.placeLinkBadges?.();
    window.CadSketch?.S?.view.hook?.();
    this.cameraMoved();
  },

  // O zoom, para quem tem partes de tamanho fixo na tela: as regiões e as ferramentas do texto em edição. Posto no mundo
  // inteiro, obrigaria o navegador a rever todos os elementos a cada passo
  spreadZoom(world, zoom) {
    this._worldZoom = zoom;
    this._zoomHost = world;
    for (const { el, item } of this._live?.node.values() || []) this.setZoomOn(el, item);
  },
  setZoomOn(el, item) {
    if (item.type === "frame" || this.editingNodeId === item.id) el.style.setProperty("--board-zoom", this.board.viewport.zoom);
  },

  isCameraMoving() { return !!this._movingTimer; },

  markMoving(world) {
    if (!this._movingTimer) world.classList.add("is-moving");
    this.paceOn();
    clearTimeout(this._movingTimer);
    this._movingTimer = setTimeout(() => {
      this._movingTimer = 0;
      world.classList.remove("is-moving");
      this.placeBackdrop();
      if (this.isFar()) this.farWork();
      this.inkCheck();
    }, this.MOVE_SETTLE);
  },

  // Leva a câmera até `to` ({ panX, panY, zoom }). Se a pessoa mexer na tela no caminho, quem manda é ela
  animateCamera(to, ms = 360) {
    const { board } = this, from = { ...board.viewport }, [vw, vh] = this.viewSize(), began = performance.now();
    const set = view => { Object.assign(board.viewport, view); this.applyViewportTransform(); };
    const finish = () => { set(to); this.scheduleViewSave(); };
    if (this.shouldReduceBoardMotion?.()) return finish();
    const middle = v => [(vw / 2 - v.panX) / v.zoom, (vh / 2 - v.panY) / v.zoom], [ax, ay] = middle(from), [bx, by] = middle(to);
    let last = null;
    const step = (now) => {
      const v = board.viewport;
      if (this.board !== board || (last && (last.panX !== v.panX || last.panY !== v.panY || last.zoom !== v.zoom))) return;
      const t = Math.min(1, Math.max(0, now - began) / ms), k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      if (t >= 1) return finish();
      const z = from.zoom * (to.zoom / from.zoom) ** k;
      set({ zoom: z, panX: vw / 2 - (ax + (bx - ax) * k) * z, panY: vh / 2 - (ay + (by - ay) * k) * z });
      last = { ...board.viewport };
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },

  /* ---------- fundo ---------- */

  // As folhas do fundo: uma para cada tamanho de repetição do desenho. O papel (a cor) fica na própria tela
  backdropSheets(vp) {
    const key = [this.bgStyle, document.documentElement.classList.contains("dark"), this.backgroundSizeCss(this.bgStyle, 1)].join();
    let host = vp.querySelector(":scope > #board-backdrop");
    if (host && this._backdrop?.host === host && this._backdrop.key === key) return this._backdrop.sheets;
    if (!host) {
      host = document.createElement("div");
      host.id = "board-backdrop";
      host.setAttribute("aria-hidden", "true");
      vp.prepend(host);
      vp.classList.add("has-backdrop");
    }
    const draw = getComputedStyle(vp).getPropertyValue("--draw").trim(), images = [];
    let depth = 0, quote = "", from = 0;
    for (let i = 0; i <= draw.length; i++) {
      const c = draw[i];
      if (quote) { if (c === quote) quote = ""; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === "(") depth++;
      else if (c === ")") depth--;
      else if ((c === "," && !depth) || i === draw.length) { images.push(draw.slice(from, i).trim()); from = i + 1; }
    }
    const sizes = this.backgroundSizeCss(this.bgStyle, 1).split(", "), groups = new Map(); // tamanho → desenhos
    images.filter(image => image && image !== "none").forEach((image, i) => {
      const size = sizes[i % sizes.length];
      groups.set(size, [...(groups.get(size) || []), image]);
    });
    host.innerHTML = "";
    const sheets = [...groups].map(([size, list]) => {
      const el = document.createElement("div");
      el.style.backgroundImage = list.join(", ");
      host.appendChild(el);
      return { el, step: parseFloat(size), zoom: 0 };
    });
    this._backdrop = { host, key, sheets };
    return sheets;
  },

  placeBackdrop() {
    const vp = document.getElementById("board-viewport");
    if (!vp || !this.board) return;
    const { panX, panY, zoom } = this.board.viewport, moving = this.isCameraMoving();
    for (const sheet of this.backdropSheets(vp)) {
      const { el, step } = sheet, tile = step * zoom;
      if (this.presenting || tile > this.BACKDROP_MAX) {
        // Na apresentação quem anima a passagem é o CSS: posição e tamanho do desenho, sem voltas
        if (sheet.zoom !== -1) Object.assign(el.style, { transform: "", width: "", height: "" });
        sheet.zoom = -1;
        el.style.backgroundSize = `${tile.toFixed(2)}px ${tile.toFixed(2)}px`;
        el.style.backgroundPosition = `${panX}px ${panY}px`;
        continue;
      }
      // Um pouco maior ou menor que o desenhado: estica a folha. Passou disso, ou parou: desenha no tamanho certo
      const ratio = zoom / sheet.zoom;
      if (!(ratio > 0.8 && ratio < 1.25) || (!moving && ratio !== 1)) {
        sheet.zoom = zoom;
        el.style.backgroundPosition = "";
        el.style.backgroundSize = `${tile}px ${tile}px`;
        el.style.width = el.style.height = `calc(125% + ${Math.ceil(tile * 1.25)}px)`;
      }
      const back = v => ((v % tile) + tile) % tile - tile;
      el.style.transform = `translate(${back(panX)}px, ${back(panY)}px) scale(${zoom / sheet.zoom})`;
    }
  }
});
