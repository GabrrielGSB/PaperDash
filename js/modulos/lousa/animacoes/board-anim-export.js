/* Exportação determinística de animações da Lousa (Etapa 6): WebM/MP4, GIF animado e sequência de PNGs (.zip).
 * Reutiliza BoardAnimCore.poseAt(board, anim, t) e o pipeline html2canvas + paintBackdrop de exportAsPng().
 * Também expõe codificadores puros (GIF89a/LZW e ZIP store) em window.BoardAnimExportUtils para testes em Node.
 */
(() => {
  const root = typeof window !== "undefined" ? window : globalThis;

  /* ---------- Utilidades puras e codificadores binários ---------- */

  const makePalette256 = () => {
    const pal = new Uint8Array(256 * 3);
    let idx = 0;
    for (let r = 0; r < 6; r++) {
      for (let g = 0; g < 6; g++) {
        for (let b = 0; b < 6; b++) {
          pal[idx++] = r * 51;
          pal[idx++] = g * 51;
          pal[idx++] = b * 51;
        }
      }
    }
    for (let i = 0; i < 39; i++) {
      const v = Math.round((i * 255) / 38);
      pal[idx++] = v;
      pal[idx++] = v;
      pal[idx++] = v;
    }
    // Índice 255 reservado para transparência
    pal[idx++] = 0;
    pal[idx++] = 0;
    pal[idx++] = 0;
    return pal;
  };

  const rgbaToPalIndex = (r, g, b, a, transparent) => {
    if (transparent && a < 128) return 255;
    if (Math.abs(r - g) <= 8 && Math.abs(g - b) <= 8 && Math.abs(r - b) <= 8) {
      const lum = (r + g + b) / 3;
      return 216 + Math.max(0, Math.min(38, Math.round((lum * 38) / 255)));
    }
    const ri = Math.max(0, Math.min(5, Math.round(r / 51)));
    const gi = Math.max(0, Math.min(5, Math.round(g / 51)));
    const bi = Math.max(0, Math.min(5, Math.round(b / 51)));
    return ri * 36 + gi * 6 + bi;
  };

  const lzwEncode = (indices, minCodeSize = 8) => {
    const clearCode = 1 << minCodeSize;
    const endCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = endCode + 1;
    let dict = new Map();

    const out = [];
    let curByte = 0;
    let curBits = 0;
    const emit = (code) => {
      curByte |= code << curBits;
      curBits += codeSize;
      while (curBits >= 8) {
        out.push(curByte & 0xFF);
        curByte >>= 8;
        curBits -= 8;
      }
    };

    emit(clearCode);
    if (!indices.length) {
      emit(endCode);
    } else {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        const found = dict.get(key);
        if (found !== undefined) {
          prefix = found;
        } else {
          emit(prefix);
          if (nextCode < 4096) {
            dict.set(key, nextCode++);
            if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
          } else {
            emit(clearCode);
            dict = new Map();
            nextCode = endCode + 1;
            codeSize = minCodeSize + 1;
          }
          prefix = k;
        }
      }
      emit(prefix);
      emit(endCode);
    }
    if (curBits > 0) out.push(curByte & 0xFF);

    const blocks = [];
    for (let i = 0; i < out.length; i += 255) {
      const slice = out.slice(i, i + 255);
      blocks.push(slice.length, ...slice);
    }
    blocks.push(0);
    return blocks;
  };

  function encodeGif89a(frames, width, height, { delayCs = 6, loop = true, transparent = false } = {}) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const delay = Math.max(1, Math.min(65535, Math.round(delayCs)));
    const bytes = [];
    const pushStr = (s) => { for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i)); };
    const pushU16 = (v) => { bytes.push(v & 0xFF, (v >> 8) & 0xFF); };

    // Header + Logical Screen Descriptor + Global Color Table (256 cores)
    pushStr("GIF89a");
    pushU16(w);
    pushU16(h);
    bytes.push(0xF7, 0x00, 0x00);
    const pal = makePalette256();
    for (let i = 0; i < pal.length; i++) bytes.push(pal[i]);

    // Netscape 2.0 loop infinito
    if (loop) {
      bytes.push(0x21, 0xFF, 0x0B);
      pushStr("NETSCAPE2.0");
      bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);
    }

    const totalPx = w * h;
    for (const rgba of frames) {
      // Graphic Control Extension
      const packed = transparent ? ((2 << 2) | 1) : 0;
      bytes.push(0x21, 0xF9, 0x04, packed);
      pushU16(delay);
      bytes.push(transparent ? 255 : 0, 0x00);

      // Image Descriptor
      bytes.push(0x2C);
      pushU16(0); pushU16(0);
      pushU16(w); pushU16(h);
      bytes.push(0x00);

      const indices = new Uint8Array(totalPx);
      for (let i = 0; i < totalPx; i++) {
        const off = i * 4;
        indices[i] = rgbaToPalIndex(rgba[off], rgba[off + 1], rgba[off + 2], rgba[off + 3], transparent);
      }

      bytes.push(8); // minCodeSize
      const lzw = lzwEncode(indices, 8);
      for (let i = 0; i < lzw.length; i++) bytes.push(lzw[i]);
    }

    bytes.push(0x3B); // Trailer
    return new Uint8Array(bytes);
  }

  let crcTable = null;
  const crc32 = (data) => {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[i] = c >>> 0;
      }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  };

  const utf8Bytes = (str) => {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
    const out = [];
    for (let i = 0; i < str.length; i++) out.push(str.charCodeAt(i) & 0xFF);
    return new Uint8Array(out);
  };

  function buildStoreZip(entries) {
    const locals = [];
    const centrals = [];
    let offset = 0;
    const writeU16 = (view, p, v) => view.setUint16(p, v, true);
    const writeU32 = (view, p, v) => view.setUint32(p, v >>> 0, true);

    for (const entry of entries || []) {
      const nameBytes = utf8Bytes(String(entry.name || "file.bin"));
      const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data || []);
      const crc = crc32(data);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lhv = new DataView(lh.buffer);
      writeU32(lhv, 0, 0x04034B50);
      writeU16(lhv, 4, 20);
      writeU16(lhv, 6, 0x0800); // UTF-8
      writeU16(lhv, 8, 0);      // STORE
      writeU16(lhv, 10, 0);
      writeU16(lhv, 12, 0);
      writeU32(lhv, 14, crc);
      writeU32(lhv, 18, data.length);
      writeU32(lhv, 22, data.length);
      writeU16(lhv, 26, nameBytes.length);
      writeU16(lhv, 28, 0);
      lh.set(nameBytes, 30);
      locals.push(lh, data);

      const ch = new Uint8Array(46 + nameBytes.length);
      const chv = new DataView(ch.buffer);
      writeU32(chv, 0, 0x02014B50);
      writeU16(chv, 4, 20);
      writeU16(chv, 6, 20);
      writeU16(chv, 8, 0x0800);
      writeU16(chv, 10, 0);
      writeU16(chv, 12, 0);
      writeU16(chv, 14, 0);
      writeU32(chv, 16, crc);
      writeU32(chv, 20, data.length);
      writeU32(chv, 24, data.length);
      writeU16(chv, 28, nameBytes.length);
      writeU16(chv, 30, 0);
      writeU16(chv, 32, 0);
      writeU16(chv, 34, 0);
      writeU16(chv, 36, 0);
      writeU32(chv, 38, 0);
      writeU32(chv, 42, offset);
      ch.set(nameBytes, 46);
      centrals.push(ch);

      offset += lh.length + data.length;
    }

    const centralSize = centrals.reduce((s, a) => s + a.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    writeU32(ev, 0, 0x06054B50);
    writeU16(ev, 4, 0);
    writeU16(ev, 6, 0);
    writeU16(ev, 8, entries.length);
    writeU16(ev, 10, entries.length);
    writeU32(ev, 12, centralSize);
    writeU32(ev, 16, offset);
    writeU16(ev, 20, 0);

    const totalSize = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalSize);
    let pos = 0;
    for (const part of locals) { out.set(part, pos); pos += part.length; }
    for (const part of centrals) { out.set(part, pos); pos += part.length; }
    out.set(eocd, pos);
    return out;
  }

  function evenDim(n) {
    const v = Math.max(2, Math.round(Number(n) || 2));
    return v % 2 === 0 ? v : v + 1;
  }

  function computeExportDimensions(boxW, boxH, preset = "720p") {
    const bw = Math.max(16, Number(boxW) || 1280);
    const bh = Math.max(16, Number(boxH) || 720);
    if (preset === "720p") return { width: 1280, height: 720 };
    if (preset === "1080p") return { width: 1920, height: 1080 };
    if (preset === "4k") return { width: 3840, height: 2160 };
    const maxDim = 2560;
    const scale = Math.min(1, maxDim / Math.max(bw, bh));
    return { width: evenDim(bw * scale), height: evenDim(bh * scale) };
  }

  function pickVideoMimeType(preferred = "webm") {
    const isSupported = (mt) => typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(mt);
    if (preferred === "mp4") {
      for (const mt of ["video/mp4;codecs=avc1.42E01E", "video/mp4"]) {
        if (isSupported(mt)) return { mimeType: mt, ext: "mp4", fellBack: false };
      }
      for (const mt of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]) {
        if (isSupported(mt)) return { mimeType: mt, ext: "webm", fellBack: true };
      }
      return { mimeType: "", ext: "webm", fellBack: true };
    }
    for (const mt of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]) {
      if (isSupported(mt)) return { mimeType: mt, ext: "webm", fellBack: false };
    }
    return { mimeType: "", ext: "webm", fellBack: false };
  }

  root.BoardAnimExportUtils = {
    encodeGif89a,
    buildStoreZip,
    computeExportDimensions,
    pickVideoMimeType
  };

  /* ---------- UI e pipeline determinístico em BoardEditor ---------- */

  if (typeof BoardEditor === "undefined") return;

  const esc = (s) => (typeof escapeHtml === "function" ? escapeHtml(String(s ?? "")) : String(s ?? ""));
  const triggerDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  Object.assign(BoardEditor, {
    _animExportState: null,

    openAnimExportModal(animId = null) {
      if (!this.board) return;
      const anims = this.getAnimations?.() || [];
      if (!anims.length) {
        if (typeof showToast === "function") showToast("Crie ou aplique uma animação antes de exportar.", "info");
        return;
      }
      const chosenId = (animId && this.getAnimation(animId) ? animId : (this._animId && this.getAnimation(this._animId) ? this._animId : anims[0].id));
      const frames = (this.board.nodes || []).filter(n => n.type === "frame");

      let modal = document.getElementById("board-anim-export-modal");
      if (!modal) {
        modal = document.createElement("div");
        modal.id = "board-anim-export-modal";
        modal.className = "radial-ed-backdrop board-anim-export-backdrop";
        modal.addEventListener("click", (e) => {
          if (e.target === modal && !this._animExportState) this.closeAnimExportModal();
        });
        document.body.appendChild(modal);
      }

      const defaultArea = frames.length ? "frame" : "selection";
      modal.innerHTML = `
        <div class="radial-ed-win board-anim-export-win" role="dialog" aria-modal="true" aria-label="Exportar animação">
          <header class="board-anim-head">
            <div class="min-w-0">
              <div class="text-sm font-bold truncate">Exportar animação</div>
              <div class="text-[11px] opacity-70">Renderização determinística quadro a quadro</div>
            </div>
            <button type="button" onclick="BoardEditor.closeAnimExportModal()" class="radial-ed-close-btn" title="Fechar" aria-label="Fechar">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </header>

          <div class="board-anim-export-body">
            <div class="board-anim-fields">
              <label class="col-span-2"><span>Animação</span>
                <select id="bae-anim">
                  ${anims.map(a => `<option value="${esc(a.id)}"${a.id === chosenId ? " selected" : ""}>${esc(a.name)} (${Number(a.duration || 4).toFixed(1)}s)</option>`).join("")}
                </select>
              </label>

              <label><span>Formato</span>
                <select id="bae-format" onchange="BoardEditor._syncAnimExportForm()">
                  <option value="webm">WebM (vídeo)</option>
                  <option value="mp4">MP4 (vídeo)</option>
                  <option value="gif">GIF animado</option>
                  <option value="png-zip">Sequência de PNGs (.zip)</option>
                </select>
              </label>

              <label><span>Resolução</span>
                <select id="bae-res">
                  <option value="720p">720p (1280×720)</option>
                  <option value="1080p">1080p (1920×1080)</option>
                  <option value="4k">4K (3840×2160)</option>
                  <option value="native">Nativa da área</option>
                </select>
              </label>

              <label><span>Área</span>
                <select id="bae-area" onchange="BoardEditor._syncAnimExportForm()">
                  ${frames.length ? `<option value="frame"${defaultArea === "frame" ? " selected" : ""}>Região / Slide</option>` : ""}
                  <option value="selection"${defaultArea === "selection" ? " selected" : ""}>Seleção / Elementos animados</option>
                  <option value="viewport">Viewport atual</option>
                </select>
              </label>

              <label><span>FPS</span>
                <select id="bae-fps">
                  <option value="12">12 FPS</option>
                  <option value="15">15 FPS</option>
                  <option value="24">24 FPS</option>
                  <option value="30" selected>30 FPS</option>
                  <option value="60">60 FPS</option>
                </select>
              </label>

              ${frames.length ? `
                <label class="col-span-2" id="bae-frame-wrap"><span>Slide / Região</span>
                  <select id="bae-frame">
                    ${frames.map(f => `<option value="${esc(f.id)}">${esc(f.text || "Região")} (${f.w}×${f.h})</option>`).join("")}
                  </select>
                </label>
              ` : ""}
            </div>

            <label class="bat-check pt-1">
              <input type="checkbox" id="bae-transparent">
              <span>Fundo transparente (sem fundo da Lousa)</span>
            </label>
            <div id="bae-hint" class="text-[11px] opacity-70"></div>

            <div id="bae-progress-wrap" class="bae-progress-wrap" hidden>
              <div class="flex items-center justify-between text-[11px] font-semibold">
                <span id="bae-progress-text">Preparando…</span>
                <span id="bae-progress-pct">0%</span>
              </div>
              <div class="bae-progress-track"><div id="bae-progress-fill" class="bae-progress-fill"></div></div>
            </div>
          </div>

          <footer class="board-anim-export-foot">
            <button type="button" id="bae-cancel-btn" onclick="BoardEditor.cancelAnimExport()" class="nav-icon-3d header-action-3d kb-win-btn is-sm" hidden>Cancelar</button>
            <button type="button" id="bae-close-btn" onclick="BoardEditor.closeAnimExportModal()" class="nav-icon-3d header-action-3d kb-win-btn is-sm">Fechar</button>
            <button type="button" id="bae-start-btn" onclick="BoardEditor._submitAnimExport()" class="nav-icon-3d header-action-3d kb-win-btn is-sm" data-active="true">Exportar</button>
          </footer>
        </div>
      `;
      modal.hidden = false;
      if (!this._animExportKeyHandler) {
        this._animExportKeyHandler = (e) => {
          if (e.key === "Escape" && document.getElementById("board-anim-export-modal") && !this._animExportState) {
            e.preventDefault();
            this.closeAnimExportModal();
          }
        };
        window.addEventListener("keydown", this._animExportKeyHandler);
      }
      this._syncAnimExportForm();
    },

    _syncAnimExportForm() {
      const fmt = document.getElementById("bae-format")?.value || "webm";
      const area = document.getElementById("bae-area")?.value || "selection";
      const tr = document.getElementById("bae-transparent");
      const hint = document.getElementById("bae-hint");
      const frameWrap = document.getElementById("bae-frame-wrap");
      if (frameWrap) frameWrap.hidden = area !== "frame";
      if (tr) {
        tr.disabled = fmt === "mp4";
        if (fmt === "mp4") tr.checked = false;
      }
      if (hint) {
        if (fmt === "mp4") hint.textContent = "MP4 não suporta transparência. Se o navegador não suportar gravação MP4 nativa, será exportado em WebM.";
        else if (fmt === "gif") hint.textContent = "GIFs grandes são limitados a 960px no maior lado para manter fluidez e tamanho leve.";
        else if (fmt === "png-zip") hint.textContent = "Gera um arquivo .zip contendo cada quadro numerado (frame_0001.png, …).";
        else hint.textContent = "WebM preserva boa qualidade com tamanho compacto (e suporta transparência).";
      }
    },

    closeAnimExportModal() {
      if (this._animExportState) {
        this.cancelAnimExport();
        return;
      }
      const modal = document.getElementById("board-anim-export-modal");
      if (modal) modal.remove();
      if (this._animExportKeyHandler) {
        window.removeEventListener("keydown", this._animExportKeyHandler);
        this._animExportKeyHandler = null;
      }
    },

    cancelAnimExport() {
      if (this._animExportState) this._animExportState.cancelled = true;
    },

    _updateExportProgress(pct, text) {
      const wrap = document.getElementById("bae-progress-wrap");
      const fill = document.getElementById("bae-progress-fill");
      const lbl = document.getElementById("bae-progress-text");
      const pctEl = document.getElementById("bae-progress-pct");
      if (wrap) wrap.hidden = false;
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      if (fill) fill.style.width = `${clamped}%`;
      if (lbl) lbl.textContent = text;
      if (pctEl) pctEl.textContent = `${clamped}%`;
    },

    _submitAnimExport() {
      const opts = {
        animId: document.getElementById("bae-anim")?.value,
        format: document.getElementById("bae-format")?.value || "webm",
        area: document.getElementById("bae-area")?.value || "selection",
        frameId: document.getElementById("bae-frame")?.value || null,
        resolution: document.getElementById("bae-res")?.value || "720p",
        fps: Number(document.getElementById("bae-fps")?.value) || 30,
        transparent: !!document.getElementById("bae-transparent")?.checked
      };
      this.runAnimExport(opts);
    },

    _resolveExportBox(anim, area, frameId) {
      if (area === "frame" && frameId) {
        const f = (this.board.nodes || []).find(n => n.id === frameId && n.type === "frame");
        if (f) return { originX: Math.floor(f.x), originY: Math.floor(f.y), exportW: Math.max(120, Math.ceil(f.w)), exportH: Math.max(120, Math.ceil(f.h)) };
      }
      if (area === "viewport") {
        const vp = document.getElementById("board-viewport");
        const v = this.board.viewport || { panX: 0, panY: 0, zoom: 1 };
        const z = v.zoom || 1;
        const W = vp?.clientWidth || window.innerWidth || 1280;
        const H = vp?.clientHeight || window.innerHeight || 720;
        return { originX: Math.floor(-v.panX / z), originY: Math.floor(-v.panY / z), exportW: Math.max(120, Math.ceil(W / z)), exportH: Math.max(120, Math.ceil(H / z)) };
      }
      // Seleção ou elementos animados
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const expand = (b, extra = 24) => {
        if (!b) return;
        minX = Math.min(minX, b.minX - extra);
        minY = Math.min(minY, b.minY - extra);
        maxX = Math.max(maxX, b.maxX + extra);
        maxY = Math.max(maxY, b.maxY + extra);
      };
      const targets = (this.selectedItems?.length)
        ? this.selectedItems
        : (anim.tracks || []).filter(t => t?.target && t.target.kind !== "camera" && t.target.kind !== "group").map(t => t.target);
      for (const s of targets) {
        const item = this.findItem?.(s.kind, s.id);
        if (item) expand(this.getElementBox?.(s.kind, item), 32);
      }
      this._expandExportBoxOverTime(anim, targets, expand);
      if (!Number.isFinite(minX)) {
        (this.board.nodes || []).forEach(n => expand(this.getElementBox?.("node", n), 24));
        (this.board.arrows || []).forEach(a => expand(this.getElementBox?.("arrow", a), 24));
        (this.board.strokes || []).forEach(s => expand(this.getElementBox?.("stroke", s), 24));
      }
      if (!Number.isFinite(minX)) return { originX: 0, originY: 0, exportW: 1280, exportH: 720 };
      const pad = 32;
      return {
        originX: Math.floor(minX - pad),
        originY: Math.floor(minY - pad),
        exportW: Math.max(160, Math.ceil(maxX - minX + pad * 2)),
        exportH: Math.max(120, Math.ceil(maxY - minY + pad * 2))
      };
    },

    // Amostra a animação para que o que se move não saia do quadro
    _expandExportBoxOverTime(anim, targets, expand) {
      const core = window.BoardAnimCore;
      if (!core) return;
      const wanted = this.selectedItems?.length ? new Set(targets.map(s => s.id)) : null;
      const around = (cx, cy, hw, hh, deg) => {
        const rad = ((deg || 0) * Math.PI) / 180;
        const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
        const w = hw * c + hh * s, h = hw * s + hh * c;
        return { minX: cx - w, minY: cy - h, maxX: cx + w, maxY: cy + h };
      };
      const samples = Math.min(240, Math.max(2, Math.ceil((anim.duration || 1) * 30)));
      for (let i = 0; i <= samples; i++) {
        const pose = core.poseAtTime(this.board, anim, ((anim.duration || 1) * i) / samples);
        for (const n of this.board.nodes || []) {
          const p = pose.nodes.get(n.id);
          if (!p || (wanted && !wanted.has(n.id))) continue;
          const w = p.w ?? n.w ?? 0, h = p.h ?? n.h ?? 0;
          expand(around((p.x ?? n.x ?? 0) + w / 2, (p.y ?? n.y ?? 0) + h / 2,
            (w / 2) * Math.abs(p.scaleX ?? 1), (h / 2) * Math.abs(p.scaleY ?? 1), p.angle ?? n.angle), 32);
        }
        for (const [kind, map] of [["stroke", pose.strokes], ["cad", pose.cadShapes]]) {
          for (const [id, p] of map) {
            if (wanted && !wanted.has(id)) continue;
            const item = this.findItem?.(kind, id);
            const b = item && this.getElementBox?.(kind, item);
            if (!b) continue;
            const k = Math.abs(p.scale ?? 1);
            expand(around((b.minX + b.maxX) / 2 + (p.dx || 0), (b.minY + b.maxY) / 2 + (p.dy || 0),
              ((b.maxX - b.minX) / 2) * k, ((b.maxY - b.minY) / 2) * k, p.angle), 32);
          }
        }
        for (const a of this.board.arrows || []) {
          const p = pose.arrows.get(a.id);
          if (!p || (wanted && !wanted.has(a.id))) continue;
          const xs = [p.x1 ?? a.x1, p.x2 ?? a.x2], ys = [p.y1 ?? a.y1, p.y2 ?? a.y2];
          expand({ minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }, 32);
        }
      }
    },

    async _captureAnimationFrameCanvas(anim, t, box, outW, outH, { transparent = false } = {}) {
      const { originX, originY, exportW, exportH } = box;
      const pose = window.BoardAnimCore.poseAt(this.board, anim, t);
      this.applyAnimationPose(pose);

      const stage = document.createElement("div");
      stage.className = "board-viewport board-export-stage";
      stage.setAttribute("data-board-bg", this.bgStyle || "dots");
      stage.style.cssText = `position:fixed; left:-99999px; top:0; width:${exportW}px; height:${exportH}px; overflow:hidden; pointer-events:none; background-size:${this.backgroundSizeCss()}; background-position:${-originX}px ${-originY}px;`;

      const nodesHost = document.getElementById("board-nodes");
      const svgHost = document.getElementById("board-svg");

      if (nodesHost) {
        const nodesClone = nodesHost.cloneNode(true);
        nodesClone.removeAttribute("id");
        nodesClone.style.cssText = "position:absolute; left:0; top:0; width:0; height:0;";
        const baseNodes = new Map((this.board.nodes || []).map(n => [n.id, n]));
        nodesClone.querySelectorAll("[data-node-id]").forEach(el => {
          const id = el.getAttribute("data-node-id");
          const n = baseNodes.get(id);
          const np = pose.nodes.get(id);
          if (n) {
            const x = np?.x ?? n.x ?? 0;
            const y = np?.y ?? n.y ?? 0;
            const w = np?.w ?? n.w;
            const h = np?.h ?? n.h;
            const angle = np?.angle ?? n.angle ?? 0;
            const sx = np?.scaleX ?? 1;
            const sy = np?.scaleY ?? 1;
            el.style.left = `${x - originX}px`;
            el.style.top = `${y - originY}px`;
            if (w !== undefined) el.style.width = `${w}px`;
            if (h !== undefined) el.style.height = `${h}px`;
            // html2canvas não entende translate/rotate/scale individuais: consolida tudo em transform
            el.style.translate = "";
            el.style.rotate = "";
            el.style.scale = "";
            const tf = [];
            if (angle) tf.push(`rotate(${angle}deg)`);
            if (sx !== 1 || sy !== 1) tf.push(`scale(${sx}, ${sy})`);
            el.style.transform = tf.join(" ");
            el.style.opacity = np?.opacity !== undefined ? String(np.opacity) : "";
            el.style.filter = np?.blur ? `blur(${np.blur}px)` : "";
            if (n.effect3d) this.embedEffect3d?.(el, n);
          }
          el.classList.remove("is-selected");
          el.querySelectorAll(".board-resize-handle").forEach(h => h.remove());
        });
        const canvases = nodesHost.querySelectorAll("canvas.board-m3d-canvas");
        nodesClone.querySelectorAll("canvas.board-m3d-canvas").forEach((copy, i) => {
          if (!canvases[i]) return;
          const image = new Image();
          image.src = canvases[i].toDataURL();
          image.className = copy.className;
          copy.replaceWith(image);
        });
        stage.appendChild(nodesClone);
      }

      if (svgHost) {
        const svgClone = svgHost.cloneNode(true);
        svgClone.removeAttribute("id");
        svgClone.setAttribute("width", String(exportW));
        svgClone.setAttribute("height", String(exportH));
        svgClone.setAttribute("viewBox", `${originX} ${originY} ${exportW} ${exportH}`);
        svgClone.style.cssText = `position:absolute; left:0; top:0; width:${exportW}px; height:${exportH}px; overflow:visible; pointer-events:none;`;
        svgClone.querySelectorAll("#board-anchor-overlay, #board-guides-overlay, [data-arrow-endpoint], [data-arrow-waypoint], [data-arrow-elbow], [data-arrow-curvepoint], [data-arrow-curve]").forEach(el => el.remove());
        this.embedChalkPaints?.(svgClone);
        stage.appendChild(svgClone);
        const smudges = svgHost.parentElement?.querySelector(".board-smudges")?.cloneNode(true);
        if (smudges) {
          smudges.setAttribute("width", String(exportW));
          smudges.setAttribute("height", String(exportH));
          smudges.setAttribute("viewBox", `${originX} ${originY} ${exportW} ${exportH}`);
          smudges.style.cssText = `position:absolute; left:0; top:0; width:${exportW}px; height:${exportH}px;`;
          this.embedChalkPaints?.(smudges);
          stage.prepend(smudges);
        }
      }

      document.body.appendChild(stage);
      try {
        const look = getComputedStyle(stage);
        const backdrop = {
          color: look.backgroundColor,
          css: `background-color:${look.backgroundColor};background-image:${look.backgroundImage};background-size:${look.backgroundSize};background-position:${look.backgroundPosition}`
        };
        stage.style.background = "none";
        const scale = Math.max(0.4, Math.min(2, outW / exportW, outH / exportH));
        const rawCanvas = await window.html2canvas(stage, {
          backgroundColor: null,
          scale,
          useCORS: true,
          logging: false,
          // html2canvas clona a página inteira a cada quadro: só o palco e o <head> (estilos) interessam
          ignoreElements: (el) => !(el.contains(stage) || stage.contains(el) || document.head.contains(el))
        });
        if (!transparent && this.paintBackdrop) {
          await this.paintBackdrop(rawCanvas, exportW, exportH, backdrop);
        }
        const outCanvas = document.createElement("canvas");
        outCanvas.width = outW;
        outCanvas.height = outH;
        const ctx = outCanvas.getContext("2d");
        ctx.clearRect(0, 0, outW, outH);
        if (!transparent) {
          ctx.fillStyle = backdrop.color || "#ffffff";
          ctx.fillRect(0, 0, outW, outH);
        }
        const fit = Math.min(outW / rawCanvas.width, outH / rawCanvas.height);
        const dw = rawCanvas.width * fit;
        const dh = rawCanvas.height * fit;
        ctx.drawImage(rawCanvas, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
        return outCanvas;
      } finally {
        stage.remove();
      }
    },

    async runAnimExport(options = {}) {
      if (this._animExportState) return;
      const anim = this.getAnimation(options.animId) || this.getAnimations()?.[0];
      if (!anim || !window.BoardAnimCore) return;

      await window.ensureVendor?.("html2canvas");
      if (typeof window.html2canvas !== "function") {
        if (typeof showToast === "function") showToast("Biblioteca de exportação indisponível (verifique a conexão).", "error");
        return;
      }

      const fps = Math.max(1, Math.min(60, Math.round(Number(options.fps) || 30)));
      const format = options.format || "webm";
      const transparent = !!options.transparent && format !== "mp4";
      const box = this._resolveExportBox(anim, options.area || "selection", options.frameId);
      let { width: outW, height: outH } = computeExportDimensions(box.exportW, box.exportH, options.resolution || "720p");

      if (format === "gif" && Math.max(outW, outH) > 960) {
        const s = 960 / Math.max(outW, outH);
        outW = evenDim(outW * s);
        outH = evenDim(outH * s);
      }

      // O último quadro de "uma vez"/"repetir" é o estado final; em ciclo, ele repetiria o primeiro
      const cyclic = anim.loop === "loop" || anim.loop === "pingpong";
      const totalFrames = Math.max(1, Math.ceil(window.BoardAnimCore.playbackSeconds(anim) * fps - 1e-6) + (cyclic ? 0 : 1));
      const state = this._animExportState = { cancelled: false };
      const onBeforeUnload = (e) => {
        e.preventDefault();
        e.returnValue = "Uma exportação de animação está em andamento.";
        return e.returnValue;
      };
      window.addEventListener("beforeunload", onBeforeUnload);

      const startBtn = document.getElementById("bae-start-btn");
      const closeBtn = document.getElementById("bae-close-btn");
      const cancelBtn = document.getElementById("bae-cancel-btn");
      if (startBtn) startBtn.disabled = true;
      if (closeBtn) closeBtn.disabled = true;
      if (cancelBtn) cancelBtn.hidden = false;

      const prevSel = [...(this.selectedItems || [])];
      if (this.editingNodeId) this.commitNodeEdit?.(this.editingNodeId);
      this.pauseAnimation?.();
      this.clearSelection?.();
      this.syncSelectionDOMClasses?.();
      this.clearAnimStepBadges?.();
      this.clearAnimStageOverlays?.();

      const safeName = String(anim.name || "animacao").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9-_]+/gi, "-").replace(/^-|-$/g, "") || "animacao";

      try {
        if (format === "png-zip") {
          const entries = [];
          for (let i = 0; i < totalFrames; i++) {
            if (state.cancelled) break;
            const t = totalFrames > 1 ? (i / fps) : 0;
            this._updateExportProgress((i / totalFrames) * 90, `Renderizando quadro ${i + 1} / ${totalFrames}…`);
            const c = await this._captureAnimationFrameCanvas(anim, t, box, outW, outH, { transparent });
            const blob = await new Promise(res => c.toBlob(res, "image/png"));
            if (!blob) throw new Error("Falha ao gerar PNG do quadro.");
            const buf = new Uint8Array(await blob.arrayBuffer());
            entries.push({ name: `frame_${String(i + 1).padStart(4, "0")}.png`, data: buf });
            await new Promise(r => setTimeout(r, 0));
          }
          if (!state.cancelled && entries.length) {
            this._updateExportProgress(95, "Empacotando arquivo ZIP…");
            const zipBytes = buildStoreZip(entries);
            triggerDownload(new Blob([zipBytes], { type: "application/zip" }), `paperdash-${safeName}-pngs.zip`);
            this._updateExportProgress(100, "Concluído!");
            if (typeof showToast === "function") showToast("Sequência de PNGs (.zip) exportada.", "success");
          }
        } else if (format === "gif") {
          const rgbaFrames = [];
          for (let i = 0; i < totalFrames; i++) {
            if (state.cancelled) break;
            const t = i / fps;
            this._updateExportProgress((i / totalFrames) * 85, `Renderizando quadro ${i + 1} / ${totalFrames}…`);
            const c = await this._captureAnimationFrameCanvas(anim, t, box, outW, outH, { transparent });
            const img = c.getContext("2d").getImageData(0, 0, outW, outH);
            rgbaFrames.push(img.data);
            await new Promise(r => setTimeout(r, 0));
          }
          if (!state.cancelled && rgbaFrames.length) {
            this._updateExportProgress(92, "Codificando GIF animado…");
            const delayCs = Math.max(2, Math.round(100 / fps));
            const gifBytes = encodeGif89a(rgbaFrames, outW, outH, { delayCs, loop: anim.loop !== "once", transparent });
            triggerDownload(new Blob([gifBytes], { type: "image/gif" }), `paperdash-${safeName}.gif`);
            this._updateExportProgress(100, "Concluído!");
            if (typeof showToast === "function") showToast("GIF animado exportado.", "success");
          }
        } else {
          // WebM / MP4 via MediaRecorder + captureStream
          const picked = pickVideoMimeType(format);
          if (typeof MediaRecorder === "undefined") {
            throw new Error("MediaRecorder não está disponível neste navegador.");
          }
          const recCanvas = document.createElement("canvas");
          recCanvas.width = outW;
          recCanvas.height = outH;
          const rctx = recCanvas.getContext("2d");
          let stream = recCanvas.captureStream ? recCanvas.captureStream(0) : null;
          if (!stream) throw new Error("canvas.captureStream não está disponível neste navegador.");
          let track = stream.getVideoTracks()[0];
          if (!track?.requestFrame && recCanvas.captureStream) {
            stream = recCanvas.captureStream(fps);
            track = stream.getVideoTracks()[0];
          }
          const bitrate = outW >= 3000 ? 12_000_000 : (outW >= 1800 ? 5_000_000 : 2_500_000);
          const recOpts = { videoBitsPerSecond: bitrate };
          if (picked.mimeType) recOpts.mimeType = picked.mimeType;
          const recorder = new MediaRecorder(stream, recOpts);
          const chunks = [];
          recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
          const done = new Promise(resolve => { recorder.onstop = resolve; });
          recorder.start();

          for (let i = 0; i < totalFrames; i++) {
            if (state.cancelled) break;
            const t = i / fps;
            this._updateExportProgress((i / totalFrames) * 95, `Renderizando quadro ${i + 1} / ${totalFrames}…`);
            const c = await this._captureAnimationFrameCanvas(anim, t, box, outW, outH, { transparent });
            rctx.clearRect(0, 0, outW, outH);
            rctx.drawImage(c, 0, 0);
            if (track?.requestFrame) track.requestFrame();
            await new Promise(r => setTimeout(r, track?.requestFrame ? 16 : Math.round(1000 / fps)));
          }

          recorder.stop();
          await done;
          if (!state.cancelled && chunks.length) {
            const mime = picked.mimeType || "video/webm";
            triggerDownload(new Blob(chunks, { type: mime }), `paperdash-${safeName}.${picked.ext}`);
            this._updateExportProgress(100, "Concluído!");
            if (typeof showToast === "function") {
              showToast(picked.fellBack ? "MP4 não suportado neste navegador; exportado em WebM." : `Vídeo ${picked.ext.toUpperCase()} exportado.`, "success");
            }
          }
        }

        if (state.cancelled && typeof showToast === "function") {
          showToast("Exportação cancelada.", "info");
        }
      } catch (err) {
        console.error("Erro ao exportar animação:", err);
        if (typeof showToast === "function") showToast("Falha ao exportar animação: " + (err?.message || err), "error");
      } finally {
        window.removeEventListener("beforeunload", onBeforeUnload);
        this._animExportState = null;
        this.stopAnimation?.();
        this.clearAnimationPose?.();
        this.selectedItems = prevSel.filter(s => this.findItem?.(s.kind, s.id));
        this.syncSelectionDOMClasses?.();
        this.renderAnimStepBadges?.();
        if (startBtn) startBtn.disabled = false;
        if (closeBtn) closeBtn.disabled = false;
        if (cancelBtn) cancelBtn.hidden = true;
      }
    }
  });
})();
