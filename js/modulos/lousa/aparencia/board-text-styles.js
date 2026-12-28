/**
 * Cor e tamanho de trechos do texto dos elementos da Lousa.
 * O texto continua limpo (Markdown puro) em `node.text`; os estilos ficam ao lado, em `node.textStyles`:
 * [{ start, end, color?, size? }], trechos em ordem e sem sobreposição. Ao escrever, eles acompanham as letras.
 * Com um trecho selecionado, o botão direito abre a roda de estilos (página "text-style" do menu circular).
 */
Object.assign(BoardEditor, {
  textColors: ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b"],
  TEXT_COLORS_MAX: 10, // o que cabe na roda sem apertar os ícones
  _editingStyles: [],  // estilos do texto em edição; só entram no bloco ao concluir
  _stylesText: "",     // o texto a que eles se referem
  _textSel: null,      // { nodeId, start, end } com a roda aberta
  _textColorArmed: null,

  /* ---------- trechos ---------- */

  cleanTextStyles(styles, length = Infinity) {
    if (!Array.isArray(styles)) return [];
    return styles.map(s => {
      const run = { start: Math.max(0, Math.floor(s?.start)), end: Math.min(length, Math.floor(s?.end)) };
      if (this.isHexColor(s?.color)) run.color = s.color;
      if (Number.isFinite(s?.size)) run.size = Math.min(72, Math.max(8, Math.round(s.size)));
      if (s?.mark) run.mark = true;
      return run;
    }).filter(r => r.end > r.start && (r.color || r.size || r.mark)).sort((a, b) => a.start - b.start);
  },

  // Soma `patch` aos estilos de [start, end). Um valor null tira aquele estilo
  patchTextStyles(styles, start, end, patch) {
    const cuts = [...new Set([start, end, ...styles.flatMap(s => [s.start, s.end])])].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1], own = styles.find(s => s.start <= a && s.end >= b);
      const run = { ...own, ...(a >= start && b <= end ? patch : {}), start: a, end: b };
      for (const k of ["color", "size", "mark"]) if (!run[k]) delete run[k];
      if (!run.color && !run.size && !run.mark) continue;
      const last = out[out.length - 1];
      if (last && last.end === a && last.color === run.color && last.size === run.size && last.mark === run.mark) last.end = b;
      else out.push(run);
    }
    return out;
  },

  // O texto mudou num ponto só (digitar, colar, apagar): leva cada trecho junto com as suas letras
  shiftTextStyles(styles, before, after) {
    if (before === after || !styles.length) return styles;
    const max = Math.min(before.length, after.length);
    let p = 0, s = 0;
    while (p < max && before[p] === after[p]) p++;
    while (s < max - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
    const oldEnd = before.length - s, added = after.length - s - p, delta = after.length - before.length, typing = oldEnd === p;
    return styles.map(run => {
      let { start, end } = run;
      if (typing) {
        if (start >= p) start += delta;
        if (end >= p) end += delta; // escrever logo depois do trecho continua nele
      } else {
        if (start > p) start = start >= oldEnd ? start + delta : p + added;
        if (end > p) end = end >= oldEnd ? end + delta : p;
      }
      return { ...run, start, end };
    }).filter(r => r.end > r.start);
  },

  trackTextEdit(value) {
    this._editingStyles = this.shiftTextStyles(this._editingStyles, this._stylesText, value);
    this._stylesText = value;
    this.scheduleTextHighlights();
  },

  /* ---------- desenho ---------- */

  // Texto pronto (Markdown ou simples) com os estilos. Marcas invisíveis entram no texto só em volta de letras comuns,
  // nunca dentro da sintaxe, e viram <span> depois que o texto foi convertido
  renderStyledText(text, isMd, styles) {
    const render = t => (isMd ? renderMarkdownRichText(t) : renderRichText(t, false));
    const runs = this.cleanTextStyles(styles, text.length);
    if (!runs.length) return render(text);

    const src = text.replace(/[\uE000-\uF8FF]/g, "\uFFFD"), CLOSE = "\uF8FF";
    const pieces = this.styledPieces(src, isMd, runs);
    let out = "", at = 0;
    pieces.forEach((piece, i) => {
      out += src.slice(at, piece.start) + String.fromCharCode(0xE000 + i) + src.slice(piece.start, piece.end) + CLOSE;
      at = piece.end;
    });
    const html = render(out + src.slice(at));
    return html
      .replace(/<[^>]*>/g, tag => tag.replace(/[\uE000-\uF8FF]/g, ""))
      .replace(/[\uE000-\uF8FF]/g, ch => {
        if (ch === CLOSE) return "</span>";
        const run = pieces[ch.charCodeAt(0) - 0xE000]?.run || {};
        return `<span${run.mark ? ' class="board-text-mark"' : ""} style="${run.color ? `color:${run.color};` : ""}${run.size ? `font-size:${run.size}px;` : ""}">`;
      });
  },

  styledPieces(src, isMd, runs) {
    const M = MD_MASK, mask = computeBoardSyntaxMask(src, isMd), n = src.length;
    const blocked = new Uint8Array(n);
    const block = re => { for (const m of src.matchAll(re)) blocked.fill(1, m.index, m.index + m[0].length); };
    block(/\n/g);
    if (isMd) {
      block(/^ {0,3}(```|~~~)[\s\S]*?(?:^ {0,3}\1.*$|(?![\s\S]))/gm); // blocos de código (e diagramas)
      block(/^[ \t|:=-]+$/gm); // linhas de tabela e sublinhados de título
      block(/https?:\/\/\S+|<[^>\n]*>|\||\\./g);
      for (let i = 0; i < n; i++) if (mask[i] & (M.H_HASH | M.Q_MARK | M.LIST | M.DELIM | M.LINK_URL)) blocked[i] = 1;
    }
    const isMath = i => mask[i] & (M.DOLLAR | M.MATH);
    const word = c => /[\p{L}\p{N}]/u.test(c || "");
    const pieces = [];
    const push = (start, end, run) => {
      while (start < end && /\s/.test(src[start])) start++;
      while (end > start && /\s/.test(src[end - 1])) end--;
      // Encostada num "_", a marca só pode ficar junto de letra; senão ele deixa de valer como itálico
      while (end > start && src[end] === "_" && !word(src[end - 1])) end--;
      while (start < end && src[start - 1] === "_" && !word(src[start])) start++;
      if (end > start) pieces.push({ start, end, run });
    };
    let done = 0;
    for (const run of runs) {
      let from = -1, i = Math.max(run.start, done);
      const flush = to => { if (from >= 0) push(from, to, run); from = -1; };
      while (i < run.end) {
        if (isMath(i) && !blocked[i]) {
          // Uma fórmula é uma coisa só: pega o estilo inteira
          flush(i);
          let a = i, b = i;
          while (a > done && isMath(a - 1)) a--;
          while (b < n && isMath(b)) b++;
          if (/^\$[\s\S]+\$$/.test(src.slice(a, b))) pieces.push({ start: a, end: b, run });
          i = b;
          done = b;
          continue;
        }
        if (blocked[i]) flush(i);
        else if (from < 0) from = i;
        i++;
      }
      flush(Math.min(i, run.end));
      done = Math.max(done, run.end);
    }
    return pieces;
  },

  // Enquanto se escreve, as letras aparecem na cor delas (o tamanho não: o campo do navegador tem um tamanho só)
  scheduleTextHighlights() {
    if (!globalThis.Highlight || !CSS.highlights) return;
    clearTimeout(this._highlightTimer);
    requestAnimationFrame(() => this.paintTextHighlights());
    this._highlightTimer = setTimeout(() => this.paintTextHighlights(), 260); // depois da animação das letras
  },

  paintTextHighlights() {
    for (const name of [...CSS.highlights.keys()]) if (name.startsWith("board-text-")) CSS.highlights.delete(name);
    const ta = this.editingNodeId && !this.editingFullscreen && document.getElementById(`board-node-textarea-${this.editingNodeId}`);
    const mirror = ta && ta._typingRiseState?.mirror;
    const runs = this._editingStyles.filter(s => s.color);
    if (!mirror || !runs.length || ta.value !== this._stylesText) return;

    const nodes = [], walker = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
    let length = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement.closest("[data-typing-tail]")) continue;
      nodes.push({ node, at: length });
      length += node.length;
    }
    if (length !== ta.value.length) return;
    const byColor = new Map();
    for (const run of runs) for (const { node, at } of nodes) {
      const a = Math.max(run.start, at), b = Math.min(run.end, at + node.length);
      if (a >= b) continue;
      const range = new Range();
      range.setStart(node, a - at);
      range.setEnd(node, b - at);
      if (!byColor.has(run.color)) byColor.set(run.color, []);
      byColor.get(run.color).push(range);
    }
    let sheet = document.getElementById("board-text-highlights");
    if (!sheet) sheet = document.head.appendChild(Object.assign(document.createElement("style"), { id: "board-text-highlights" }));
    const css = [...byColor.keys()].map(c => `::highlight(board-text-${c.slice(1)}) { color: ${c}; }`).join("\n");
    if (sheet.textContent !== css) sheet.textContent = css;
    byColor.forEach((ranges, c) => CSS.highlights.set(`board-text-${c.slice(1)}`, new Highlight(...ranges)));
  },

  /* ---------- roda de estilos ---------- */

  onTextContextMenu(e, nodeId) {
    const ta = e.target;
    if (ta.selectionStart === ta.selectionEnd) return;
    e.preventDefault();
    e.stopPropagation();
    this.trackTextEdit(ta.value);
    this._textColorArmed = null;
    this._textSel = { nodeId, start: ta.selectionStart, end: ta.selectionEnd };
    this.openRadialMenuAt(e.clientX, e.clientY, "text-style");
    this.showStyledResult(true);
  },

  // Com a roda aberta, a caixa mostra o texto pronto, para a cor e o tamanho aparecerem na hora
  showStyledResult(first = false) {
    const sel = this._textSel, node = sel && this.board?.nodes.find(n => n.id === sel.nodeId);
    const box = node && document.getElementById(`board-node-textarea-${node.id}`)?.closest(".board-inline-edit");
    if (!box) return;
    const isMd = node.type === "text";
    let result = box.querySelector(".board-style-result");
    if (!result) {
      const cs = getComputedStyle(box);
      result = document.createElement("div");
      result.className = "board-style-result";
      result.style.cssText = `padding:${cs.padding}; justify-content:${cs.justifyContent}; text-align:${this.getNodeTextProps(node).align};`;
      result.innerHTML = `<div class="w-full${isMd ? " board-md" : ""}"></div>`;
      box.appendChild(result);
      box.classList.add("is-styling");
    }
    result.firstElementChild.innerHTML = this.renderStyledText(this._stylesText, isMd, this.patchTextStyles(this._editingStyles, sel.start, sel.end, { mark: true }));
    if (first) {
      const mark = result.querySelector(".board-text-mark");
      if (mark) result.scrollTop = Math.max(0, mark.offsetTop - result.clientHeight * 0.4);
    }
    const preview = document.getElementById(`board-node-md-preview-${node.id}`);
    if (preview) preview.innerHTML = this.renderStyledText(this._stylesText, true, this._editingStyles);
  },

  // A roda fechou: volta a escrever, com o mesmo trecho selecionado
  endTextStyle() {
    const sel = this._textSel;
    this._textSel = this._textColorArmed = null;
    const ta = sel && document.getElementById(`board-node-textarea-${sel.nodeId}`), box = ta?.closest(".board-inline-edit");
    if (!box) return;
    box.querySelector(".board-style-result")?.remove();
    box.classList.remove("is-styling");
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(sel.start, sel.end);
    this.scheduleTextHighlights();
  },

  selectedTextStyle() {
    const sel = this._textSel, node = sel && this.board?.nodes.find(n => n.id === sel.nodeId);
    const run = sel && this._editingStyles.find(s => s.end > sel.start && s.start < sel.end && s.start <= sel.start);
    return { color: run?.color || null, size: run?.size || (node ? this.getNodeTextProps(node).fontSize : 13) };
  },

  styleSelectedText(patch) {
    const sel = this._textSel;
    if (!sel) return;
    this._editingStyles = this.patchTextStyles(this._editingStyles, sel.start, sel.end, patch);
    this.showStyledResult();
  },

  textStyleItems() {
    const { color, size } = this.selectedTextStyle();
    return [
      { id: "tstyle:size", label: `Tamanho das letras • ${size}px (role o mouse)`, active: true, sizeBadge: `${size}px`,
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 7V5h16v2M12 5v14m-3 0h6"/>` },
      ...this.textColors.map(c => (this._textColorArmed === c
        ? { id: `tstyle:delete:${c}`, label: "Apagar esta cor", customIconHtml: this.radialDeleteIcon(c) }
        : { id: `tstyle:color:${c}`, label: `Cor ${c}${c === color ? " (toque para tirar)" : ""} · segure para apagar`, swatch: c, active: c === color })),
      { id: "tstyle:add", label: this.textColors.length < this.TEXT_COLORS_MAX ? "Adicionar uma cor" : `A roda já tem ${this.TEXT_COLORS_MAX} cores: apague uma antes`,
        disabled: this.textColors.length >= this.TEXT_COLORS_MAX,
        customIconHtml: this.radialAddIcon },
      { id: "tstyle:clear", label: "Voltar ao normal (cor e tamanho)", icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M4 9h10a5 5 0 0 1 0 10H8M4 9l4-4M4 9l4 4"/>` }
    ];
  },

  onTextStyleItem(id) {
    const [, action, color] = id.split(":");
    if (action !== "delete" && this._textColorArmed) {
      this._textColorArmed = null;
      this.renderRadialMenu();
      return;
    }
    if (action === "color") this.styleSelectedText({ color: this.selectedTextStyle().color === color ? null : color });
    else if (action === "clear") this.styleSelectedText({ color: null, size: null });
    else if (action === "delete") {
      // Sai da roda; os textos que já usam a cor continuam com ela
      this.textColors = this.textColors.filter(c => c !== color);
      this._textColorArmed = null;
      this.savePrefs();
    } else if (action === "add") {
      ColorPicker.open({
        title: "Nova cor do texto",
        initialHex: this.selectedTextStyle().color || "#6366f1",
        anchorEl: document.querySelector('#board-context-menu [data-item-id="tstyle:add"]'),
        onApply: hex => {
          if (!this.textColors.includes(hex)) this.textColors.push(hex);
          this.savePrefs();
          this.styleSelectedText({ color: hex });
          this.renderRadialMenu();
        }
      });
      return;
    } else return;
    this.contextMenuHoverId = null;
    this.renderRadialMenu();
  },

  FONT_WHEEL_STEP: 80, // quanto rolar, em px, para a letra mudar 1px (um clique da roda do mouse já passa disso)

  // -1, 0 ou 1. O touchpad manda dezenas de passos pequenos por gesto: eles vão se somando até valer um
  fontWheelStep(e) {
    const delta = e.deltaY || e.deltaX, px = e.deltaMode === 1 ? delta * 33 : e.deltaMode === 2 ? delta * 100 : delta;
    const now = performance.now(), old = this._fontWheel;
    const sum = (old && now - old.at < 300 && old.sum * px >= 0 ? old.sum : 0) + px; // parar ou inverter recomeça a conta
    // Num gesto forte cada passo já valeria um: no máximo um a cada 50 ms
    const step = Math.abs(sum) >= this.FONT_WHEEL_STEP && now - (old?.stepped ?? -1000) >= 50;
    this._fontWheel = { at: now, sum: step ? 0 : Math.sign(sum) * Math.min(Math.abs(sum), this.FONT_WHEEL_STEP), stepped: step ? now : old?.stepped };
    return step ? -Math.sign(sum) : 0;
  },

  onTextSizeWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const cur = this.selectedTextStyle().size, size = Math.min(72, Math.max(8, cur + this.fontWheelStep(e)));
    if (size === cur) return;
    this.fadeRadialMenuExcept("tstyle:size");
    this.styleSelectedText({ size });
    const label = `Tamanho das letras • ${size}px (role o mouse)`, btn = document.querySelector('#board-context-menu [data-item-id="tstyle:size"]');
    if (btn) {
      btn.title = label;
      btn.setAttribute("aria-label", label);
      const badge = btn.querySelector("[data-draw-width-badge]");
      if (badge) badge.textContent = `${size}px`;
    }
    const caption = document.querySelector("#board-context-menu .pdf-radial-caption");
    if (caption) caption.textContent = label;
  }
});
