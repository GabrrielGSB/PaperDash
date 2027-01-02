/**
 * A visão de longe. Quando a letra fica pequena demais para ler, ou quando há mais elementos à vista do que a página aguenta em
 * HTML, a Lousa vira uma pintura simples (board-far-paint.js) em um canvas.
 *
 * A pintura cobre a tela e uma folga em volta. Com a tela em movimento, ela só desliza e estica, sem ser refeita; ao mesmo
 * tempo, outra é pintada aos poucos no lugar novo, e as duas trocam. São só dois canvas, por causa da memória do celular.
 *
 * O elemento selecionado, o que está em edição e os que estão sendo animados continuam em HTML, por cima.
 */
Object.assign(BoardEditor, {
  FAR_ZOOM: 0.34, // abaixo disto a letra comum tem menos de 4,5 px
  FAR_FEW: 90, // com menos elementos do que isto à vista, o HTML dá conta em qualquer zoom
  HTML_MAX: (navigator.deviceMemory || 8) <= 4 ? 260 : 480, // elementos à vista em HTML; no modo "Mais bonito", mais (board-quality.js)
  FAR_MARGIN: 0.22, // folga de cada lado, em partes da tela
  FAR_NOW: 1500, // uma mudança que mexe com até tantos elementos é repintada na hora
  FAR_CELL: 16, // px do canvas: o quadradinho de farCull()
  // Quanto do centro de cada forma é cheio: a folga de cada lado, em partes do tamanho. Quem não está aqui não cobre ninguém
  FAR_COVER: { rect: 0, ellipse: 0.15, pill: 0.15, diamond: 0.25, hexagon: 0.15, parallelogram: 0.17 },
  _far: null, // { on, wanted, shown, spare, job, version, host }

  /* ---------- quando ---------- */

  chooseView() {
    const far = this._far, was = !!far?.wanted;
    if (this._hold) return was;
    let want = false;
    if (!this._customShapeDraft && !this._farBroken && this._live) {
      // Na apresentação o texto precisa ser lido: só uma região com elementos demais vira pintura
      const show = !!this.presenting, max = (was ? 0.75 : 1) * this.HTML_MAX * (show ? 3 : 1), { zoom } = this.board.viewport, seen = this.entriesIn(...this.viewBox(0), { limit: max }); // para não ficar indo e vindo, volta um pouco depois
      want = !seen || (!show && zoom < this.FAR_ZOOM * (was ? 1.12 : 1) && seen.length > this.FAR_FEW * (was ? 0.7 : 1));
    }
    if (want === was) return want;
    if (want) this.enterFar();
    else this._far.wanted = false;
    return want;
  },

  // Os elementos em HTML saem só quando a primeira pintura fica pronta
  isFar() { return !!this._far?.wanted; },

  enterFar() {
    const vp = document.getElementById("board-viewport");
    if (this._far?.host !== vp) {
      const make = () => {
        const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
        if (!ctx) this._farBroken = true;
        canvas.className = "board-far";
        canvas.style.display = "none";
        vp.insertBefore(canvas, document.getElementById("board-world"));
        return { canvas, ctx, panX: 0, panY: 0, zoom: 1, ratio: 1, mx: 0, my: 0, w: 0, h: 0, version: -1 };
      };
      this._far = { host: vp, on: false, wanted: false, shown: make(), spare: make(), job: null, version: 0 };
    }
    if (this._farBroken) return;
    this._far.wanted = true;
    this._far.version++;
    this.farWork();
  },

  // Volta ao HTML. Só com todos os elementos à vista já criados
  leaveFar() {
    const far = this._far;
    if (!far) return;
    Object.assign(far, { on: false, wanted: false, job: null });
    far.shown.canvas.style.display = far.spare.canvas.style.display = "none";
    far.shown.version = far.spare.version = -1;
    if (this.isChalkboard()) this.renderSmudges(this._live.svg);
  },

  /* ---------- mudanças ---------- */

  // Algo mudou e não se sabe onde: pinta de novo, aos poucos
  farChanged() {
    this._farGone = null;
    if (!this._far?.wanted) return;
    clearTimeout(this._far.late);
    this._far.late = 0;
    this._far.version++;
    this.farWork();
  },

  // Mudou só nestas regiões da Lousa: [[x0, y0, x1, y1], ...]
  farTouched(boxes) {
    const far = this._far;
    if (this._farGone) { boxes = [...boxes, ...this._farGone]; this._farGone = null; }
    if (!far?.wanted || !boxes.length) return;
    const all = [Infinity, Infinity, -Infinity, -Infinity], { shown } = far;
    for (const b of boxes) if (b[0] === b[0]) { all[0] = Math.min(all[0], b[0]); all[1] = Math.min(all[1], b[1]); all[2] = Math.max(all[2], b[2]); all[3] = Math.max(all[3], b[3]); }
    if (!(all[2] >= all[0])) return;
    const pad = 30 + 4 / this.board.viewport.zoom, region = [all[0] - pad, all[1] - pad, all[2] + pad, all[3] + pad];
    if (far.on && !far.job && shown.version !== far.version) return this.farWork(); // a pintura inteira já vai recomeçar, com a mudança
    const list = far.on ? this.entriesIn(...region, { limit: this.FAR_NOW }) : null;
    if (!list) {
      // Gente demais para repintar a cada passo de um arraste: de tempos em tempos, e no fim
      if (!this.interaction || !far.on) return this.farChanged();
      far.late ||= setTimeout(() => { far.late = 0; this.farChanged(); }, 220);
      return;
    }
    this.farPaintRegion(shown, region, this.farSort(list));
    if (far.job) (far.job.late ||= []).push(region); // e na que está sendo feita, quando ela acabar
  },

  // Mudou quem está selecionado
  syncFarSelection(live) {
    const before = this._farPicked || [], now = this.selectedItems, boxes = [];
    this._farPicked = now;
    if (before !== now) {
      const key = s => `${s.kind}:${s.id}`, was = new Set(before.map(key)), is = new Set(now.map(key));
      for (const s of [...before, ...now]) {
        if (was.has(key(s)) === is.has(key(s))) continue;
        const e = this.entryOf(s.kind, s.id);
        if (e) boxes.push([e.x0, e.y0, e.x1, e.y1]);
      }
      this.farTouched(boxes);
    }
    const wanted = this.wantedFar();
    this._depth = this.depthReader();
    this.dropOthers(live, new Set(wanted));
    this.paintEntries(live, wanted);
    this._depth = null;
  },

  /* ---------- pintar ---------- */

  // Altura de cada um. A seta de um bloco de código, que de perto fica logo abaixo dele, aqui não faz diferença
  farSort(entries) {
    const rank = new Map(this.layers().map((l, i) => [l.id, i])), z = e => (rank.get(e.item.layer) || 0) * this.LAYER_SPAN + (e.item.z || 0);
    return entries.map(e => [z(e), e]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
  },

  // Todos os elementos, do de baixo para o de cima. Refeita só quando a altura de alguém muda (ensureDepth) ou alguém volta para
  // a Lousa; quem é novo entra no fim, e quem saiu fica sem lugar e é pulado
  farOrder() {
    const had = this._order;
    if (had && had.stamp === this._depthStamp && had.board === this.board.board_id) return had.list;
    const layers = this.layers(), rank = new Map(layers.map((l, i) => [l.id, i])), rows = layers.map(() => []);
    for (const kind of ["node", "stroke", "cad", "arrow"]) for (const e of this.listIndex(kind).entries) if (e.x0 === e.x0) rows[rank.get(e.item.layer) || 0].push(e);
    // Setas presas a blocos sem ordem manual pintam logo abaixo do bloco ligado (mesma regra do depthReader, em O(N))
    const effZ = (e, layerIdx) => {
      let z = e.item.z || 0;
      if (e.kind !== "arrow" || e.item.manualOrder || !(e.item.startBind || e.item.endBind)) return z;
      for (const bind of [e.item.startBind, e.item.endBind]) {
        const n = bind?.nodeId && this.nodeById(bind.nodeId);
        if (n && (rank.get(n.layer) || 0) === layerIdx) z = Math.min(z, (n.z || 0) - 0.5);
      }
      return z;
    };
    const list = [];
    for (let li = 0; li < rows.length; li++) {
      const row = rows[li];
      let top = 0;
      for (const e of row) if (e.item.z > top) top = e.item.z;
      if (top > row.length * 6 + 1000) { row.sort((a, b) => effZ(a, li) - effZ(b, li)); for (const e of row) list.push(e); continue; }
      // As alturas são inteiros quase sem buraco: pôr cada um na sua casa é bem mais rápido que ordenar
      const slots = new Array(Math.floor(top) + 1), under = new Map(), extra = [];
      for (const e of row) {
        const ez = effZ(e, li);
        if (ez < (e.item.z || 0)) {
          const at = Math.max(0, Math.ceil(ez));
          let u = under.get(at);
          if (!u) under.set(at, u = []);
          u.push(e);
          continue;
        }
        const at = Math.floor(ez) || 0;
        if (slots[at]) extra.push(e); else slots[at] = e;
      }
      for (let i = 0; i < slots.length; i++) {
        const u = under.get(i);
        if (u) for (const e of u) list.push(e);
        if (slots[i]) list.push(slots[i]);
      }
      for (const e of extra) list.push(e);
    }
    this._order = { stamp: this._depthStamp, board: this.board.board_id, list, top: list.length ? list[list.length - 1].item.z : 0 };
    return list;
  },

  // Quem não entra na pintura, porque está em HTML por cima
  farSkips() { return new Set([...[...this.pinnedNodes()].map(id => this.entryOf("node", id)), ...this.guestEntries()]); },

  // No meio de uma animação, quem ainda não entrou em cena não é pintado. Na apresentação, nem a borda das regiões
  farAbsent(e) {
    if (this.presenting && e.item.type === "frame") return true;
    const p = this._animPoseActive && this._animPose?.[{ node: "nodes", arrow: "arrows", stroke: "strokes", cad: "cadShapes" }[e.kind]].get(e.id);
    return !!p && (p.opacity < 0.02 || p.drawProgress < 0.02);
  },

  farCamera(pic) {
    const k = pic.ratio * pic.zoom;
    pic.ctx.setTransform(k, 0, 0, k, (pic.panX + pic.mx) * pic.ratio, (pic.panY + pic.my) * pic.ratio);
  },

  farPaintRegion(pic, box, entries) {
    const { ctx } = pic, brush = this.farBrush(ctx, pic.zoom), skips = this.farSkips(), k = pic.ratio * pic.zoom;
    // Em pontos inteiros da tela: a borda da região não pode ficar meio apagada
    const ox = (pic.panX + pic.mx) * pic.ratio, oy = (pic.panY + pic.my) * pic.ratio, down = (v, o) => (Math.floor(v * k + o) - o) / k, up = (v, o) => (Math.ceil(v * k + o) - o) / k;
    const x0 = down(box[0], ox), y0 = down(box[1], oy), x1 = up(box[2], ox), y1 = up(box[3], oy);
    ctx.save();
    this.farCamera(pic);
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    for (const e of entries) if (!this.isHidden(e.item) && !skips.has(e) && !this.farAbsent(e)) this.paintFar(brush, e.kind, e.item);
    ctx.restore();
  },

  // Começa uma pintura para a câmera de agora. O pedaço que a atual já tem, no mesmo zoom, é copiado
  farStart() {
    const far = this._far, pic = far.spare, { shown } = far, [vw, vh] = this.viewSize(), { panX, panY, zoom } = this.board.viewport;
    const ratio = this.farRatio(), mx = Math.round(vw * this.FAR_MARGIN), my = Math.round(vh * this.FAR_MARGIN);
    const w = Math.round((vw + mx * 2) * ratio), h = Math.round((vh + my * 2) * ratio);
    if (pic.canvas.width !== w || pic.canvas.height !== h) { pic.canvas.width = w; pic.canvas.height = h; }
    Object.assign(pic, { panX, panY, zoom, ratio, mx, my, w: vw + mx * 2, h: vh + my * 2, version: far.version });
    pic.ctx.setTransform(1, 0, 0, 1, 0, 0);
    pic.ctx.clearRect(0, 0, w, h);
    let regions = [[0, 0, w, h]]; // em px do canvas
    if (far.on && shown.version === far.version && shown.zoom === zoom && shown.canvas.width === w && shown.canvas.height === h && shown.ratio === ratio) {
      // Anda um número inteiro de pontos, para a cópia não borrar
      const dx = Math.round((panX - shown.panX) * ratio), dy = Math.round((panY - shown.panY) * ratio);
      if (Math.abs(dx) < w * 0.8 && Math.abs(dy) < h * 0.8) {
        pic.panX = shown.panX + dx / ratio;
        pic.panY = shown.panY + dy / ratio;
        pic.ctx.drawImage(shown.canvas, dx, dy);
        regions = [];
        if (dy) regions.push(dy > 0 ? [0, 0, w, dy] : [0, h + dy, w, h]);
        if (dx) regions.push(dx > 0 ? [0, Math.max(0, dy), dx, Math.min(h, h + dy)] : [w + dx, Math.max(0, dy), w, Math.min(h, h + dy)]);
      }
    }
    const k = ratio * zoom, ox = (pic.panX + mx) * ratio, oy = (pic.panY + my) * ratio;
    far.job = { pic, version: far.version, skips: this.farSkips(), brush: this.farBrush(pic.ctx, zoom), regions: regions.map(([x0, y0, x1, y1]) => ({ px: [x0, y0, x1, y1], box: [(x0 - ox) / k, (y0 - oy) / k, (x1 - ox) / k, (y1 - oy) / k] })), list: null, at: 0 };
  },

  // Tira da lista quem está inteiro debaixo de outros. Em uma pilha de milhares, sobram uns poucos. Vai de cima para baixo, por
  // um mapa de quadradinhos já cobertos. Devolve true se terminou
  farCull(job, px, end) {
    const { list, pic } = job, C = this.FAR_CELL, W = Math.ceil((px[2] - px[0]) / C), H = Math.ceil((px[3] - px[1]) / C);
    const c = job.cull ||= { at: list.length - 1, map: new Uint8Array(W * H), keep: [] }, { map } = c, k = pic.ratio * pic.zoom, ox = (pic.panX + pic.mx) * pic.ratio - px[0], oy = (pic.panY + pic.my) * pic.ratio - px[1], posing = this._animPoseActive || !!this.presenting;
    for (; c.at >= 0; c.at--) {
      if (!(c.at & 255) && performance.now() > end) return false;
      const e = list[c.at];
      if (this.isHidden(e.item) || (job.skips.size && job.skips.has(e)) || (posing && this.farAbsent(e))) continue;
      const x0 = Math.max(0, Math.floor((e.x0 * k + ox - 2) / C)), y0 = Math.max(0, Math.floor((e.y0 * k + oy - 2) / C)), x1 = Math.min(W - 1, Math.floor((e.x1 * k + ox + 2) / C)), y1 = Math.min(H - 1, Math.floor((e.y1 * k + oy + 2) / C));
      if (!(x0 <= x1 && y0 <= y1)) continue;
      if ((x1 - x0 + 1) * (y1 - y0 + 1) < 2000) {
        let under = true;
        for (let y = y0; under && y <= y1; y++) for (let x = x0, at = y * W + x0; x <= x1; x++, at++) if (!map[at]) { under = false; break; }
        if (under) continue;
      }
      c.keep.push(e);
      const n = e.item, inset = e.kind === "node" && !n.angle ? this.FAR_COVER[n.type] ?? (n.type.startsWith("cpp") ? 0 : null) : null;
      if (inset === null) continue;
      if (inset !== null && !n.type.startsWith("cpp")) { const { noFill, fillOpacity } = this.getNodeShapeStyleProps(n); if (noFill || fillOpacity < 1) continue; }
      const corner = 6 * k + 1, ix = n.w * inset * k + corner, iy = n.h * inset * k + corner;
      const a0 = Math.max(0, Math.ceil((n.x * k + ox + ix) / C)), b0 = Math.max(0, Math.ceil((n.y * k + oy + iy) / C)), a1 = Math.min(W, Math.floor(((n.x + n.w) * k + ox - ix) / C)), b1 = Math.min(H, Math.floor(((n.y + n.h) * k + oy - iy) / C));
      if (a1 > a0) for (let y = b0; y < b1; y++) map.fill(1, y * W + a0, y * W + a1);
    }
    job.list = c.keep.reverse();
    job.cull = null;
    return true;
  },

  // Pinta por `ms`, e no máximo far.quota elementos: a placa só desenha depois que o script acaba, e esse tempo não aparece no
  // relógio daqui. Devolve true se terminou
  farStep(ms) {
    const far = this._far, { job } = far, end = performance.now() + ms, { ctx } = job.pic;
    let left = far.quota ||= 500;
    far.used = 0;
    while (job.regions.length) {
      const { box, px } = job.regions[0];
      if (!job.list) {
        const pad = 30, some = this.entriesIn(box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad, { limit: 6000 });
        job.list = some ? this.farSort(some) : this.farOrder();
        job.at = 0;
        job.crowd = job.list.length > this.FAR_NOW;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.rect(px[0], px[1], px[2] - px[0], px[3] - px[1]);
        ctx.clip();
        this.farCamera(job.pic);
      }
      if (job.crowd) {
        if (!this.farCull(job, px, end)) return false;
        job.crowd = false;
      }
      const posing = this._animPoseActive || !!this.presenting, { list, brush, skips } = job, [x0, y0, x1, y1] = [box[0] - 30, box[1] - 30, box[2] + 30, box[3] + 30];
      for (; job.at < list.length; job.at++) {
        if (left <= 0 || (!(job.at & 31) && performance.now() > end)) return false;
        const e = list[job.at];
        if (!(e.x0 <= x1 && e.x1 >= x0 && e.y0 <= y1 && e.y1 >= y0) || this.isHidden(e.item) || (skips.size && skips.has(e)) || (posing && this.farAbsent(e))) continue;
        this.paintFar(brush, e.kind, e.item);
        left--;
        far.used++;
      }
      ctx.restore();
      job.list = null;
      job.regions.shift();
    }
    return true;
  },

  farSwap() {
    const far = this._far, { pic, late } = far.job;
    far.job = null;
    for (const region of late || []) {
      const list = this.entriesIn(...region, { limit: this.FAR_NOW });
      if (!list) { far.version++; break; }
      this.farPaintRegion(pic, region, this.farSort(list));
    }
    far.spare = far.shown;
    far.shown = pic;
    far.on = true;
    pic.canvas.style.width = `${pic.w}px`;
    pic.canvas.style.height = `${pic.h}px`;
    this.farPlace();
    pic.canvas.style.display = "";
    far.spare.canvas.style.display = "none";
  },

  // Põe a pintura no lugar da câmera de agora
  farPlace() {
    const pic = this._far?.shown;
    if (!pic || !this._far.on) return;
    const { panX, panY, zoom } = this.board.viewport, k = zoom / pic.zoom;
    pic.canvas.style.transform = `translate(${panX - k * (pic.panX + pic.mx)}px, ${panY - k * (pic.panY + pic.my)}px) scale(${k})`;
  },

  // A pintura ainda serve? Em movimento, aguenta esticar um pouco e sair do lugar até perto da folga
  farFits() {
    const far = this._far, pic = far.shown, { panX, panY, zoom } = this.board.viewport, [vw, vh] = this.viewSize(), k = zoom / pic.zoom;
    if (!far.on || pic.version !== far.version) return false;
    const left = panX - k * (pic.panX + pic.mx), top = panY - k * (pic.panY + pic.my), slack = this.isCameraMoving() ? 0.35 : 0.6;
    const covers = left <= -pic.mx * slack && top <= -pic.my * slack && left + pic.w * k >= vw + pic.mx * slack && top + pic.h * k >= vh + pic.my * slack;
    if (!this.isCameraMoving() && pic.ratio !== this.farRatio()) return false; // em movimento ela pode ter menos pontos
    return covers && (this.isCameraMoving() ? k > 0.75 && k < 1.35 : k === 1);
  },

  farWork() {
    this._farRaf ||= requestAnimationFrame(now => {
      this._farRaf = 0;
      const far = this._far, took = now - (far?.last || 0);
      if (far) far.last = now;
      // O quadro anterior demorou? Menos elementos neste. Sobrou tempo? Mais
      if (far?.used && took < 1500) far.quota = took > 30 ? Math.max(80, far.quota * 0.6) : took < 21 && far.used > far.quota * 0.9 ? Math.min(2500, far.quota * 1.2) : far.quota;
      if (!far?.wanted || !this.board || !far.host.isConnected) return;
      if (far.job && far.job.version !== far.version && far.on) far.job = null; // mudou no meio: começa outra
      if (!far.job) {
        if (this.farFits()) return;
        this.farStart();
      }
      if (this.farStep(this.isCameraMoving() || this.interaction ? 5 : 11)) {
        const first = !far.on;
        this.farSwap();
        if (first) {
          this.paintView(); // agora os elementos em HTML podem sair
          if (this.isChalkboard()) this.renderSmudges(this._live.svg);
        }
      }
      this.farWork();
    });
  },

  /* ---------- tocar ---------- */

  // Para os comandos de voz: de longe, os elementos são uma pintura, e a página não diz onde eles estão
  isEmptyAt(clientX, clientY) {
    return !this.isFar() || !this.farHit(clientX, clientY);
  },

  // O elemento de cima sob um ponto da tela: { kind, id }, ou null
  farHit(clientX, clientY) {
    const at = this.screenToWorld(clientX, clientY), zoom = this.board.viewport.zoom, tol = 7 / zoom;
    for (const kind of ["node", "arrow", "stroke", "cad"]) this.listIndex(kind);
    const near = this.farSort(this.entriesIn(at.x - tol, at.y - tol, at.x + tol, at.y + tol).filter(e => !this.isHidden(e.item)));
    for (let i = near.length - 1; i >= 0; i--) {
      const { kind, item, id } = near[i];
      if (kind === "node" ? this.isPointInNodeBox(at, item) : kind === "arrow" ? this.isPointNearArrow(at, item, tol) : kind === "stroke" ? this.isPointNearStroke(at, item, tol) : this.isPointNearCadShape(at, item, tol)) return { kind, id };
    }
    return null;
  },

  // Aproxima até o elemento caber bem na tela
  flyToItem(kind, id) {
    const e = this.entryOf(kind, id), [vw, vh] = this.viewSize();
    if (!e || !vw) return;
    const w = e.x1 - e.x0, h = e.y1 - e.y0, zoom = Math.min(1, Math.max(0.01, Math.min(vw * 0.6 / Math.max(1, w), vh * 0.6 / Math.max(1, h))));
    this.animateCamera({ zoom, panX: vw / 2 - (e.x0 + e.x1) / 2 * zoom, panY: vh / 2 - (e.y0 + e.y1) / 2 * zoom });
  },

  // Uma pintura pronta de uma região, para miniaturas e exportação. scale: px da imagem por px da Lousa
  farSnapshot(box, scale, { board = this.board } = {}) {
    const canvas = document.createElement("canvas"), kept = this.board;
    canvas.width = Math.max(1, Math.round((box.maxX - box.minX) * scale));
    canvas.height = Math.max(1, Math.round((box.maxY - box.minY) * scale));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, -box.minX * scale, -box.minY * scale);
    try {
      this.board = board;
      const rank = new Map(this.layers().map((l, i) => [l.id, i])), brush = this.farBrush(ctx, scale, { selection: false }), all = [];
      for (const [kind, list] of this.elementLists(board)) for (const item of list) {
        if (this.isHidden(item)) continue;
        const b = this.getElementBox(kind, item);
        if (b && b.minX <= box.maxX && b.maxX >= box.minX && b.minY <= box.maxY && b.maxY >= box.minY) all.push([(rank.get(item.layer) || 0) * this.LAYER_SPAN + (item.z || 0), kind, item]);
      }
      for (const [, kind, item] of all.sort((a, b) => a[0] - b[0])) this.paintFar(brush, kind, item);
    } finally { this.board = kept; }
    return canvas;
  }
});
