/**
 * O giz e as manchas do apagador viram imagem. Um traço de giz são dez riscos com textura e falhas, e o navegador os pintaria de
 * novo a cada mudança em volta. Aqui cada traço é pintado uma vez, em um canvas só dele, do tamanho certo para o zoom, e a página
 * só mostra essa imagem. São as mesmas camadas do SVG (penLayers() e smudgeLayers()), então a aparência é a mesma.
 *
 * Continuam em SVG: o que vai para um PNG, um vídeo ou uma miniatura, e o traço que está sendo animado.
 */
Object.assign(BoardEditor, {
  INK_POINTS: 3e6, // tamanho máximo de uma imagem, em pontos; um traço enorme fica com menos nitidez
  _inkQueue: new Set(), // imagens à espera: { canvas, item, root, smudge, scale }
  _inkRaf: 0,

  inkAsPicture(s) {
    return s.pen === "chalk" && s.points?.length > 1 && !this._hold && !this._plainInk && !(this._animPoseActive && this._animPose?.strokes.has(s.id));
  },

  // O traço como imagem. Até ela ficar pronta, aparece um risco liso
  inkHTML(s) {
    const hex = this.resolveStrokeHex(s.colorId, s.colorTheme), w = Number(s.width) || 3;
    const plain = `<path class="board-ink-plain" d="${this.strokePath(s)}" fill="none" stroke="${hex}" stroke-opacity="0.75" stroke-width="${w * 1.8}" stroke-linejoin="round" />`;
    return `<div class="board-ink" data-ink="${hex} ${w} ${s.seed || ""}"><svg overflow="visible" width="1" height="1">${this.strokeHTML(s, plain)}</svg><canvas width="0" height="0"></canvas></div>`;
  },

  // Pontos por px da Lousa que a tela pede agora. Em degraus, para um zoom pequeno não repintar tudo
  inkScale() {
    const need = this.board.viewport.zoom * Math.min(this.liteLevel() >= 3 ? 1.25 : 2, window.devicePixelRatio || 1);
    return 2 ** (Math.ceil(Math.log2(need) * 2 - 0.05) / 2);
  },

  // Traços recém-postos na página: o que couber agora é pintado já, e o resto nos próximos quadros
  inkFresh(list) {
    for (const one of list) {
      if (one.kind !== "stroke" || !one.el.classList.contains("board-ink")) continue;
      one.ink = { canvas: one.el.lastElementChild, item: one.item, root: one.el, smudge: false, scale: 0 };
      this._inkQueue.add(one.ink);
    }
    if (this._inkQueue.size) this.inkWork(6);
  },

  // O zoom parou: refaz as imagens que ficaram pequenas demais, ou bem maiores do que o necessário
  inkCheck() {
    if (!this._live || !this.board) return;
    const scale = this.inkScale(), inks = [...this._live.stroke.values()].map(one => one.ink).filter(Boolean);
    for (const ink of [...inks, ...this._smudgeInks?.values() || []]) if (scale > ink.scale || scale < ink.scale / 2.5) this._inkQueue.add(ink);
    if (this._inkQueue.size) this.inkWork(0);
  },

  inkWork(ms) {
    const end = performance.now() + ms;
    for (const ink of this._inkQueue) {
      if (performance.now() > end) break;
      this._inkQueue.delete(ink);
      if (ink.root.isConnected) this.paintInk(ink);
    }
    if (this._inkQueue.size) this._inkRaf ||= requestAnimationFrame(() => {
      this._inkRaf = 0;
      this.inkWork(this.isCameraMoving() || this.interaction ? 4 : 10);
    });
  },

  paintInk(ink) {
    const { canvas, item: s, smudge } = ink, w = Number(s.width) || 3, color = this.resolveStrokeHex(s.colorId, s.colorTheme), want = this.inkScale();
    const pad = smudge ? (s.kind === "wipe" ? w / 2 + 4 : w * 2.2 + (Number(s.reach) || 30) * 1.35) : w * 2.1 + 2;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of s.points) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const scale = Math.min(want, Math.sqrt(this.INK_POINTS / ((x1 - x0) * (y1 - y0))), 4096 / (x1 - x0), 4096 / (y1 - y0));
    const W = Math.max(1, Math.ceil((x1 - x0) * scale)), H = Math.max(1, Math.ceil((y1 - y0) * scale));
    canvas.width = W;
    canvas.height = H;
    canvas.style.cssText = `left:${x0}px; top:${y0}px; width:${W / scale}px; height:${H / scale}px;`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return; // sem memória: fica o risco liso
    ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    ctx.lineJoin = "round";
    for (const l of smudge ? this.smudgeLayers(s, color) : this.penLayers(s, color)) {
      ctx.globalAlpha = l.opacity ?? 1;
      ctx.strokeStyle = this.inkPaint(ctx, l.kind, l.color);
      ctx.lineWidth = l.width;
      ctx.lineCap = l.cap || "round";
      ctx.setLineDash(l.dash || []);
      ctx.stroke(new Path2D(l.d));
    }
    ink.scale = want;
    ink.root.classList.add("is-done");
  },

  // O grão do quadro como tinta do canvas, preso às coordenadas da Lousa como no SVG
  _inkPaints: new Map(),
  inkPaint(ctx, kind, color) {
    if (!kind) return color;
    const tile = this.chalkTile(kind, color);
    let paint = this._inkPaints.get(tile.id);
    if (!paint) {
      paint = ctx.createPattern(tile.canvas, "repeat");
      paint.setTransform(new DOMMatrix().scale(this.CHALK_TILE / tile.canvas.width));
      this._inkPaints.set(tile.id, paint);
    }
    return paint;
  },

  // Devolve a memória na hora: alguns navegadores demoram a recolher um canvas que saiu da página
  freeInk(ink) {
    if (!ink) return;
    this._inkQueue.delete(ink);
    ink.canvas.width = ink.canvas.height = 0;
  },

  /* ---------- manchas do apagador ---------- */

  _smudgeInks: null, // chave da mancha → imagem

  // As manchas à vista, por baixo de tudo. list: as da Lousa, na ordem
  paintSmudges(world, list) {
    let host = world.querySelector(":scope > .board-smudges");
    if (host && host.tagName !== "DIV") { host.remove(); host = null; }
    if (!host) {
      host = document.createElement("div");
      host.className = "board-smudges";
      world.prepend(host);
      this._smudgeInks = new Map();
    }
    const theme = this.isDarkMode(), had = this._smudgeInks, next = this._smudgeInks = new Map(), order = [];
    for (const s of list) {
      const key = `${s.id}:${s.level}:${s.points.length}:${theme}`;
      let ink = had.get(key);
      if (ink) had.delete(key);
      else {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 0;
        ink = { canvas, item: s, root: canvas, smudge: true, scale: 0 };
        this._inkQueue.add(ink);
      }
      next.set(key, ink);
      order.push(ink.canvas);
    }
    if (order.length !== host.children.length || order.some((el, i) => host.children[i] !== el)) host.replaceChildren(...order);
    for (const ink of had.values()) this.freeInk(ink);
    if (this._inkQueue.size) this.inkWork(8);
  }
});
