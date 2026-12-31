// Aparência: biblioteca de texturas, decalques, vistas salvas, estilos visuais, render e gravação de animações.
// Completa o window.Model3DStudio.
(() => {
  const studio = window.Model3DStudio;
  const esc = (s) => escapeHtml(String(s ?? ""));
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const text = (v, digits = 2) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: digits, useGrouping: false });
  const options = (list, now) => list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(now ?? "") ? " selected" : ""}>${esc(l)}</option>`).join("");
  const button = (action, label, extra = "") => `<button type="button" class="m3d-btn" data-p="${action}" ${extra}>${label}</button>`;
  const clean = (name) => name.replace(/[^\p{L}\p{N}_-]+/gu, "_");
  let library = null;
  const ready = async () => (library ||= await import("./textures.js"));

  /* ---------------- aparência de cada peça ---------------- */
  const previews = new Map(), lettering = new Map(), asked = new Set();
  Object.assign(studio, {
    loadLooks: ready,
    // { key, color?, size?, turn?, bump?, rough?, metal?, texture?, image? } completado com a biblioteca
    lookFrom(look, color) {
      if (!look || !library) return null;
      const [, , base, metal, rough, extra = {}] = library.LOOKS[look.key] || library.LOOKS.fosco;
      const out = { metal, rough, ...extra, ...look, base, color: color || look.color || base };
      if (look.texture !== undefined && look.texture !== extra.texture) { out.texture = look.texture; if (!look.dark) out.dark = null; out.bump = look.bump ?? 0.4; }
      if (look.image) out.image = this.pictureOf(look.image);
      return out;
    },
    // Um acabamento usa a aparência da peça de dentro; um grupo, a que for comum às peças dele
    ownLook(f) {
      if (f.look) return f.look;
      const inside = f.type === "group" ? (f.children || []).filter((c) => !c.hole) : (f.children || []).slice(0, 1), list = inside.map((c) => this.ownLook(c));
      return list.length && list.every((l) => l && JSON.stringify(l) === JSON.stringify(list[0])) ? list[0] : null;
    },
    lookOf(f) { return this.lookFrom(this.ownLook(f), f.color); },
    // No render, quem não tem aparência usa a do material dela
    renderLook(f) { return this.lookOf(f) || this.lookFrom({ key: library.DEFAULTS[this.materialKey(f)] || "fosco" }, f.color || ["pla", "petg", "outro"].includes(this.materialKey(f)) ? f.color || this.colorText(f) : undefined); },
    colorText(f) { const c = this.tintOf(f); return typeof c === "number" ? `#${c.toString(16).padStart(6, "0")}` : c; },
    // Imagem do gerenciador (guardada fora do modelo); chega depois se ainda não foi lida
    pictureOf(id) {
      const now = this.cachedImage?.(id);
      if (!now && !asked.has(id)) { asked.add(id); this.imageUrl(id).then((url) => { asked.delete(id); if (url && this.view) this.syncScene(); else if (!url) asked.add(id); }); }
      return now;
    },
    decalSource(d) {
      if (!d.text) return this.pictureOf(d.image);
      const family = window.PDFonts?.family("model3d") || "Inter, Arial, sans-serif";
      const key = JSON.stringify([d.text, d.ink, d.bold, family]);
      if (!lettering.has(key)) {
        const c = document.createElement("canvas"), g = c.getContext("2d"), font = `${d.bold === false ? 500 : 700} 160px ${family}`;
        g.font = font;
        c.width = Math.min(4096, Math.max(64, Math.ceil(g.measureText(d.text).width) + 40));
        c.height = 220;
        g.font = font;
        g.fillStyle = d.ink || "#111827";
        g.textBaseline = "middle";
        g.textAlign = "center";
        g.fillText(d.text, c.width / 2, 116, c.width - 20);
        lettering.set(key, c.toDataURL());
      }
      return lettering.get(key);
    },

    openLooks() {
      const chosen = () => this.selectedList().filter((f) => !this.isFlat(f));
      const set = (change, label = "Aparência") => {
        const ids = new Set(chosen().map((f) => f.id));
        if (!ids.size) return showToast("Escolha uma peça para mudar a aparência dela.", "info");
        this.noted(label, "color", (list) => list.forEach((f) => { if (ids.has(f.id)) change(f); }));
      };
      const picture = async (files) => { const [image] = await this.importImages([...files]); if (image) set((f) => { f.look = { ...(this.ownLook(f) || { key: "fosco" }), image: image.id, size: this.ownLook(f)?.size || 40 }; }, "Textura"); };
      this.openTool("looks", {
        title: "Aparências",
        after: (el) => ColorPicker.fields(el),
        html() {
          if (!library) return "<p>Carregando…</p>";
          const { LOOKS, TEXTURES } = library, one = chosen()[0], own = one && this.ownLook(one), full = one && this.lookOf(one), groups = [...new Set(Object.values(LOOKS).map((l) => l[1]))];
          return `<p>${chosen().length ? `${chosen().length === 1 ? esc(one.name) : `${chosen().length} peças`}: clique numa aparência.` : "Escolha uma ou mais peças na cena e clique numa aparência."}</p>
            ${full ? `<div class="m3d-relation">Cor <input type="color" data-k="color" value="${esc(full.color)}"> Aspereza <input type="range" data-k="rough" min="0" max="1" step="0.01" value="${full.rough}"> Metal <input type="range" data-k="metal" min="0" max="1" step="0.01" value="${full.metal}"></div>
              <div class="m3d-relation">Textura <select class="m3d-field" data-k="texture">${options([...Object.entries(TEXTURES), ...(this.images || []).map((i) => [`img:${i.id}`, `Imagem: ${i.name}`]), ["file", "Escolher um arquivo…"]], own.image ? `img:${own.image}` : full.texture || "")}</select></div>
              ${full.texture || full.image || own.image ? `<div class="m3d-relation">Tamanho <input class="m3d-field m3d-short" data-k="size" value="${text(full.size || 20)}"> mm · girar <input class="m3d-field m3d-short" data-k="turn" value="${text(full.turn || 0)}">° ${own.image ? "" : `Relevo <input type="range" data-k="bump" min="0" max="1.5" step="0.05" value="${full.bump || 0}">`}</div>` : ""}
              <div class="m3d-configs-actions">${button("none", "Tirar a aparência")}</div>` : ""}
            ${groups.map((g) => `<h4>${g}</h4><div class="m3d-looks">${Object.entries(LOOKS).filter(([, l]) => l[1] === g).map(([key, [name]]) => `<button type="button" class="m3d-look${own?.key === key ? " active" : ""}" data-p="look" data-key="${key}" title="${name}"><img alt="" src="${previews.get(key) || "data:,"}"><span>${name}</span></button>`).join("")}</div>`).join("")}
            <input type="file" accept="image/*" data-k="upload" hidden>
            <p>A aparência não muda o peso: esse vem do Material, nas Propriedades.</p>`;
        },
        click(action, el) {
          if (action === "look") set((f) => { f.look = { key: el.dataset.key }; delete f.color; });
          if (action === "none") set((f) => { delete f.look; });
        },
        change(t) {
          const k = t.dataset.k;
          if (k === "upload") return t.files.length && picture(t.files);
          if (k === "texture" && t.value === "file") { this.toolPanel.el.querySelector('[data-k="upload"]').click(); return this.renderTool(); }
          set((f) => {
            const look = { ...(this.ownLook(f) || { key: "fosco" }) };
            if (k === "color") { delete f.color; look.color = t.value; }
            else if (k === "texture") { delete look.image; delete look.texture; if (t.value.startsWith("img:")) Object.assign(look, { image: t.value.slice(4), size: look.size || 40 }); else look.texture = t.value; }
            else if (Number.isFinite(read(t.value))) look[k] = k === "size" ? Math.max(0.1, read(t.value)) : read(t.value);
            f.look = look;
          });
        },
      });
      ready().then(async (lib) => {
        this.syncScene();
        this.renderTool();
        for (const [key, l] of Object.entries(lib.LOOKS)) {
          if (previews.has(key) || !this.view) continue;
          previews.set(key, this.view.lookPreview(this.lookFrom({ key }), lib));
          const image = this.toolPanel?.key === "looks" && this.toolPanel.el.querySelector(`[data-key="${key}"] img`);
          if (image) image.src = previews.get(key);
          await new Promise((r) => setTimeout(r, 0)); // a janela não trava enquanto as amostras aparecem
          if (!l) break;
        }
      });
    },

    /* ---------------- decalques ---------------- */
    openDecals() {
      const state = { source: "text", words: "PaperDash", ink: "#111827", image: "", id: null, decal: null };
      const all = () => this.model.features.flatMap((f) => (f.decals || []).map((d) => ({ f, d })));
      const now = () => all().find(({ d }) => d.id === state.decal);
      const edit = (change) => this.noted("Decalque", "color", (list) => { for (const f of list) for (const d of f.decals || []) if (d.id === state.decal) change(d, f); });
      const measure = (src) => new Promise((resolve) => { const i = new Image(); i.onload = () => resolve(i.naturalHeight / i.naturalWidth || 1); i.onerror = () => resolve(1); i.src = src; });
      const stamp = async (id, hit) => {
        const f = this.model.features.find((x) => x.id === id);
        if (!f || this.isFlat(f)) return;
        const place = this.view.decalSpot(id, hit.point, hit.normal);
        if (state.decal) { // o escolhido muda de lugar
          const moving = now().d;
          return this.noted("Mover decalque", "color", (list) => { for (const x of list) if (x.decals) { x.decals = x.decals.filter((d) => d.id !== moving.id); if (!x.decals.length) delete x.decals; } const to = list.find((x) => x.id === id); to.decals = [...(to.decals || []), { ...moving, ...place }]; });
        }
        const content = state.source === "text" ? { text: state.words.trim(), ink: state.ink } : { image: state.image };
        if (!content.text && !content.image) return showToast(state.source === "text" ? "Escreva o texto do decalque." : "Escolha a imagem do decalque.", "info");
        if (content.image) await this.imageUrl(content.image);
        const src = this.decalSource(content);
        if (!src) return showToast("Não foi possível abrir essa imagem.", "error");
        const ratio = await measure(src), box = this.view.bounds(id), w = Math.max(1, Math.round(Math.max(...box.max.map((v, k) => v - box.min[k])) * 0.4)), decal = { id: this.uid("d"), ...content, ...place, angle: 0, w, h: Math.round(w * ratio * 100) / 100 };
        this.noted("Decalque", "color", (list) => { const to = list.find((x) => x.id === id); to.decals = [...(to.decals || []), decal]; });
        state.decal = decal.id;
        this.renderTool();
      };
      this.openTool("decals", {
        title: "Decalques",
        picking: () => true,
        after: (el) => ColorPicker.fields(el),
        html() {
          const list = all(), hit = now(), d = hit?.d;
          return `${d ? "" : `<div class="m3d-relation"><select class="m3d-field" data-k="source">${options([["text", "Texto"], ["image", "Imagem"]], state.source)}</select>
              ${state.source === "text" ? `<input class="m3d-field" data-k="words" value="${esc(state.words)}" aria-label="Texto"><input type="color" data-k="ink" value="${state.ink}" aria-label="Cor">` : `<select class="m3d-field" data-k="image">${options([["", "Escolher…"], ...(this.images || []).map((i) => [i.id, i.name]), ["file", "Abrir um arquivo…"]], state.image)}</select>`}</div>
              <p>Clique na peça, no lugar do decalque.</p>`}
            ${d ? `<div class="m3d-relation">Largura <input class="m3d-field m3d-short" data-e="w" value="${text(d.w)}"> mm · girar <input type="range" data-e="angle" min="-180" max="180" step="1" value="${d.angle || 0}"><input class="m3d-field m3d-short" data-e="angle" value="${text(d.angle || 0)}">°</div>
              <div class="m3d-relation">Opacidade <input type="range" data-e="opacity" min="0.05" max="1" step="0.05" value="${d.opacity ?? 1}">${d.text ? `<input class="m3d-field" data-e="text" value="${esc(d.text)}" aria-label="Texto"><input type="color" data-e="ink" value="${d.ink || "#111827"}" aria-label="Cor">` : ""}</div>
              <p>Clique em outro ponto para mudar o decalque de lugar.</p><div class="m3d-configs-actions">${button("done", "Pronto")}${button("drop", "Remover")}</div>` : ""}
            ${list.length ? `<h4>No modelo</h4>${list.map(({ f, d: x }) => `<div class="m3d-row"><button type="button" class="m3d-row-name${x.id === state.decal ? " active" : ""}" data-p="pick" data-id="${x.id}">${esc(x.text || this.images?.find((i) => i.id === x.image)?.name || "Imagem")}: ${esc(f.name)}</button></div>`).join("")}` : ""}
            <input type="file" accept="image/*" data-k="upload" hidden>`;
        },
        click(action, el) {
          if (action === "pick") { state.decal = el.dataset.id; return this.renderTool(); }
          if (action === "done") { state.decal = null; return this.renderTool(); }
          if (action === "drop") { const id = state.decal; state.decal = null; this.noted("Remover decalque", "color", (list) => { for (const f of list) if (f.decals) { f.decals = f.decals.filter((d) => d.id !== id); if (!f.decals.length) delete f.decals; } }); }
        },
        pick(id, more, hit) { if (id && hit?.point) stamp(id, hit); },
        async change(t) {
          const { k, e } = t.dataset;
          if (k === "upload") { const [image] = t.files.length ? await this.importImages([...t.files]) : []; if (image) state.image = image.id; return this.renderTool(); }
          if (k === "image" && t.value === "file") return this.toolPanel.el.querySelector('[data-k="upload"]').click();
          if (k) { state[k] = t.value; return this.renderTool(); }
          if (!e) return;
          const ratio = now().d.h / now().d.w;
          let shape = ratio;
          if (e === "text" || e === "ink") { if (!t.value.trim()) return this.renderTool(); shape = await measure(this.decalSource({ ...now().d, [e]: t.value })); }
          edit((d) => {
            if (e === "text" || e === "ink") { d[e] = t.value; d.h = Math.round(d.w * shape * 100) / 100; }
            else if (e === "w") { const w = read(t.value); if (w > 0) { d.h = Math.round(w * ratio * 100) / 100; d.w = w; } }
            else if (Number.isFinite(read(t.value))) d[e] = read(t.value);
          });
        },
      });
      ready();
    },

    /* ---------------- vistas salvas e estilos ---------------- */
    STYLES: [["shaded", "Sombreado com arestas"], ["smooth", "Só sombreado"], ["wire", "Aramado"], ["lines", "Linhas, sem as ocultas"], ["xray", "Raio X"], ["mesh", "Malha de triângulos"]],
    LENSES: [[45, "Normal (45°)"], [75, "Grande angular (75°)"], [28, "Teleobjetiva (28°)"], [12, "Quase sem perspectiva (12°)"], [2, "Sem perspectiva (paralela)"]],
    openViews() {
      const views = () => (this.model.views ||= []);
      const keep = () => { this.save(); this.renderTool(); };
      const shot = () => { const c = this.view.frame(192, 120, null); return c.toDataURL("image/webp", 0.7); };
      this.openTool("views", {
        title: "Vistas e estilos",
        html() {
          const lens = this.view.getCamera().fov;
          return `<div class="m3d-relation">Estilo <select class="m3d-field" data-k="style">${options(this.STYLES, this.view.style())}</select></div>
            <div class="m3d-relation">Lente <select class="m3d-field" data-k="lens">${options(this.LENSES, this.LENSES.reduce((a, b) => (Math.abs(b[0] - lens) < Math.abs(a[0] - lens) ? b : a))[0])}</select></div>
            <div class="m3d-configs-actions">${button("cut", "Vista em corte…")}</div>
            <h4>Vistas salvas</h4>
            ${views().map((v, i) => `<div class="m3d-saved-view"><button type="button" data-p="go" data-i="${i}" title="Ir para esta vista"><img alt="" src="${esc(v.image || "data:,")}"></button><div><input class="m3d-field" data-name="${i}" value="${esc(v.name)}" aria-label="Nome da vista"><div class="m3d-configs-actions">${button("update", "Atualizar", `data-i="${i}" title="Guardar a posição atual da câmera nesta vista"`)}${button("up", "↑", `data-i="${i}" aria-label="Subir"${i ? "" : " disabled"}`)}${button("drop", "Remover", `data-i="${i}"`)}</div></div></div>`).join("") || "<p>Nenhuma ainda. Posicione a câmera e salve.</p>"}
            <div class="m3d-configs-actions">${button("save", "Salvar a vista atual")}</div>`;
        },
        click(action, el) {
          const list = views(), i = Number(el.dataset.i), v = list[i];
          if (action === "cut") return this.openSection();
          if (action === "save") { let n = list.length + 1; while (list.some((x) => x.name === `Vista ${n}`)) n++; list.push({ id: this.uid("v"), name: `Vista ${n}`, ...this.view.getCamera(), style: this.view.style(), image: shot() }); return keep(); }
          if (action === "go") { if (v.style && v.style !== this.view.style()) this.view.setStyle(v.style); this.view.setCamera(v); return setTimeout(() => this.renderTool(), 500); }
          if (action === "update") Object.assign(v, this.view.getCamera(), { style: this.view.style(), image: shot() });
          if (action === "up") list.splice(i - 1, 0, list.splice(i, 1)[0]);
          if (action === "drop") list.splice(i, 1);
          keep();
        },
        change(t) {
          if (t.dataset.k === "style") this.view.setStyle(t.value);
          else if (t.dataset.k === "lens") this.view.setLens(Number(t.value));
          else if (t.dataset.name) { views()[t.dataset.name].name = t.value.trim() || views()[t.dataset.name].name; keep(); }
        },
      });
    },

    /* ---------------- render ---------------- */
    SIZES: [["1280x720", "HD (1280 × 720)"], ["1920x1080", "Full HD (1920 × 1080)"], ["3840x2160", "4K (3840 × 2160)"], ["1440x1440", "Quadrado (1440 × 1440)"], ["1080x1920", "Em pé (1080 × 1920)"]],
    async openRender() {
      if (!this.model.features.some((f) => this.isShown(f) && !this.isFlat(f) && !f.hole)) return showToast("Não há peças à vista.", "info");
      this.closeTool();
      const [lib, { createRender }] = await Promise.all([ready(), import("./render.js")]);
      for (const f of this.model.features) { const look = this.ownLook(f); if (look?.image) await this.imageUrl(look.image); }
      this.syncScene();
      const set = (this.model.render ||= {}), by = new Map(this.model.features.map((f) => [f.id, f]));
      const parts = this.view.stageParts().filter((p) => by.has(p.id) && !by.get(p.id).hole).map((p) => ({ ...p, look: this.renderLook(by.get(p.id)) }));
      const panel = document.createElement("div");
      panel.className = "m3d-render";
      this.root.appendChild(panel);
      const all = () => { const [width, height] = (set.size || "1280x720").split("x").map(Number); return { env: "estudio", samples: 160, background: "#e9edf3", floor: "shadow", light: 1, exposure: 1, soft: 0.2, blur: 0, turn: 0, ...set, width, height }; };
      const draw = () => {
        const s = all(), range = (k, label, min, max, step) => `<label><span>${label}</span><input type="range" data-r="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"></label>`, kind = s.background === "" ? "" : s.background === "env" ? "env" : "color";
        panel.querySelector("aside").innerHTML = `<header><b>Render</b><button type="button" class="m3d-btn" data-r="close" aria-label="Fechar">✕</button></header>
          <label><span>Ambiente</span><select class="m3d-field" data-r="env">${options(Object.entries(lib.ENVIRONMENTS).map(([k, e]) => [k, e.name]), s.env)}</select></label>
          ${range("turn", "Girar a luz", -180, 180, 5)}${range("light", "Luz", 0.2, 2.5, 0.05)}${range("exposure", "Exposição", 0.3, 2.5, 0.05)}${range("soft", "Sombra macia", 0, 0.8, 0.02)}${range("blur", "Desfoque do fundo", 0, 20, 1)}
          <label><span>Fundo</span><select class="m3d-field" data-r="back">${options([["color", "Uma cor"], ["env", "O ambiente"], ["", "Transparente"]], kind)}</select></label>
          ${kind === "color" ? `<label><span>Cor do fundo</span><input type="color" data-r="background" value="${s.background}"></label>` : ""}
          <label><span>Chão</span><select class="m3d-field" data-r="floor">${options([["shadow", "Só a sombra"], ...(kind === "color" ? [["gloss", "Polido (reflete)"]] : []), ["none", "Nenhum"]], s.floor)}</select></label>
          <label><span>Tamanho</span><select class="m3d-field" data-r="size">${options(this.SIZES, set.size || "1280x720")}</select></label>
          <label><span>Qualidade</span><select class="m3d-field" data-r="samples">${options([[48, "Rascunho"], [160, "Boa"], [500, "Alta"], [1500, "Máxima"]], s.samples)}</select></label>
          ${this.model.views?.length ? `<label><span>Vista</span><select class="m3d-field" data-r="view">${options([["", "Atual"], ...this.model.views.map((v) => [v.id, v.name])], "")}</select></label>` : ""}
          <div class="m3d-tool-progress"><span></span><i><em></em></i></div>
          <button type="button" class="m3d-btn on" data-r="save">Salvar imagem (PNG)</button>
          <p>Arraste na imagem para girar; a roda aproxima. Ela vai ficando mais limpa com o tempo.</p>`;
        ColorPicker.fields(panel); // cor do fundo
      };
      panel.innerHTML = '<div class="m3d-render-stage"><canvas></canvas></div><aside></aside>';
      draw();
      let job;
      const progress = (n, total) => { const box = panel.querySelector(".m3d-tool-progress"); if (!box) return; box.querySelector("em").style.width = `${(100 * n) / total}%`; box.querySelector("span").textContent = n < total ? `Melhorando a imagem: ${Math.floor((100 * n) / total)}%` : "Pronta"; };
      const keys = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
      const close = () => { document.removeEventListener("keydown", keys, true); job?.close(); panel.remove(); this.renderJob = null; };
      try { job = this.renderJob = createRender({ canvas: panel.querySelector("canvas"), parts, view: this.view.getCamera(), onChange: progress }); } catch (e) { close(); console.error(e); return showToast("A placa de vídeo não conseguiu abrir o render.", "error"); }
      job.shut = close;
      document.addEventListener("keydown", keys, true);
      job.set(all());
      panel.addEventListener("input", (e) => { const k = e.target.dataset.r; if (e.target.type === "range" || e.target.type === "color") { set[k] = e.target.type === "range" ? Number(e.target.value) : e.target.value; job.set(all()); this.save(); } });
      panel.addEventListener("change", (e) => {
        const k = e.target.dataset.r, v = e.target.value;
        if (e.target.tagName !== "SELECT") return;
        if (k === "view") { const view = this.model.views.find((x) => x.id === v); return job.place(view || this.view.getCamera()); }
        if (k === "back") set.background = v === "color" ? "#e9edf3" : v; else set[k] = k === "samples" ? Number(v) : v;
        if (k === "back" && v !== "color" && set.floor === "gloss") set.floor = "shadow";
        this.save();
        draw();
        job.set(all());
      });
      panel.addEventListener("click", async (e) => {
        const k = e.target.closest("button")?.dataset.r;
        if (k === "close") close();
        if (k === "save") this.download(await job.image(), `${clean(this.model.name)}_render.png`);
      });
    },

    /* ---------------- gravar animação ---------------- */
    // Fontes: { nome, disponível?, start(), at(t), end() }
    motionSources() {
      const loop = (t) => t * t * (3 - 2 * t), there = (t) => loop(t < 0.5 ? t * 2 : 2 - t * 2);
      // Cada animação da linha do tempo, com a duração e os quadros dela
      const timeline = Object.fromEntries((this.animations?.() || []).filter((a) => a.tracks.length || a.notes).map((a) => [`an:${a.id}`, { label: `Animação: ${a.name}`, ok: true, seconds: a.seconds, fps: a.fps, start: () => {}, at: async (t) => { await this.readyShapes(a, t * a.seconds); this.showAnimation(a.id, t * a.seconds); this.notesAt = t * a.seconds; }, paint: (canvas) => this.paintNotesOf(a, this.notesAt, canvas.getContext("2d"), canvas.width, canvas.height), end: () => this.stopTimeline(true) }]));
      return {
        ...timeline,
        spin: { label: "Giro em volta da peça", ok: true, start: () => { this.recordTurn = 0; }, at: (t) => { this.view.orbitBy((t - this.recordTurn) * 360); this.recordTurn = t; }, end: () => {} },
        joints: { label: "Movimento das juntas", ok: this.canAnimate?.(), start: () => this.beginRecordJoints(), at: (t, seconds) => this.animationFrame(t * seconds), end: () => this.stopAnimation(true) },
        explode: { label: "Abrir e montar (vista explodida)", ok: this.bodies().length > 1, start: () => { this.explodeBoxes = null; }, at: (t) => this.showExploded(there(t)), end: () => { this.exploded = undefined; this.view.setLines("explode", null); this.syncScene(); } },
        tour: { label: "Passeio pelas vistas salvas", ok: this.model.views?.length > 1, start: () => {}, at: (t) => { const v = this.model.views, x = t * (v.length - 1), i = Math.min(v.length - 2, Math.floor(x)); this.view.cameraBetween(v[i], v[i + 1], loop(x - i)); }, end: () => {} },
        sim: { label: "Resultado da simulação", ok: !!this.simPlayer, start: () => {}, at: (t) => this.simPlayer?.(t), end: () => this.simPlayer?.(1) },
      };
    },
    // Quadros com a luz do Render: `samples` amostras por quadro. source: a fonte, para medir por onde as peças passam
    async movieRender(source, { width, height, samples, stopped }) {
      const self = this;
      const [, { createRender }] = await Promise.all([ready(), import("./render.js")]), by = new Map(this.model.features.map((f) => [f.id, f]));
      for (const f of this.model.features) { const look = this.ownLook(f); if (look?.image) await this.imageUrl(look.image); }
      const worn = {};
      const parts = this.view.stageParts().filter((p) => by.has(p.id) && !by.get(p.id).hole).map((p) => ({ ...p, look: this.renderLook(by.get(p.id)) })), ids = new Set(parts.map((p) => p.id));
      if (!parts.length) throw new Error("não há peças à vista");
      // A luz e o chão são feitos para o espaço todo que a animação ocupa
      const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      source.start();
      for (let i = 0; i <= 24; i++) {
        await source.at(i / 24, source.seconds || 4);
        for (const id of ids) { const b = this.view.bounds(id); if (b) for (let k = 0; k < 3; k++) { bounds.min[k] = Math.min(bounds.min[k], b.min[k]); bounds.max[k] = Math.max(bounds.max[k], b.max[k]); } }
      }
      const canvas = document.createElement("canvas"), out = document.createElement("canvas"), set = this.model.render || {};
      Object.assign(out, { width, height });
      const pen = out.getContext("2d", { willReadFrequently: true }), job = createRender({ canvas, parts, view: this.view.getCamera(), bounds, manual: true });
      job.set({ env: "estudio", background: "#e9edf3", floor: "shadow", light: 1, exposure: 1, soft: 0.2, blur: 0, turn: 0, ...set, samples, width, height });
      return {
        async shoot() {
          const looks = new Map((self.timelineRun?.shown || []).map((f) => [f.id, f]));
          // Peças que mudaram de forma levam a malha nova para o render
          for (const [id, form] of self.formsShown || []) if (ids.has(id) && worn[id] !== form) { worn[id] = form; job.reshape(id, self.view.geometryOf(id)); }
          job.pose(new Map(self.view.stageParts().filter((p) => ids.has(p.id)).map((p) => [p.id, { matrix: p.matrix, fade: looks.get(p.id)?.fade, tint: looks.get(p.id)?.tint }])));
          job.place(self.view.getCamera());
          const image = await job.shoot(samples, stopped);
          pen.clearRect(0, 0, width, height);
          pen.drawImage(image, 0, 0);
          return out;
        },
        close: () => job.close(),
      };
    },
    // id: animação da linha do tempo que já vem escolhida
    openRecord(id) {
      if (this.anim) this.closeAnimation();
      const sources = () => Object.entries(this.motionSources()).filter(([, s]) => s.ok), own = (this.motionSources()[`an:${id || this.lastAnimation}`] && `an:${id || this.lastAnimation}`) || Object.keys(this.motionSources()).find((k) => k.startsWith("an:")), state = { source: this.simPlayer ? "sim" : own || (this.canAnimate?.() ? "joints" : "spin"), seconds: 4, fps: 24, size: "1280x720", type: "", back: "#ffffff", look: "scene", busy: false, stop: false };
      const pickSource = (k) => { const s = this.motionSources()[k]; state.source = k; state.fixed = s?.seconds; if (s?.seconds) Object.assign(state, { seconds: s.seconds, fps: s.fps }); };
      pickSource(state.source);
      let types = [];
      const go = async () => {
        const { record } = await import("../animacao/record.js"), source = this.motionSources()[state.source], [w, h] = state.size.split("x").map(Number), gif = state.type === "gif", k = gif ? Math.min(1, 640 / Math.max(w, h)) : 1, width = Math.round((w * k) / 2) * 2, height = Math.round((h * k) / 2) * 2;
        const camera = this.view.getCamera(), selection = this.selection;
        Object.assign(state, { busy: true, stop: false });
        this.selection = [];
        this.refresh();
        this.renderTool();
        this.recordFps = gif ? Math.min(state.fps, 25) : state.fps; // as formas dos parâmetros saem no ritmo do vídeo
        const samples = { scene: 0, draft: 24, good: 64, high: 200 }[state.look];
        let movie = null, screen = false;
        try {
          if (samples) movie = await this.movieRender(source, { width, height, samples, stopped: () => state.stop });
          source.start();
          if (!movie) { this.view.beginCapture(width, height, state.back); screen = true; }
          // Legendas e setas vão por cima da imagem pronta
          const signed = (canvas) => { source.paint?.(canvas); return canvas; };
          const draw = movie ? async (t) => { await source.at(t, state.seconds); return signed(await movie.shoot()); } : async (t) => { await source.at(t, state.seconds); return signed(this.view.capture()); };
          const blob = await record({ draw, seconds: state.seconds, fps: gif ? Math.min(state.fps, 25) : state.fps, width, height, type: state.type, mime: types.find((x) => x.ext === state.type)?.mime, progress: (v) => this.toolProgress(v, "Gravando…"), stopped: () => state.stop });
          if (blob) this.download(blob, `${clean(this.model.name)}_animacao.${state.type}`);
        } catch (e) { console.error(e); showToast(`Não foi possível gravar: ${e.message}`, "error"); }
        if (screen) this.view.endCapture();
        movie?.close();
        this.recordFps = null;
        source.end();
        this.view.setCamera(camera, 0);
        state.busy = false;
        this.selection = selection;
        this.refresh();
        this.toolProgress(null);
      };
      this.openTool("record", {
        title: "Gravar animação",
        html() {
          const s = state, off = s.busy ? "disabled" : "";
          return `<div class="m3d-relation">Mostrar <select class="m3d-field" data-k="source" ${off}>${options(sources().map(([k, x]) => [k, x.label]), s.source)}</select></div>
            <div class="m3d-relation">Duração <input class="m3d-field m3d-short" data-k="seconds" value="${text(s.seconds)}" ${off || (s.fixed ? 'disabled title="A duração é a da animação"' : "")}> s · <select class="m3d-field" data-k="fps" ${off}>${options([...new Set([12, 24, 30, 60, s.fps])].sort((a, b) => a - b).map((n) => [n, `${n} quadros/s`]), s.fps)}</select></div>
            <div class="m3d-relation">Formato <select class="m3d-field" data-k="type" ${off}>${options([...types.map((t) => [t.ext, `Vídeo ${t.name}`]), ["gif", "GIF (até 640 px)"]], s.type)}</select> <select class="m3d-field" data-k="size" ${off}>${options(this.SIZES.filter(([v]) => v !== "3840x2160"), s.size)}</select></div>
            <div class="m3d-relation">Imagem <select class="m3d-field" data-k="look" ${off}>${options([["scene", "Como na tela (rápido)"], ["draft", "Realista, rascunho"], ["good", "Realista, boa (lento)"], ["high", "Realista, alta (muito lento)"]], s.look)}</select>${s.look === "scene" ? ` Fundo <input type="color" data-k="back" value="${s.back}" ${off}>` : ""}</div>
            ${this.TOOL_PROGRESS}
            <div class="m3d-configs-actions">${s.busy ? button("stop", "Cancelar") : button("go", "● Gravar")}</div>
            <p>${s.look === "scene" ? "A gravação usa o ângulo, o estilo e o corte que estão na tela, sem a grade." : "Usa a luz, o fundo e o chão escolhidos em Render, sem o estilo nem o corte da tela."}${types.length && s.type !== "gif" && !types.find((t) => t.ext === s.type)?.exact ? " Neste navegador, o vídeo é gravado em tempo real e pode perder quadros." : ""}${this.model.views?.length > 1 ? "" : " Com duas vistas salvas ou mais, dá para gravar um passeio entre elas."}</p>`;
        },
        click(action) { if (action === "go") go(); else if (action === "stop") state.stop = true; },
        change(t) { const k = t.dataset.k; if (k === "source") { pickSource(t.value); return this.renderTool(); } state[k] = k === "seconds" ? Math.max(0.5, Math.min(60, read(t.value) || 4)) : k === "fps" ? Number(t.value) : t.value; this.renderTool(); },
        close() { state.stop = true; this.simWipe?.(); this.simWipe = null; },
      });
      import("../animacao/record.js").then(async ({ movieTypes }) => { types = await movieTypes(); state.type = types[0]?.ext || "gif"; this.renderTool(); });
    },
  });
  // Aparências usadas no modelo aparecem já na abertura
  ready().then(() => { if (studio.view && studio.model?.features.some((f) => studio.ownLook(f))) studio.syncScene(); });
})();
