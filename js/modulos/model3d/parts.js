// Janela Peças: esboços salvos, pastas, renomear e visibilidade. Completa o window.Model3DStudio.
(() => {
  const EYE = (shown) => (shown ? "●" : "◌");
  const ICON = {
    folder: `<svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
  };

  // Desenha a malha numa miniatura, vista de frente, da direita e um pouco de cima
  function drawSolid({ vertices, triangles }, rotation, hole, size = 48) {
    const [rx, ry, rz] = rotation.map((v) => (v * Math.PI) / 180), [cx, sx, cy, sy, cz, sz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
    const count = vertices.length / 3, P = new Float64Array(count * 3); // [direita, cima, profundidade]
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < count * 3; i += 3) {
      const a = vertices[i], b = vertices[i + 1], c = vertices[i + 2], x = a * cz - b * sz, y = a * sz + b * cz, z = c * cy - x * sy, u = c * sy + x * cy, v = y * cx - z * sx, w = y * sx + z * cx;
      const right = (P[i] = 0.707 * u + 0.707 * v), up = (P[i + 1] = -0.354 * u + 0.354 * v + 0.866 * w);
      P[i + 2] = 0.612 * u - 0.612 * v + 0.5 * w;
      if (right < x0) x0 = right;
      if (right > x1) x1 = right;
      if (up < y0) y0 = up;
      if (up > y1) y1 = up;
    }
    const scale = (size - 4) / Math.max(x1 - x0, y1 - y0, 1e-6), faces = [], depth = [], shade = [];
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nz = ux * vy - uy * vx;
      if (nz <= 0) continue; // face de trás
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz;
      faces.push(i);
      depth.push(P[a + 2] + P[b + 2] + P[c + 2]);
      shade.push(0.45 + 0.55 * Math.max(0, (nx * -0.3 + ny * 0.7 + nz * 0.65) / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)));
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    const color = hole ? [148, 163, 184] : [129, 140, 248], mx = (x0 + x1) / 2, my = (y0 + y1) / 2, X = (p) => size / 2 + (P[p] - mx) * scale, Y = (p) => size / 2 - (P[p + 1] - my) * scale;
    const paint = (k) => `rgb(${color.map((c) => Math.round(Math.min(255, c * k * 1.15))).join(",")})`;
    const order = faces.map((_, k) => k).sort((a, b) => depth[a] - depth[b]);
    if (faces.length <= 6000) {
      for (const k of order) {
        const i = faces[k];
        ctx.fillStyle = ctx.strokeStyle = paint(shade[k]);
        ctx.beginPath();
        for (let j = 0; j < 3; j++) { const p = triangles[i + j] * 3; if (j) ctx.lineTo(X(p), Y(p)); else ctx.moveTo(X(p), Y(p)); }
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
      return canvas.toDataURL();
    }
    // Malha pesada: cada triângulo é menor que um ponto da miniatura. Pinta os pontos direto, de trás para a frente, numa imagem maior
    const big = size * 2, sheet = document.createElement("canvas"), pen = ((sheet.width = sheet.height = big), sheet.getContext("2d")), image = pen.createImageData(big, big), px = image.data;
    for (const k of order) {
      const i = faces[k], [a, b, c] = [0, 1, 2].map((j) => triangles[i + j] * 3), light = shade[k] * 1.15, xs = [X(a) * 2, X(b) * 2, X(c) * 2], ys = [Y(a) * 2, Y(b) * 2, Y(c) * 2];
      const left = Math.floor(Math.min(...xs)), end = Math.ceil(Math.max(...xs)), top = Math.floor(Math.min(...ys)), low = Math.ceil(Math.max(...ys)), tiny = end - left < 3 && low - top < 3;
      const side = (p, q, x, y) => (xs[q] - xs[p]) * (y - ys[p]) - (ys[q] - ys[p]) * (x - xs[p]);
      for (let y = Math.max(0, top); y < Math.min(big, low); y++) for (let x = Math.max(0, left); x < Math.min(big, end); x++) {
        if (!tiny && (side(0, 1, x + 0.5, y + 0.5) > 0.7 || side(1, 2, x + 0.5, y + 0.5) > 0.7 || side(2, 0, x + 0.5, y + 0.5) > 0.7)) continue;
        const o = (y * big + x) * 4;
        for (let j = 0; j < 3; j++) px[o + j] = Math.min(255, color[j] * light);
        px[o + 3] = 255;
      }
    }
    pen.putImageData(image, 0, 0);
    ctx.drawImage(sheet, 0, 0, size, size);
    return canvas.toDataURL();
  }

  const THUMBS = 1500; // miniaturas guardadas

  const COTAS = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6v12M20 6v12M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/></svg>`;

  Object.assign(window.Model3DStudio, {
    thumbs: new Map(),
    drawSolid,

    // Miniatura ao lado do nome: o desenho do esboço ou o sólido
    thumbHTML(f) {
      if (this.CONSTRUCTION.includes(f.type)) {
        const icon = this.SOLID_ICONS[{ plane: "cplane", axis: "caxis", point: "cpoint" }[f.type]];
        return `<svg class="m3d-thumb" viewBox="0 0 24 24" fill="none" stroke="#c084fc" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>`;
      }
      if (f.type === "electronic") {
        const icon = this.ELECTRONICS_ICON || "M7 7h10v10H7zM9 3v4M12 3v4M15 3v4M9 17v4M12 17v4M15 17v4M3 9h4M3 12h4M3 15h4M17 9h4M17 12h4M17 15h4";
        return `<svg class="m3d-thumb" viewBox="0 0 24 24" fill="none" stroke="${f.hole ? "#94a3b8" : "#38bdf8"}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>`;
      }
      if (f.type === "sketch") {
        const lines = f.params.loops.map((loop) => this.outline(loop));
        const all = lines.flat();
        const [x0, x1, y0, y1] = [0, 1].flatMap((i) => [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))]);
        const side = Math.max(x1 - x0, y1 - y0, 1) * 1.15;
        return `<svg class="m3d-thumb" viewBox="${(x0 + x1 - side) / 2} ${-(y0 + y1 + side) / 2} ${side} ${side}" aria-hidden="true">${lines
          .map((line) => `<polyline fill="none" stroke="#38bdf8" stroke-width="${side / 16}" stroke-linejoin="round" points="${line.map(([x, y]) => `${x},${-y}`).join(" ")}"/>`).join("")}</svg>`;
      }
      const key = JSON.stringify([f.type, f.params, f.rotation, !!f.mirror, !!f.hole, f.children]);
      // A forma que acabou de ser calculada já serve: sem isso o motor refazia a peça só para a miniatura
      if (this.ready?.id === f.id && !this.thumbs.get(key)) this.thumbs.set(key, drawSolid(this.ready.data, f.rotation, f.hole));
      if (this.thumbs.get(key) === undefined) this.makeThumb(key, f);
      const image = this.thumbs.get(key);
      return image ? `<img class="m3d-thumb" src="${image}" alt="">` : `<span class="m3d-thumb"></span>`;
    },

    makeThumb(key, f) {
      this.thumbs.set(key, null); // pedido em andamento
      this.thumbJobs.push({ key, feature: JSON.parse(JSON.stringify(f)) });
      this.nextThumb();
    },

    thumbJobs: [],
    // Uma por vez, com o motor livre: as miniaturas não atrasam o que a pessoa está fazendo
    nextThumb() {
      if (this.thumbTimer || !this.thumbJobs.length) return;
      this.thumbTimer = setTimeout(async () => {
        const wanted = this.windows.tree?.open && this.root?.isConnected;
        // Lista fechada: fica para quando ela abrir
        if (!wanted) for (const { key } of this.thumbJobs.splice(0)) this.thumbs.delete(key);
        const until = performance.now() + 8;
        while (this.thumbJobs.length && !this.pending.size && performance.now() < until) {
          const { key, feature } = this.thumbJobs.shift();
          try {
            // A forma que está na cena serve; só a de um passo de dentro precisa do motor
            const shape = JSON.stringify([feature.type, feature.params, !!feature.mirror, feature.children]), shown = !this.tool && this.landed.get(feature.id) === shape && this.view?.geometryOf(feature.id);
            const data = shown ? { vertices: shown.attributes.position.array, triangles: shown.index.array } : await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
            this.thumbs.set(key, drawSolid(data, feature.rotation, feature.hole));
            if (this.thumbs.size > THUMBS) this.thumbs.delete(this.thumbs.keys().next().value);
          } catch (e) { e.cancelled ? this.thumbs.delete(key) : this.thumbs.set(key, ""); }
          this.thumbReady = true;
        }
        this.thumbTimer = null;
        if (this.thumbReady && !this.pending.size) { this.thumbReady = false; this.refreshTree(); }
        this.nextThumb();
      }, this.pending.size ? 120 : 0);
    },

    renaming: null, // id da peça ou pasta que está sendo renomeada

    folders() {
      return (this.model.folders ||= []);
    },

    folderOf(f) {
      return this.folders().find((folder) => folder.id === f.folder) || null;
    },

    // Visível na cena: o olho da peça e o da pasta
    isShown(f) {
      return f.visible !== false && !this.folderPath(this.folderOf(f)).some((folder) => folder.hidden);
    },

    // A pasta e as que estão acima dela
    folderPath(folder) {
      const path = [];
      while (folder && !path.includes(folder)) {
        path.push(folder);
        folder = this.folders().find((f) => f.id === folder.parent);
      }
      return path;
    },

    moveFolder(id, parent) {
      const folder = this.folders().find((f) => f.id === id);
      const target = this.folders().find((f) => f.id === parent);
      // Uma pasta não entra nela mesma nem numa que está dentro dela
      if (!folder || this.folderPath(target).includes(folder)) return;
      folder.parent = parent || undefined;
      this.save();
      this.refresh();
    },

    // Só esta peça na cena; `null` volta a mostrar todas
    isolate(id) {
      this.folders().forEach((folder) => { folder.hidden = false; });
      // Voltar a mostrar tudo devolve o que estava à vista antes (desenhos já usados continuam escondidos)
      const before = !id && this.beforeIsolate?.model === this.model ? this.beforeIsolate.ids : null;
      if (id) this.beforeIsolate = { model: this.model, ids: new Set(this.model.features.filter((f) => f.visible !== false).map((f) => f.id)) };
      this.change((list) => list.forEach((f) => { f.visible = id ? f.id === id : !before || before.has(f.id); }));
      this.save();
      this.refresh();
    },

    toggleOrigin(key) {
      const origin = (this.model.origin ||= { grid: true, axes: true });
      origin[key] = !(origin[key] ?? (key === "grid" || key === "axes"));
      this.save();
      this.refresh();
    },

    originHTML() {
      const origin = this.model.origin || {};
      const items = [["grid", "Grade", true], ["axes", "Eixos", true], ["xy", "Plano XY", false], ["xz", "Plano XZ", false], ["yz", "Plano YZ", false]];
      return `<div class="m3d-row m3d-folder m3d-origin">
          <button type="button" class="m3d-caret" data-origin-open title="${this.originOpen ? "Fechar" : "Abrir"}">${this.originOpen ? "▾" : "▸"}</button>
          <button type="button" class="m3d-row-name" data-origin-open>Origem</button>
        </div>${this.originOpen ? items.map(([key, label, initial]) => `<div class="m3d-row inside">
          <span class="m3d-row-name">${label}</span>
          <button type="button" class="m3d-eye" data-origin="${key}" title="${(origin[key] ?? initial) ? "Ocultar" : "Mostrar"}">${EYE(origin[key] ?? initial)}</button>
        </div>`).join("") : ""}`;
    },

    createSubfolder(parent) {
      this.createFolder();
      const folder = this.folders().at(-1);
      folder.parent = parent;
      folder.closed = false;
      const above = this.folders().find((f) => f.id === parent);
      if (above) above.closed = false;
      this.save();
      this.refresh();
    },

    createFolder(itemIds = []) {
      let n = 1;
      while (this.folders().some((f) => f.name === `Pasta ${n}`)) n++;
      const folder = { id: this.uid("d"), name: `Pasta ${n}` };
      this.folders().push(folder);
      this.renaming = folder.id;
      this.save();
      this.moveToFolder(itemIds, folder.id);
    },

    // Aceita peças e imagens de referência
    moveToFolder(itemIds, folderId) {
      const ids = new Set(itemIds);
      const images = Object.entries(this.model.images || {}).filter(([id]) => ids.has(id));
      images.forEach(([, placed]) => { placed.folder = folderId || undefined; });
      if (images.length) this.save();
      if (this.model.features.some((f) => ids.has(f.id))) this.change((list) => list.forEach((f) => { if (ids.has(f.id)) f.folder = folderId || undefined; }));
      this.refresh();
    },

    // Excluir a pasta não apaga o que está dentro: os itens voltam para a lista
    removeFolder(id) {
      const parent = this.folders().find((f) => f.id === id)?.parent || null;
      this.folders().forEach((f) => { if (f.parent === id) f.parent = parent || undefined; });
      this.model.folders = this.folders().filter((f) => f.id !== id);
      this.save();
      this.moveToFolder([...this.model.features.filter((f) => f.folder === id).map((f) => f.id), ...Object.keys(this.model.images || {}).filter((key) => this.model.images[key].folder === id)], parent);
    },

    toggleCotas(id) {
      this.change((list) => { const f = list.find((i) => i.id === id); if (f) f.hideCotas = !f.hideCotas; });
    },

    toggleShown(id) {
      const folder = this.folders().find((f) => f.id === id);
      if (folder) {
        folder.hidden = !folder.hidden;
        this.save();
        return this.refresh();
      }
      this.change((list) => { const f = list.find((i) => i.id === id); if (f) f.visible = f.visible === false; });
    },

    finishRename(value) {
      const id = this.renaming;
      if (!id) return;
      this.renaming = null;
      const name = value?.trim();
      const folder = this.folders().find((f) => f.id === id);
      if (folder && name) {
        folder.name = name;
        this.save();
      } else if (name && this.model.images?.[id]) {
        this.renameImage(id, name);
        window.Model3DFiles?.render();
      } else if (name) this.change((list) => {
        const f = list.find((i) => i.id === id);
        if (!f) return;
        this.renameReferences(f.name, name);
        f.name = name;
      });
      this.refresh();
    },

    startRename(id) {
      this.renaming = id;
      if (!this.windows.tree?.open) this.togglePanel("tree", true);
      else this.refresh();
    },

    /* ---------------- lista ---------------- */
    treeHTML() {
      const esc = (s) => escapeHtml(String(s));
      const label = (id, name, attr, icon = "") => (this.renaming === id
        ? `<input class="m3d-field m3d-rename" type="text" value="${esc(name)}" aria-label="Novo nome">`
        : `<button type="button" class="m3d-row-name" ${attr}>${icon}${esc(name)}</button>`);
      const eye = (id, shown) => `<button type="button" class="m3d-eye" data-eye="${id}" title="${shown ? "Ocultar" : "Mostrar"}">${EYE(shown)}</button>`;
      const row = (f, inside) => `
        <div class="m3d-row${inside ? " inside" : ""}${this.selection.includes(f.id) ? " on" : ""}" data-item="${f.id}" draggable="${this.renaming !== f.id}">
          ${label(f.id, f.hole ? `${f.name} (furo)` : f.name, `data-pick="${f.id}"`, this.thumbHTML(f))}
          ${this.hasCotas(f) ? `<button type="button" class="m3d-eye m3d-cotas-eye${f.hideCotas ? " off" : ""}" data-cotas="${f.id}" title="${f.hideCotas ? "Mostrar cotas" : "Ocultar cotas"}" aria-label="${f.hideCotas ? "Mostrar cotas" : "Ocultar cotas"}" aria-pressed="${!f.hideCotas}">${COTAS}</button>` : ""}
          ${eye(f.id, f.visible !== false)}
        </div>${f.children ? this.historyRows(f.children, [f.id]) : ""}`;
      // Imagens de referência colocadas neste modelo (as ocultas também, para voltar a mostrar)
      const placedImages = Object.entries(this.model.images || {});
      const imageRow = ([id, placed], inside) => {
        const image = this.images?.find((i) => i.id === id);
        if (!image) return "";
        const url = this.cachedImage(id);
        if (!url) this.imageUrl(id).then((loaded) => loaded && this.refreshTree());
        const thumb = url ? `<img class="m3d-thumb" src="${url}" alt="">` : `<span class="m3d-thumb"></span>`;
        return `
          <div class="m3d-row${inside ? " inside" : ""}${this.selectedImage === id ? " on" : ""}" data-image="${id}" draggable="${this.renaming !== id}">
            ${label(id, image.name, `data-image-pick="${id}"`, thumb)}
            <button type="button" class="m3d-eye" data-image-eye="${id}" title="${placed.hidden ? "Mostrar" : "Ocultar"}">${EYE(!placed.hidden)}</button>
          </div>`;
      };
      const features = this.model.features;
      const known = new Set(this.folders().map((f) => f.id));
      const tree = (parent) => this.folders().filter((f) => (known.has(f.parent) ? f.parent : null) === parent).map((folder) => `
        <div class="m3d-row m3d-folder" data-folder="${folder.id}" draggable="${this.renaming !== folder.id}">
          <button type="button" class="m3d-caret" data-caret="${folder.id}" title="${folder.closed ? "Abrir" : "Fechar"}">${folder.closed ? "▸" : "▾"}</button>
          ${label(folder.id, folder.name, `data-folder-name="${folder.id}"`, ICON.folder)}
          ${eye(folder.id, !folder.hidden)}
        </div>${folder.closed ? "" : `<div class="m3d-folder-body" data-body="${folder.id}">${tree(folder.id)}${features.filter((f) => f.folder === folder.id).map((f) => row(f, true)).join("")
          + placedImages.filter(([, p]) => p.folder === folder.id).map((entry) => imageRow(entry, true)).join("")}</div>`}`).join("");
      const folders = tree(null);
      const loose = features.filter((f) => !this.folderOf(f)).map((f) => row(f, false)).join("");
      const images = placedImages.filter(([, p]) => !this.folderOf(p)).map((entry) => imageRow(entry, false)).join("");
      return `${this.originHTML()}${folders}${loose}${images}
        ${images || features.length || this.folders().length ? "" : "<p>Clique com o botão direito no espaço vazio para adicionar uma forma.</p>"}`;
    },

    // Abre ou fecha a pasta: o conteúdo desliza e os itens abaixo acompanham
    toggleFolder(id) {
      const folder = this.folders().find((f) => f.id === id);
      const body = () => this.root.querySelector(`.m3d-folder-body[data-body="${id}"]`);
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const slide = (node, open) => {
        const full = { height: `${node.offsetHeight}px`, opacity: 1, transform: "none" };
        const shut = { height: "0px", opacity: 0, transform: "translateY(-6px)" };
        return node.animate(open ? [shut, full] : [full, shut], { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: open ? "none" : "forwards" });
      };
      const set = (closed) => {
        folder.closed = closed;
        this.save();
        this.refresh();
      };
      const shown = body();
      if (!folder.closed && shown && !calm) {
        if (shown.dataset.closing) return;
        shown.dataset.closing = "true";
        this.root.querySelector(`[data-caret="${id}"]`).textContent = "▸";
        slide(shown, false).onfinish = () => set(true);
        return;
      }
      set(!folder.closed);
      const opened = body();
      if (opened && !calm) slide(opened, true);
    },

    // Só a lista, sem redesenhar o resto da tela
    refreshTree() {
      // Trocar a lista no meio do deslize de uma pasta cortaria a animação
      if ([...(this.root?.querySelectorAll(".m3d-folder-body") || [])].some((body) => body.getAnimations().length)) return;
      if (this.root?.isConnected && this.model && !this.renaming) this.fillPanel("tree", "Peças", () => this.treeHTML() + (this.jointsHTML?.() || ""));
    },

    // Chamado depois de desenhar a janela: devolve o foco ao campo de renomear
    focusRename() {
      const input = this.root.querySelector(".m3d-rename");
      if (!input) return;
      input.focus();
      input.select();
    },

    bindTree(root) {
      const tree = root.querySelector(".m3d-tree");
      tree.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        const d = b.dataset;
        if (d.originOpen !== undefined) { this.originOpen = !this.originOpen; return this.refreshTree(); }
        if (d.origin) return this.toggleOrigin(d.origin);
        if (d.bodyEye) return this.toggleBody(d.bodyEye.split("/"));
        if (d.imageEye) return this.isPlaced(d.imageEye) ? this.hideImage(d.imageEye) : this.placeImage(d.imageEye);
        if (d.imagePick) {
          if (e.detail === 2) return this.startRename(d.imagePick);
          return this.isPlaced(d.imagePick) && this.view.selectImage(d.imagePick);
        }
        // Segundo clique seguido no nome renomeia
        if (e.detail === 2 && (d.pick || d.folderName)) return this.startRename(d.pick || d.folderName);
        if (d.caret) this.toggleFolder(d.caret);
      });
      tree.addEventListener("keydown", (e) => {
        if (!e.target.classList.contains("m3d-rename")) return;
        e.stopPropagation();
        if (e.key === "Enter") this.finishRename(e.target.value);
        else if (e.key === "Escape") this.finishRename(null);
      });
      tree.addEventListener("focusout", (e) => {
        const input = e.target;
        if (!input.classList.contains("m3d-rename")) return;
        // Redesenhar a lista também tira o foco: só conta se o campo continuar na tela
        setTimeout(() => { if (input.isConnected) this.finishRename(input.value); }, 0);
      });

      // Arrastar um item para uma pasta (soltar fora de pasta tira de dentro)
      tree.addEventListener("dragstart", (e) => {
        const folder = e.target.closest?.("[data-folder]");
        if (folder) {
          e.dataTransfer.setData("application/x-m3d", JSON.stringify({ folder: folder.dataset.folder }));
          e.dataTransfer.effectAllowed = "move";
          return;
        }
        const row = e.target.closest?.("[data-item], [data-image]");
        if (!row) return;
        const id = row.dataset.item || row.dataset.image;
        const ids = this.selection.includes(id) ? this.selection : [id];
        e.dataTransfer.setData("application/x-m3d", JSON.stringify(ids));
        e.dataTransfer.effectAllowed = "move";
      });
      const dropRow = (e) => e.target.closest?.("[data-folder]");
      tree.addEventListener("dragover", (e) => {
        if (!e.dataTransfer.types.includes("application/x-m3d")) return;
        e.preventDefault();
        tree.querySelectorAll(".drop").forEach((el) => el.classList.remove("drop"));
        dropRow(e)?.classList.add("drop");
      });
      tree.addEventListener("dragleave", (e) => dropRow(e)?.classList.remove("drop"));
      tree.addEventListener("drop", (e) => {
        const data = e.dataTransfer.getData("application/x-m3d");
        if (!data) return;
        e.preventDefault();
        // Soltar sobre um item de dentro de uma pasta vale como soltar na pasta
        const inside = e.target.closest?.("[data-item], [data-image]");
        const over = inside && (this.model.images?.[inside.dataset.image] || this.model.features.find((f) => f.id === inside.dataset.item));
        const target = dropRow(e)?.dataset.folder || over?.folder;
        const moved = JSON.parse(data);
        if (moved.folder) return this.moveFolder(moved.folder, target);
        this.moveToFolder(moved, target);
      });

      tree.addEventListener("contextmenu", (e) => {
        const step = e.target.closest(".m3d-row.child")?.querySelector("[data-child]");
        if (step) {
          e.preventDefault();
          return this.openStepMenu(step.dataset.child.split("/"), e.clientX, e.clientY);
        }
        const image = e.target.closest("[data-image]")?.dataset.image;
        if (image && !e.target.closest("input")) {
          e.preventDefault();
          return this.openImageItemMenu(image, e.clientX, e.clientY);
        }
        const item = e.target.closest("[data-item]");
        const folder = e.target.closest("[data-folder]");
        if (!item && !folder) {
          if (e.target.closest("input")) return; // o campo de renomear mantém o menu do navegador
          e.preventDefault();
          return this.openEmptyMenu(e.clientX, e.clientY);
        }
        e.preventDefault();
        if (folder) this.openFolderMenu(folder.dataset.folder, e.clientX, e.clientY);
        else {
          if (!this.selection.includes(item.dataset.item)) this.select(item.dataset.item);
          this.openItemMenu(item.dataset.item, e.clientX, e.clientY);
        }
      });
    },

    // Menu simples da área vazia da lista
    openEmptyMenu(x, y) {
      this.closeRadial(true);
      this.closeEmptyMenu?.();
      const menu = document.createElement("div");
      menu.className = "m3d-menu m3d-empty-menu";
      menu.setAttribute("role", "menu");
      menu.innerHTML = '<button type="button" role="menuitem"><b>Criar nova pasta</b></button>';
      this.root.appendChild(menu);
      menu.style.left = `${Math.min(x, window.innerWidth - menu.offsetWidth - 8)}px`;
      menu.style.top = `${Math.min(y, window.innerHeight - menu.offsetHeight - 8)}px`;
      const outside = (e) => { if (!menu.contains(e.target)) close(); };
      const escape = (e) => { if (e.key === "Escape") close(); };
      const close = () => {
        menu.remove();
        document.removeEventListener("pointerdown", outside, true);
        document.removeEventListener("keydown", escape, true);
        this.closeEmptyMenu = null;
      };
      this.closeEmptyMenu = close;
      document.addEventListener("pointerdown", outside, true);
      document.addEventListener("keydown", escape, true);
      menu.addEventListener("contextmenu", (e) => e.preventDefault());
      menu.querySelector("button").addEventListener("click", () => {
        close();
        this.createFolder();
      });
    },

    /* ---------------- menus circulares da lista ---------------- */
    // Passo do histórico (a peça guardada dentro de um acabamento ou grupo)
    openStepMenu(path, x, y) {
      this.selectChild(path);
      const f = this.resolve(path);
      const label = this.refineLabel(f);
      const body = path.length > 1 && this.resolve(path.slice(0, -1))?.params.op === "component";
      this.openRadial(x, y, [
        ...(body ? [["takeout", "Tirar do componente", "M9 5H5v14h4M14 8l4 4-4 4M18 12H9"]] : []),
        ...(label ? [["tune", `Editar ${label}`, "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6"]] : []),
        ...(f.params.loops ? [["edit", "Editar esboço", "M4 20h16M6 15l9-9 3 3-9 9H6z"]] : []),
        ["measures", "Editar medidas", "M3 8h18v8H3zM7 8v3M11 8v4M15 8v3"],
      ], (action) => {
        if (action === "takeout") this.takeOutBody(path);
        else if (action === "tune") this.editRefine(path);
        else if (action === "edit") this.editSketch();
        else this.togglePanel("props", true);
      });
    },

    openFolderMenu(id, x, y) {
      const folder = this.folders().find((f) => f.id === id);
      this.openRadial(x, y, [
        ["rename", "Renomear", "M4 20h4L19 9l-4-4L4 16zM13 7l4 4"],
        ["sub", "Nova subpasta", "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 14h6M12 11v6"],
        ["show", folder.hidden ? "Mostrar a pasta" : "Ocultar a pasta", "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
        ["remove", "Excluir a pasta (os itens ficam)", "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"],
      ], (action) => {
        if (action === "rename") this.startRename(id);
        else if (action === "sub") this.createSubfolder(id);
        else if (action === "show") this.toggleShown(id);
        else this.removeFolder(id);
      });
    },

    // Menu de um esboço (na lista ou na cena) ou de um item da lista
    openItemMenu(id, x, y) {
      const f = this.model.features.find((i) => i.id === id);
      if (!f) return;
      const label = this.refineLabel(f);
      const solid = f.type === "sketch" ? this.solidItems(!!f.params.onFace) : [];
      const items = [
        ...(label ? [["tune", `Editar ${label}`, "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6"]] : []),
        ...(!this.isFlat(f) || f.type === "plane" ? [["measures", "Editar medidas", "M3 8h18v8H3zM7 8v3M11 8v4M15 8v3"]] : []),
        ...(f.type === "form" ? [["formedit", "Editar forma livre", this.SOLID_ICONS.formedit]] : []),
        ...(f.params.loops ? [["edit", "Editar esboço", "M4 20h16M6 15l9-9 3 3-9 9H6z"]] : []),
        ...solid,
        ...(f.type === "plane" ? [["sketchon", "Esboçar neste plano", "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"]] : []),
        ["rename", "Renomear", "M4 20h4L19 9l-4-4L4 16zM13 7l4 4"],
        ["folder", "Mover para pasta", "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 14h6M12 11v6"],
        ["show", f.visible === false ? "Mostrar" : "Ocultar", "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
        f.visible !== false && this.model.features.length > 1 && this.model.features.every((i) => i.id === f.id || i.visible === false)
          ? ["showall", "Mostrar tudo", "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 3l2 2M5 3L3 5"]
          : ["isolate", "Isolar (só esta peça)", "M12 9a3 3 0 1 0 .01 0M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"],
        ...(this.hasCotas(f) ? [["cotas", f.hideCotas ? "Mostrar cotas" : "Ocultar cotas", "M4 6v12M20 6v12M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"]] : []),
        ["remove", "Excluir", "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"],
      ];
      items.variants = solid.variants;
      this.openRadial(x, y, items, (action) => {
        if (action === "tune") this.editRefine([id]);
        else if (action === "measures") this.togglePanel("props", true);
        else if (action === "edit") this.editSketch();
        else if (action === "formedit") this.editForm(id);
        else if (action === "rename") this.startRename(id);
        else if (action === "folder") this.openMoveMenu(x, y);
        else if (action === "show") this.toggleShown(id);
        else if (action === "cotas") this.toggleCotas(id);
        else if (action === "isolate") this.isolate(id);
        else if (action === "showall") this.isolate(null);
        else if (action === "more") this.openSolidMenu(id, x, y);
        else if (action === "sketchon") this.sketchOnPlane(id);
        else if (this.solidChoice(action, x, y, (type, options) => this.solidFromSaved(id, type, options))) return;
        else this.removeSelected();
      });
    },

    // Imagem na lista: as mesmas opções de uma peça (sem medidas); mover e girar ficam no menu da cena
    openImageItemMenu(id, x, y) {
      const placed = this.model.images?.[id];
      if (!placed) return;
      if (this.isPlaced(id)) this.view.selectImage(id);
      this.openRadial(x, y, [
        ["rename", "Renomear", "M4 20h4L19 9l-4-4L4 16zM13 7l4 4"],
        ["folder", "Mover para pasta", "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 14h6M12 11v6"],
        ["show", placed.hidden ? "Mostrar" : "Ocultar", "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
        ["remove", "Excluir", "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"],
      ], (action) => {
        if (action === "rename") this.startRename(id);
        else if (action === "folder") this.openMoveMenu(x, y, [id]);
        else if (action === "show") placed.hidden ? this.placeImage(id) : this.hideImage(id);
        else this.confirmDeleteImage(id);
      });
    },

    openMoveMenu(x, y, ids = [...this.selection]) {
      this.openRadial(x, y, [
        ...this.folders().slice(0, 6).map((f, i) => [f.id, `Para “${f.name}”`, `#${i + 1}`]),
        ["new", "Nova pasta com o item", "M12 5v14M5 12h14"],
        ["none", "Fora das pastas", "M12 19V5M6 11l6-6 6 6"],
      ], (choice) => {
        if (choice === "new") this.createFolder(ids);
        else this.moveToFolder(ids, choice === "none" ? null : choice);
      });
    },
  });
})();
