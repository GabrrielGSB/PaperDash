/**
 * O desenho simples de cada elemento, em canvas, para a visão de longe (board-far.js), as miniaturas e o PNG de lousas enormes.
 * Forma, cor e contorno são os do elemento; o texto é escrito se der para ler, e vira linhas se não der. Todo tipo novo de
 * elemento precisa aparecer aqui: sem isso, ele sai como um cartão liso.
 */
Object.assign(BoardEditor, {
  FAR_READ: 6.5, // letra menor do que isto, em px de tela, vira linha
  FAR_PICTURE: 320, // lado maior das imagens guardadas para a visão de longe, em px

  // A cor de destaque dos blocos de C/C++, a mesma da faixa do título de cada um
  FAR_CPP_HUES: {
    "cpp-input": "#10b981", "cpp-output": "#f59e0b", "cpp-op": "#0ea5e9", "cpp-matrix": "#8b5cf6", "cpp-func": "#6366f1", cpp: "#64748b", "cpp-class": "#6366f1", "cpp-if": "#f59e0b", "cpp-switch": "#f97316",
    "cpp-for": "#14b8a6", "cpp-while": "#14b8a6", "cpp-do-while": "#14b8a6", "cpp-global": "#64748b", "cpp-random": "#ec4899", "cpp-cast": "#06b6d4", "cpp-delay": "#f43f5e", "cpp-struct": "#6366f1", "cpp-string": "#84cc16",
    "cpp-math": "#3b82f6", "cpp-map": "#a855f7", "cpp-set": "#d946ef", "cpp-vector": "#8b5cf6", "cpp-stdin": "#10b981", "cpp-plot": "#0ea5e9", "cpp-csv": "#22c55e", "cpp-group": "#6366f1", "cpp-ternary": "#f59e0b", "cpp-adapter": "#6366f1"
  },

  // O que não muda de um elemento para o outro em uma pintura. zoom: px de tela por px da Lousa
  farBrush(ctx, zoom, { selection = true } = {}) {
    const dark = this.isDarkMode(), inks = new Map(), palettes = new Map();
    return {
      ctx, zoom, dark, selection,
      hair: 0.7 / zoom, // a linha mais fina que ainda aparece
      ink: (id, theme) => { const k = theme ? `${id || "ink"}|${theme}` : (id || "ink"); let v = inks.get(k); if (!v) inks.set(k, v = this.resolveStrokeHex(id || "ink", theme)); return v; },
      palette: (id, theme) => { const k = theme ? `${id || "neutral"}|${theme}` : (id || "neutral"); let v = palettes.get(k); if (!v) palettes.set(k, v = this.resolveNodePalette(id, theme)); return v; }
    };
  },

  paintFar(brush, kind, item) {
    const { ctx } = brush;
    ctx.globalAlpha = 1;
    if (kind === "stroke") this.farStroke(brush, item);
    else if (kind === "arrow") this.farArrow(brush, item);
    else if (kind === "cad") this.farCad(brush, item);
    else if (item.angle) {
      ctx.save();
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.angle * Math.PI / 180);
      ctx.translate(-item.x - item.w / 2, -item.y - item.h / 2);
      this.farNode(brush, item);
      ctx.restore();
    } else this.farNode(brush, item);
  },

  /* ---------- traços, setas e desenhos ---------- */

  farLine(ctx, pts, step = 1) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = step; i < pts.length - 1; i += step) ctx.lineTo(pts[i][0], pts[i][1]);
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0] + (pts.length === 1 ? 0.1 : 0), last[1]);
  },

  farStroke(brush, s) {
    const { ctx, zoom } = brush, pts = s.points;
    if (!pts?.length || this.isSmudge(s)) return;
    const entry = this._ix?.lists.stroke?.map.get(s.id), size = entry ? Math.max(entry.x1 - entry.x0, entry.y1 - entry.y0) * zoom : 200;
    const w = Number(s.width) || 3, REACH = { marker: 5, brush: 1.5, nib: 1.2, chalk: 1.7, neon: 1.6 };
    this.farLine(ctx, pts, Math.max(1, Math.ceil(pts.length / Math.max(2, size / 2.5))));
    ctx.lineCap = s.pen === "marker" ? "butt" : "round";
    ctx.lineJoin = "round";
    if (brush.selection && this.isItemSelected("stroke", s.id)) this.farHalo(brush, w + 6);
    ctx.strokeStyle = brush.ink(s.colorId, s.colorTheme);
    if (s.pen === "neon" && size > 14) { ctx.globalAlpha = 0.25; ctx.lineWidth = w * 4; ctx.stroke(); }
    ctx.globalAlpha = s.pen === "marker" ? 0.38 : s.pen === "chalk" ? 0.8 : s.pen === "pencil" ? 0.75 : 1;
    ctx.lineWidth = Math.max(brush.hair, w * (REACH[s.pen] || 1));
    const dash = size > 24 && (s.pen === "dashed" ? [w * 3, w * 2.8] : s.pen === "dotted" ? [0.01, w * 2.9] : null);
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    if (dash) ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  },

  farHalo({ ctx }, width) {
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.globalAlpha = 1;
  },

  farArrow(brush, a) {
    const { ctx, zoom } = brush, sw = a.width || 2.5, long = (Math.abs(a.x2 - a.x1) + Math.abs(a.y2 - a.y1)) * zoom;
    const noHead = !!(a.noHead || a.style === "line" || this.NO_HEAD_BLOCKS.has(this.nodeById(a.startBind?.nodeId)?.type) || this.NO_HEAD_BLOCKS.has(this.nodeById(a.endBind?.nodeId)?.type));
    const pts = long < 6 ? [[a.x1, a.y1], [a.x2, a.y2]] : a.style === "elbow" ? this.getElbowPoints(a) : a.style === "curved" ? this.getCurveGeometry(a).samples : [[a.x1, a.y1], [a.x2, a.y2]];
    const inStart = long >= 6 ? this.boundArrowInsetPoint(a, "startBind", noHead) : null;
    const inEnd = long >= 6 ? this.boundArrowInsetPoint(a, "endBind", noHead) : null;
    const drawPts = (inStart || inEnd) ? [...(inStart ? [inStart] : []), ...pts, ...(inEnd ? [inEnd] : [])] : pts;
    this.farLine(ctx, drawPts);
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    if (brush.selection && this.isItemSelected("arrow", a.id)) this.farHalo(brush, Math.max(8, sw + 6));
    const color = brush.ink(a.colorId || "ink", a.colorTheme), dash = (a.dashed || a.style === "dashed") && long > 16;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(brush.hair, sw);
    if (dash) ctx.setLineDash([7 * sw / 2.5, 5 * sw / 2.5]);
    ctx.stroke();
    if (dash) ctx.setLineDash([]);
    if (long > 12 && !noHead) {
      // A ponta, na direção do último trecho que tem comprimento
      let i = pts.length - 2;
      while (i > 0 && Math.hypot(pts[pts.length - 1][0] - pts[i][0], pts[pts.length - 1][1] - pts[i][1]) < 1) i--;
      const [x, y] = pts[pts.length - 1], turn = Math.atan2(y - pts[i][1], x - pts[i][0]), size = sw * 5, c = Math.cos(turn), s = Math.sin(turn);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - size * c + size * 0.42 * s, y - size * s - size * 0.42 * c);
      ctx.lineTo(x - size * c - size * 0.42 * s, y - size * s + size * 0.42 * c);
      ctx.fill();
    }
    const label = a.tailText || a.style === "labeled" ? this.getArrowTailLabelGeometry(a) : null;
    if (!label?.hasText || label.boxH * zoom < 3) return;
    ctx.fillStyle = brush.dark ? "#0f172a" : "#ffffff";
    ctx.fillRect(label.minX, label.minY, label.boxW, label.boxH);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(brush.hair, 1.4);
    ctx.strokeRect(label.minX, label.minY, label.boxW, label.boxH);
    this.farText(brush, { text: label.displayText, x: label.minX + 5, y: label.minY + 3, w: label.boxW - 10, h: label.boxH - 6, size: 12, color, align: "center", valign: "middle" });
  },

  farCad(brush, c) {
    const { ctx } = brush, sw = Number(c.width) || 2;
    ctx.beginPath();
    const loop = c.cadKind === "sketch" ? c.loop : null;
    if (loop?.type === "circle") ctx.arc(loop.cx, -loop.cy, Math.max(0.1, loop.r), 0, Math.PI * 2);
    else if (c.cadKind === "circle") ctx.arc(c.cx, c.cy, Math.max(0.1, Math.abs(c.r || 0)), 0, Math.PI * 2);
    else {
      const pts = c.cadKind === "arc" ? this.sampleCadArcPoints(c, 24) : null, segs = pts ? pts.slice(1).map((p, i) => [...pts[i], ...p]) : this.getCadShapeSegments(c);
      let ex = NaN, ey = NaN;
      for (const [x1, y1, x2, y2] of segs) {
        if (x1 !== ex || y1 !== ey) ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ex = x2;
        ey = y2;
      }
    }
    ctx.lineCap = ctx.lineJoin = "round";
    if (brush.selection && this.isItemSelected("cad", c.id)) this.farHalo(brush, sw + 6);
    ctx.strokeStyle = brush.ink(c.colorId || "ink", c.colorTheme);
    ctx.lineWidth = Math.max(brush.hair, sw);
    const dash = loop?.centerline ? [16, 4, 3, 4] : loop?.construction ? [6, 5] : c.dashed ? [7, 5] : null;
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    if (dash) ctx.setLineDash([]);
  },

  /* ---------- blocos ---------- */

  farRound(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (r > 0 && ctx.roundRect) ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    else ctx.rect(x, y, w, h);
  },

  farNode(brush, n) {
    const { ctx, zoom } = brush, { x, y, w, h, type } = n, size = Math.max(w, h) * zoom;
    if (type === "frame") return this.farFrame(brush, n);
    if (type === "image") this.farImage(brush, n);
    else if (type === "spice-symbol") this.farSvg(brush, n, `s:${n.color}:${n.inkColor}:${n.rot}:${n.flipX}:${n.flipY}:${n.viewBox}`, n.svgBody || "", () => {
      const ink = n.inkColor ? this.resolveStrokeHex(n.inkColor) : brush.dark ? "#e2e8f0" : "#0f172a";
      return `<svg viewBox="${escapeHtml(n.viewBox || "-50 -50 100 100")}" style="color:${ink}"><g transform="rotate(${Number(n.rot) || 0}) scale(${n.flipX ? -1 : 1},${n.flipY ? -1 : 1})">${n.svgBody || ""}</g></svg>`;
    });
    else if (this.isSolidNode(n)) {
      this.farSvg(brush, n, `f:${n.color}:${n.colorTheme || ""}:${n.noFill}:${n.noBorder}:${n.dashedBorder}:${n.fillOpacity}:${JSON.stringify(n.dims)}`, "", () => this.solidSvg(n, this.solidStyle(n)));
      this.farNodeText(brush, n, 14);
    } else if (type === "custom-shape") this.farSvg(brush, n, `c:${n.color}:${n.colorTheme || ""}`, n.customElements, () => this.buildCustomShapeSvg(n.customElements, n.color || "neutral", false, n.colorTheme));
    else if (type.startsWith("cpp") || type === "spice-circuit" || type === "model3d") this.farCard(brush, n);
    else {
      const { noFill, noBorder, dashedBorder, fillOpacity } = this.getNodeShapeStyleProps(n), pal = brush.palette(n.color, n.colorTheme), bare = type === "text" && n.color === "neutral";
      const small = size < 5, line = Math.max(brush.hair, 2);
      if (n.effect3d && size > 18 && !noFill) {
        this.farShape(ctx, type, x + this.DEPTH_3D * 0.7, y + this.DEPTH_3D * 0.7, w, h);
        ctx.fillStyle = this.sideColor3d(n);
        ctx.fill();
      }
      this.farShape(ctx, small ? "rect" : type, x, y, w, h);
      if (!noFill && !bare) {
        ctx.globalAlpha = fillOpacity;
        ctx.fillStyle = small && !noBorder ? pal.border : pal.bg;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (!noBorder && !bare && !small) {
        ctx.strokeStyle = pal.border;
        ctx.lineWidth = type === "text" ? Math.max(brush.hair, 1.5) : line;
        const dash = dashedBorder && size > 24;
        if (dash) ctx.setLineDash([6, 4]);
        ctx.stroke();
        if (dash) ctx.setLineDash([]);
      }
      if (!small) this.farNodeText(brush, n, type === "ellipse" || type === "diamond" ? 24 : 12);
    }
    if (brush.selection && this.isItemSelected("node", n.id)) {
      ctx.strokeStyle = "#2563eb";
      ctx.lineWidth = Math.max(2, 1.6 / zoom);
      ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
    }
  },

  // O contorno das formas, nas mesmas medidas do desenho de perto (board-render.js)
  farShape(ctx, type, x, y, w, h) {
    const at = (list) => { ctx.beginPath(); list.forEach(([px, py], i) => (i ? ctx.lineTo(x + w * px, y + h * py) : ctx.moveTo(x + w * px, y + h * py))); ctx.closePath(); };
    if (type === "ellipse" || type === "pill") this.farRound(ctx, x, y, w, h, 9999);
    else if (this.SHAPE_CORNERS[type]) at(this.SHAPE_CORNERS[type]);
    else if (type === "document") {
      ctx.beginPath();
      ctx.moveTo(x + w * 0.02, y + h * 0.02);
      ctx.lineTo(x + w * 0.98, y + h * 0.02);
      ctx.lineTo(x + w * 0.98, y + h * 0.82);
      ctx.quadraticCurveTo(x + w * 0.74, y + h * 0.97, x + w * 0.5, y + h * 0.85);
      ctx.quadraticCurveTo(x + w * 0.26, y + h * 0.73, x + w * 0.02, y + h * 0.88);
      ctx.closePath();
    } else if (type === "database") {
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h * 0.16, w * 0.48, h * 0.14, 0, Math.PI, 0);
      ctx.lineTo(x + w * 0.98, y + h * 0.84);
      ctx.ellipse(x + w / 2, y + h * 0.84, w * 0.48, h * 0.14, 0, 0, Math.PI);
      ctx.closePath();
      ctx.moveTo(x + w * 0.98, y + h * 0.16);
      ctx.ellipse(x + w / 2, y + h * 0.16, w * 0.48, h * 0.14, 0, 0, Math.PI);
    } else this.farRound(ctx, x, y, w, h, type === "rect" ? 14 : 10);
  },

  farNodeText(brush, n, pad) {
    if (!n.text) return;
    const { align, valign, fontSize } = this.getNodeTextProps(n), color = n.spiceLabel ? (brush.dark ? "#f8fafc" : "#0f172a") : brush.palette(n.color, n.colorTheme).text;
    this.farText(brush, { text: n.text, x: n.x + pad, y: n.y + pad, w: n.w - pad * 2, h: n.h - pad * 2, size: fontSize, color, align, valign });
  },

  // A fonte do texto na pintura: a escolhida para a Lousa (no canvas não valem variáveis do CSS)
  farFont() { return window.PDFonts?.family("lousa") || "Inter, system-ui, sans-serif"; },

  // Escreve o texto, ou linhas no lugar dele se a letra ficaria pequena demais
  farText(brush, { text, x, y, w, h, size, color, align = "left", valign = "top", font = this.farFont() }) {
    const { ctx, zoom } = brush, high = size * 1.6, room = Math.max(1, Math.floor(h / high)), wide = Math.max(4, Math.floor(w / (size * 0.53)));
    if (w <= 0 || h * zoom < 2 || size * zoom < 1.1) return;
    const plain = String(text).slice(0, wide * room * 2 + 40).replace(/[#*_`$>|~]+/g, ""), lines = [];
    for (const row of plain.split("\n")) {
      let rest = row.trim();
      if (!rest) continue;
      while (rest && lines.length < room) {
        let cut = rest.length <= wide ? rest.length : rest.lastIndexOf(" ", wide);
        if (cut < wide * 0.4) cut = Math.min(wide, rest.length);
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut).trim();
      }
      if (lines.length >= room) break;
    }
    if (!lines.length) return;
    const top = y + (valign === "middle" ? (h - lines.length * high) / 2 : valign === "bottom" ? h - lines.length * high : 0);
    ctx.fillStyle = color;
    if (size * zoom >= this.FAR_READ) {
      ctx.font = `${size}px ${font}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = align === "center" ? "center" : align === "right" ? "right" : "left";
      const at = align === "center" ? x + w / 2 : align === "right" ? x + w : x;
      lines.forEach((line, i) => ctx.fillText(line, at, top + (i + 0.5) * high, w));
      return;
    }
    ctx.globalAlpha = 0.45;
    const thick = Math.max(size * 0.42, 0.8 / zoom);
    for (let i = 0; i < lines.length; i++) {
      const long = Math.min(w, lines[i].length * size * 0.53), left = align === "center" ? x + (w - long) / 2 : align === "right" ? x + w - long : x;
      ctx.fillRect(left, top + (i + 0.5) * high - thick / 2, long, thick);
    }
    ctx.globalAlpha = 1;
  },

  farFrame(brush, n) {
    const { ctx, zoom } = brush, color = n.color && n.color !== "neutral" ? brush.palette(n.color).border : "#94a3b8", px = 1 / zoom;
    ctx.strokeStyle = brush.selection && this.isItemSelected("node", n.id) ? "#2563eb" : color;
    ctx.lineWidth = 2 * px;
    ctx.setLineDash([6 * px, 5 * px]);
    ctx.strokeRect(n.x, n.y, n.w, n.h);
    ctx.setLineDash([]);
    if (n.w * zoom < 40) return;
    ctx.font = `600 ${11 * px}px ${this.farFont()}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const name = String(n.text || "Região"), wide = Math.min(n.w, ctx.measureText(name).width + 12 * px);
    ctx.fillStyle = "#64748b";
    this.farRound(ctx, n.x, n.y - 24 * px, wide, 19 * px, 4 * px);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(name, n.x + 6 * px, n.y - 14.5 * px, wide - 12 * px);
  },

  // Blocos de C/C++, circuitos e modelos 3D: um cartão com a faixa do título e o conteúdo em linhas
  farCard(brush, n) {
    const { ctx, zoom, dark } = brush, { x, y, w, h, type } = n, size = Math.max(w, h) * zoom;
    const hue = type === "model3d" ? "#8b5cf6" : type === "spice-circuit" ? "#f59e0b" : this.FAR_CPP_HUES[type] || "#6366f1", bar = Math.min(28, h * 0.3);
    this.farRound(ctx, x, y, w, h, size < 12 ? 0 : 12);
    ctx.fillStyle = dark ? "#0f172a" : "#ffffff";
    ctx.fill();
    ctx.strokeStyle = n.color && n.color !== "neutral" ? brush.palette(n.color).border : hue;
    ctx.lineWidth = Math.max(brush.hair, 1.4);
    ctx.stroke();
    if (size < 9) { ctx.globalAlpha = 0.35; ctx.fillStyle = hue; ctx.fill(); ctx.globalAlpha = 1; return; }
    ctx.globalAlpha = dark ? 0.38 : 0.2;
    ctx.fillStyle = hue;
    ctx.fillRect(x + 1.5, y + 1.5, w - 3, bar - 1.5);
    ctx.globalAlpha = 1;
    const title = n.groupName || n.title || n.name || String(this.SHAPE_DEFS[type]?.label || "Bloco").replace(/ C\/C\+\+$/, "");
    this.farText(brush, { text: title, x: x + 10, y: y, w: w - 20, h: bar, size: 11, color: hue, align: "center", valign: "middle" });
    const inside = { x: x + 12, y: y + bar + 6, w: w - 24, h: h - bar - 12 };
    if (type === "cpp-group" && n.innerNodes?.length && size > 40) return this.farInside(brush, n, inside);
    if (type === "model3d") {
      const live = this.model3dViewers?.get(n.id)?.canvas;
      if (live?.width) ctx.drawImage(live, inside.x, inside.y, inside.w, inside.h);
      return;
    }
    const body = n.text || (type === "cpp-op" ? this.getCppOpConfig(n).exprs.join("\n") : "");
    if (body) return this.farText(brush, { ...inside, text: body, size: 12, color: dark ? "#cbd5e1" : "#475569", font: "ui-monospace, monospace" });
    // Blocos feitos de campos (if, for, mapa…): linhas no lugar deles
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = dark ? "#cbd5e1" : "#475569";
    [0.7, 0.45, 0.6, 0.35].forEach((part, i) => { const at = inside.y + 8 + i * 24; if (at + 6 < y + h - 6) ctx.fillRect(inside.x, at, inside.w * part, 5); });
    ctx.globalAlpha = 1;
  },

  // Os blocos de dentro de um subfluxo, como retângulos
  farInside({ ctx }, n, box) {
    const m = n.innerNodes, area = this.boxOfPoints(m.flatMap(k => [[k.x || 0, k.y || 0], [(k.x || 0) + (k.w || 140), (k.y || 0) + (k.h || 90)]]));
    const k = Math.min(box.w / Math.max(1, area.maxX - area.minX), box.h / Math.max(1, area.maxY - area.minY)), dx = box.x + (box.w - (area.maxX - area.minX) * k) / 2, dy = box.y + (box.h - (area.maxY - area.minY) * k) / 2;
    ctx.globalAlpha = 0.6;
    for (const one of m.slice(0, 120)) {
      ctx.fillStyle = this.FAR_CPP_HUES[one.type] || "#94a3b8";
      ctx.fillRect(dx + ((one.x || 0) - area.minX) * k, dy + ((one.y || 0) - area.minY) * k, (one.w || 140) * k, (one.h || 90) * k);
    }
    ctx.globalAlpha = 1;
  },

  /* ---------- imagens ---------- */

  _farPictures: new Map(), // chave → { image, tried }. As mais antigas saem quando passam de 400

  farPicture(key, load) {
    let had = this._farPictures.get(key);
    if (had) return had.image;
    if (this._farPictures.size > 400) this._farPictures.delete(this._farPictures.keys().next().value);
    this._farPictures.set(key, had = { image: null });
    load().then((image) => { had.image = image; this.farChanged(); }).catch(() => { /* imagem ilegível: fica o retângulo */ });
    return null;
  },

  // Uma cópia pequena da imagem: a grande gastaria memória e tempo para aparecer do tamanho de um selo
  async shrinkImage(url) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const k = Math.min(1, this.FAR_PICTURE / Math.max(image.naturalWidth || 1, image.naturalHeight || 1)), canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((image.naturalWidth || 300) * k));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || 150) * k));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  },

  farImage({ ctx, dark }, n) {
    const url = ImageStore.url(n.assetId), image = url && this.farPicture(`i:${n.assetId}`, () => this.shrinkImage(url));
    if (!image) {
      ctx.fillStyle = dark ? "#1e293b" : "#e2e8f0";
      ctx.fillRect(n.x, n.y, n.w, n.h);
      return;
    }
    const k = Math.min(n.w / image.width, n.h / image.height), w = image.width * k, h = image.height * k; // inteira, sem esticar
    ctx.drawImage(image, n.x + (n.w - w) / 2, n.y + (n.h - h) / 2, w, h);
  },

  // Desenhos que já são SVG (sólidos, formas próprias, símbolos de circuito): viram imagem uma vez e servem para as cópias
  farSvg(brush, n, name, content, make) {
    const key = `${name}:${Math.round(n.w)}x${Math.round(n.h)}:${brush.dark}:${typeof content === "string" ? `${content.length}:${content.slice(0, 200)}` : this.numbersSum(content)}`;
    const image = this.farPicture(key, () => {
      const k = Math.min(2, this.FAR_PICTURE / Math.max(n.w, n.h)), defs = `<defs>${this.LIGHT_3D}${this.SOLID_LIGHT}</defs>`;
      const svg = make().trim().replace(/^<svg/, `<svg xmlns="http://www.w3.org/2000/svg" width="${n.w * k}" height="${n.h * k}"`).replace(/>/, `>${defs}`);
      return this.shrinkImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    });
    if (image) return void brush.ctx.drawImage(image, n.x, n.y, n.w, n.h);
    brush.ctx.strokeStyle = brush.palette(n.color).border;
    brush.ctx.lineWidth = Math.max(brush.hair, 1.5);
    brush.ctx.strokeRect(n.x + 2, n.y + 2, n.w - 4, n.h - 4);
  }
});
