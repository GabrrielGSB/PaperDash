// Montagem: grupos rígidos, vínculos entre movimentos, conjuntos de contato, interferência, lista de materiais,
// vista explodida, componentes vinculados a outro modelo e peças padrão. Completa o window.Model3DStudio.
(() => {
  const studio = window.Model3DStudio;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const esc = (s) => escapeHtml(String(s ?? ""));
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const text = (v, digits = 3) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: digits, useGrouping: false });
  const RAD = Math.PI / 180;
  const button = (action, label, extra = "") => `<button type="button" class="m3d-btn" data-p="${action}" ${extra}>${label}</button>`;

  /* ---------------- janelas da faixa Ferramentas ---------------- */
  // Uma por vez. `def`: { title, html(), click(action, elemento, evento), change(elemento), after(janela), close() }
  Object.assign(studio, {
    openTool(key, def) {
      const same = this.toolPanel?.key === key;
      this.closeTool();
      if (same) return null;
      const el = document.createElement("div");
      el.className = "m3d-configs m3d-toolpanel";
      el.dataset.tool = key;
      el.addEventListener("click", (e) => {
        const hit = e.target.closest("[data-p]");
        if (!hit) return;
        if (hit.dataset.p === "close") return this.closeTool();
        if (hit.tagName === "BUTTON") def.click?.call(this, hit.dataset.p, hit, e);
      });
      el.addEventListener("change", (e) => def.change?.call(this, e.target));
      el.addEventListener("input", (e) => def.input?.call(this, e.target));
      el.addEventListener("keydown", (e) => { if (e.key === "Escape") this.closeTool(); e.stopPropagation(); });
      this.root.querySelector(".m3d-stage").appendChild(el);
      this.toolPanel = { key, def, el, model: this.model.model_id };
      this.renderTool();
      return this.toolPanel;
    },
    // `quiet`: a janela fecha porque a tela mudou; não há o que devolver à cena
    closeTool(quiet) {
      const panel = this.toolPanel;
      if (!panel) return;
      this.toolPanel = null;
      panel.el.parentElement?.classList.remove("m3d-picking");
      panel.el.remove();
      panel.def.close?.call(this, !!quiet);
      this.markTools();
    },
    renderTool() {
      const panel = this.toolPanel;
      if (!panel) return;
      if (!panel.el.isConnected || panel.model !== this.model.model_id) return this.closeTool();
      // Quem está digitando não perde o campo
      const active = panel.el.contains(document.activeElement) ? document.activeElement : null, focus = active?.dataset.k;
      const scroll = panel.el.querySelector(".m3d-tool-body")?.scrollTop || 0;
      panel.el.innerHTML = `<header><b>${panel.def.title}</b><button type="button" class="m3d-btn" data-p="close" aria-label="Fechar">✕</button></header><div class="m3d-tool-body">${panel.def.html.call(this)}</div>`;
      panel.el.querySelector(".m3d-tool-body").scrollTop = scroll;
      if (focus) panel.el.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus();
      panel.def.after?.call(this, panel.el);
      // Escolhendo um lugar na peça: as etiquetas da cena deixam o clique passar
      panel.el.parentElement?.classList.toggle("m3d-picking", !!panel.def.picking?.());
      this.markTools();
    },
    // Chamado no fim de cada refresh
    toolRefreshed() {
      this.checkLinked?.();
      this.drawParentPill?.();
      this.renderParts?.();
      this.toolPanel?.def.refreshed?.call(this);
      this.renderTool();
    },
    markTools() { this.root?.querySelectorAll(".m3d-ribbon [data-tool]").forEach((b) => b.classList.toggle("active", b.dataset.tool === this.toolPanel?.key)); },
    // Peças de verdade à vista: sem esboços, planos, superfícies e furos soltos
    bodies(ids) { return this.model.features.filter((f) => (!ids || ids.includes(f.id)) && this.isShown(f) && !this.isFlat(f) && !f.hole && !this.isSurface?.(f) && !this.isFreeForm?.(f)); },
    nameOf(id) { return this.model.features.find((f) => f.id === id)?.name || "?"; },
    // Guarda uma mudança com o nome dela no histórico
    noted(label, kind, change) {
      this.stepNote = { label, kind };
      this.change(change);
      this.stepNote = null;
      this.refresh();
    },
  });

  /* ---------------- grupos rígidos, vínculos e contato ---------------- */
  const LABELS = { group: "Grupo rígido", link: "Vínculo", contact: "Contato" };
  const movementName = (self, end) => {
    const joint = (self.model.joints || []).find((j) => j.id === end.joint);
    return joint ? `${joint.name} · ${self.JOINT_KEYS[end.key].label.toLowerCase()}` : "?";
  };
  Object.assign(studio, {
    relations(type) { return (this.model.joints || []).filter((j) => (type ? j.type === type : LABELS[j.type])); },
    // Cada movimento de cada junta: "junta|chave"
    movements() { return this.realJoints().flatMap((j) => this.JOINT_TYPES[j.type].keys.map((key) => ({ value: `${j.id}|${key}`, joint: j, key, unit: this.JOINT_KEYS[key].unit, label: `${j.name} · ${this.JOINT_KEYS[key].label.toLowerCase()}` }))); },
    relationName(type) {
      let n = this.relations(type).length + 1;
      while (this.relations().some((r) => r.name === `${LABELS[type]} ${n}`)) n++;
      return `${LABELS[type]} ${n}`;
    },
    addRelation(record) {
      const relation = { id: this.uid("j"), name: this.relationName(record.type), ...record };
      this.change(() => { this.model.joints = [...(this.model.joints || []), relation]; });
      this.refresh();
      return relation;
    },

    makeRigid() {
      const parts = this.selectedList().filter((f) => !this.isFlat(f));
      if (parts.length < 2) return showToast("Escolha duas ou mais peças (Shift + clique) para prender em um grupo rígido.", "info");
      this.addRelation({ type: "group", parts: this.groupRecord(parts) });
    },
    makeContact() {
      const chosen = this.bodies(this.selection), parts = chosen.length > 1 ? chosen : this.bodies();
      if (parts.length < 2) return showToast("O contato precisa de duas peças ou mais.", "info");
      this.addRelation({ type: "contact", parts: parts.map((f) => f.id) });
    },
    // `a` do primeiro movimento corresponde a `b` do segundo; o zero é como as peças estão agora
    makeLink(from, to, a, b) {
      const [x, y] = [from, to].map((v) => { const [joint, key] = v.split("|"); return { joint, key }; });
      if (from === to) return showToast("Escolha dois movimentos diferentes.", "info");
      if (!a || !b) return showToast("As duas quantidades precisam ser diferentes de zero.", "info");
      const links = this.relations("link"), key = (end) => `${end.joint}|${end.key}`, root = new Map();
      const top = (k) => { while (root.has(k)) k = root.get(k); return k; };
      for (const l of links) root.set(top(key(l.to)), top(key(l.from)));
      if (top(from) === top(to)) return showToast("Esses dois movimentos já estão ligados.", "info");
      const value = (end) => this.model.joints.find((j) => j.id === end.joint)[end.key] || 0;
      const ratio = b / a;
      this.addRelation({ type: "link", from: x, to: y, a, b, ratio, offset: round(value(y) - value(x) * ratio) });
    },
    relationAction(id, action) {
      if (action === "open") { if (this.toolPanel?.key !== "relations") this.openRelations(); return; }
      if (action === "standard") {
        const { kind, size, length, threaded } = this.model.features.find((f) => f.id === id).params;
        this.standardDraft = { count: 1, length: 12, ...(length && { length }), kind, size, threaded: !!threaded };
        this.closeTool();
        return this.openStandard();
      }
      if (action === "pick") {
        const r = this.relations().find((i) => i.id === id);
        this.selection = r.parts ? r.parts.map((p) => p.id || p) : [r.from, r.to].map((end) => this.model.joints.find((j) => j.id === end.joint)?.child).filter(Boolean);
        return this.refresh();
      }
      if (["update", "original", "unlink"].includes(action)) return this.sourceAction(id, action);
      if (action === "remove") this.change(() => { this.model.joints = this.model.joints.filter((j) => j.id !== id); });
      this.refresh();
    },
    setRelation(id, field, input) {
      this.change(() => {
        const r = this.relations().find((i) => i.id === id);
        if (!r) return;
        if (field === "on") r.off = !input.checked;
        else if (field === "name") r.name = input.value.trim() || r.name;
        else if (["a", "b"].includes(field) && read(input.value)) {
          const value = (end) => this.model.joints.find((j) => j.id === end.joint)[end.key] || 0;
          r[field] = read(input.value);
          r.ratio = r.b / r.a;
          r.offset = round(value(r.to) - value(r.from) * r.ratio);
        }
      });
      this.refresh();
    },

    // Nas Propriedades da peça: de que grupos e contatos ela faz parte, e de onde veio
    relationsHTML(f) {
      const mine = this.relations().filter((r) => r.parts?.some((p) => (p.id || p) === f.id));
      const norm = f.type === "standard" ? `<h4>Peça padrão</h4><p>${StandardParts.KINDS[f.params.kind].label}, ${StandardParts.KINDS[f.params.kind].norm}, ${esc(f.params.size)}.</p><div class="m3d-actions"><button type="button" class="m3d-btn" data-relation="${f.id}" data-do="standard">Trocar medida</button></div>` : "";
      return `${norm}${this.sourceHTML(f)}${mine.length ? `<h4>Montagem</h4>${mine.map((r) => `<div class="m3d-row"><button type="button" class="m3d-row-name" data-relation="${r.id}" data-do="pick" title="Escolher as peças">${esc(r.name)}: ${r.parts.filter((p) => (p.id || p) !== f.id).map((p) => esc(this.nameOf(p.id || p))).join(", ")}</button></div>`).join("")}` : ""}`;
    },
    relationsList() {
      const list = this.relations();
      return list.length ? `<h4>Relações da montagem</h4>${list.map((r) => `<div class="m3d-row"><button type="button" class="m3d-row-name" data-relation="${r.id}" data-do="open">${esc(r.name)}${r.off ? " (desligado)" : ""}</button></div>`).join("")}` : "";
    },

    openRelations() {
      const draft = { from: "", to: "", a: "", b: "" };
      this.openTool("relations", {
        title: "Relações da montagem",
        html() {
          const moves = this.movements(), chosen = this.selectedList().filter((f) => !this.isFlat(f)).length;
          const from = moves.find((m) => m.value === draft.from) || moves[0], to = moves.find((m) => m.value === draft.to && m !== from) || moves.find((m) => m !== from);
          Object.assign(draft, { from: from?.value, to: to?.value });
          const guess = { from: from?.unit === "°" ? 360 : 10, to: to?.unit === "°" ? (from?.unit === "°" ? -360 : 360) : from?.unit === "°" ? 2 : 10 };
          const select = (key, on) => `<select class="m3d-field" data-k="${key}" aria-label="${key === "from" ? "Primeiro movimento" : "Segundo movimento"}">${moves.map((m) => `<option value="${m.value}"${m === on ? " selected" : ""}>${esc(m.label)}</option>`).join("")}</select>`;
          const row = (r, body) => `<div class="m3d-relation"><input class="m3d-field" data-relation="${r.id}" data-relation-field="name" value="${esc(r.name)}" aria-label="Nome">${body}${button("remove", "✕", `data-id="${r.id}" aria-label="Remover ${esc(r.name)}"`)}</div>`;
          const names = (parts) => `<button type="button" class="m3d-row-name" data-p="pick" title="Escolher as peças">${parts.map((p) => esc(this.nameOf(p.id || p))).join(", ")}</button>`;
          const groups = this.relations("group"), links = this.relations("link"), contacts = this.relations("contact");
          return `<h4>Grupos rígidos</h4>
            ${groups.map((r) => row(r, names(r.parts).replace("data-p=\"pick\"", `data-p="pick" data-id="${r.id}"`))).join("") || "<p>Peças que se movem como uma só, sem se unirem.</p>"}
            ${button("group", chosen > 1 ? `Prender as ${chosen} escolhidas` : "Escolha as peças na cena", chosen > 1 ? "" : "disabled")}
            <h4>Vínculos entre movimentos</h4>
            ${links.map((r) => { const [x, y] = [r.from, r.to].map((end) => this.JOINT_KEYS[end.key].unit); return row(r, `<span>${esc(movementName(this, r.from))}</span><input class="m3d-field m3d-short" data-relation="${r.id}" data-relation-field="a" value="${text(r.a)}" aria-label="Quantidade do primeiro">${x} <span>↔ ${esc(movementName(this, r.to))}</span><input class="m3d-field m3d-short" data-relation="${r.id}" data-relation-field="b" value="${text(r.b)}" aria-label="Quantidade do segundo">${y}`); }).join("")}
            ${moves.length < 2 ? "<p>Engrenagens, correias e fusos: crie antes as juntas que se movem.</p>" : `<div class="m3d-relation">Quando ${select("from", from)} anda <input class="m3d-field m3d-short" data-k="a" value="${draft.a || text(guess.from)}" aria-label="Quantidade do primeiro">${from.unit}</div>
            <div class="m3d-relation">${select("to", to)} anda <input class="m3d-field m3d-short" data-k="b" value="${draft.b || text(guess.to)}" aria-label="Quantidade do segundo">${to.unit}</div>
            <p>Engrenagens: ponha os dentes da outra em cada lado, com sinal de menos (20 e −40). Fuso: 360° e o passo.</p>${button("link", "Vincular")}`}
            <h4>Conjuntos de contato</h4>
            ${contacts.map((r) => row(r, `<label><input type="checkbox" data-relation="${r.id}" data-relation-field="on"${r.off ? "" : " checked"}> ligado</label>${names(r.parts).replace("data-p=\"pick\"", `data-p="pick" data-id="${r.id}"`)}`)).join("") || "<p>Peças que param ao encostar, no arraste, nas juntas e na animação.</p>"}
            ${button("contact", chosen > 1 ? `Contato entre as ${chosen} escolhidas` : "Contato entre todas")}`;
        },
        click(action, b) {
          if (action === "group") this.makeRigid();
          else if (action === "contact") this.makeContact();
          else if (action === "link") { const read1 = (k) => read(this.toolPanel.el.querySelector(`[data-k="${k}"]`).value); this.makeLink(draft.from, draft.to, read1("a"), read1("b")); }
          else this.relationAction(b.dataset.id, action);
        },
        change(t) {
          if (!t.dataset.k) return;
          draft[t.dataset.k] = t.value;
          if (["from", "to"].includes(t.dataset.k)) { draft.a = draft.b = ""; this.renderTool(); }
        },
      });
    },
  });

  /* ---------------- interferência ---------------- */
  Object.assign(studio, {
    async openInterference() {
      const state = { busy: true, list: [], failed: [], lit: -1, key: "" };
      const run = async () => {
        const chosen = this.bodies(this.selection), parts = clone(chosen.length > 1 ? chosen : this.bodies());
        Object.assign(state, { busy: true, list: [], failed: [], lit: -1, count: parts.length, key: JSON.stringify(this.model.features) });
        this.view.setCells(null);
        this.renderTool();
        try {
          const found = parts.length > 1 ? await this.call("interference", { features: parts, meshes: this.meshesFor(parts) }) : { list: [], failed: [] };
          if (this.toolPanel?.def !== def) return;
          Object.assign(state, found, { busy: false });
          show();
        } catch (e) {
          Object.assign(state, { busy: false, error: e.cancelled ? "O cálculo foi cancelado." : e.message });
        }
        this.renderTool();
      };
      const show = () => {
        this.view.setCells(state.list.length ? state.list.map((i) => ({ data: i.data, on: true, color: 0xef4444, at: { position: [0, 0, 0], rotation: [0, 0, 0] } })) : null, [0, 0, 0], state.lit);
        const pairs = state.lit < 0 ? state.list : [state.list[state.lit]], touched = new Set(pairs.flatMap((i) => [i.a, i.b]));
        for (const f of this.model.features) this.view.veil(f.id, touched.has(f.id));
      };
      const def = {
        title: "Interferência",
        html: () => {
          if (state.busy) return "<p>Comparando as peças…</p>";
          if (state.error) return `<p>${esc(state.error)}</p>${button("again", "Verificar de novo")}`;
          const old = state.key !== JSON.stringify(this.model.features);
          return `${old ? "<p>O modelo mudou desde esta verificação.</p>" : ""}
            ${state.count < 2 ? "<p>É preciso ter duas peças à vista.</p>" : state.list.length ? `<table><tr><th>Peças</th><th>Volume comum</th></tr>${state.list.map((i, n) => `<tr class="${n === state.lit ? "on" : ""}"><td><button type="button" class="m3d-row-name" data-p="pair" data-n="${n}">${esc(this.nameOf(i.a))} × ${esc(this.nameOf(i.b))}</button></td><td>${text(i.volume)} mm³</td></tr>`).join("")}</table>` : `<p>Nenhuma das ${state.count} peças ocupa o lugar de outra.</p>`}
            ${state.failed.length ? `<p>Não foi possível comparar: ${state.failed.map(([a, b]) => `${esc(this.nameOf(a))} × ${esc(this.nameOf(b))}`).join("; ")}.</p>` : ""}
            <div class="m3d-configs-actions">${button("again", "Verificar de novo")}</div><p>Com duas ou mais peças escolhidas, só elas são comparadas. Peças que apenas encostam não contam.</p>`;
        },
        click(action, b) {
          if (action === "again") return run();
          state.lit = state.lit === Number(b.dataset.n) ? -1 : Number(b.dataset.n);
          show();
          this.renderTool();
        },
        close() { this.view.setCells(null); this.model.features.forEach((f) => this.view.veil(f.id, false)); },
      };
      if (this.openTool("interference", def)) await run();
    },
  });

  /* ---------------- lista de materiais ---------------- */
  const shapeKey = (f, inner) => [f.type, f.params, !!f.mirror, inner ? [!!f.hole, f.position, f.rotation, f.visible !== false] : 0, (f.children || []).map((c) => shapeKey(c, true))];
  const plainName = (name) => name.replace(/\s*\(\d+\)$/, "");
  Object.assign(studio, {
    // Peças iguais viram uma linha. `open`: os componentes entram peça a peça
    bomRows(open = this.model.bom?.open) {
      const rows = new Map();
      const add = (f, top) => {
        if (open && f.type === "group" && f.params.op === "component") return f.children.filter((c) => c.visible !== false && !c.hole).forEach((c) => add(c, top));
        const material = this.materialKey(f), key = f.source && !open ? `source:${f.source.model}` : JSON.stringify([shapeKey(f), material]);
        if (!rows.has(key)) rows.set(key, { feature: f, ids: [], tops: [], qty: 0, name: f.desc || (f.type === "standard" ? StandardParts.name(f.params) : plainName(f.name)), code: f.code || (f.type === "standard" ? StandardParts.KINDS[f.params.kind].norm : ""), note: f.note || "", material: this.MATERIALS[material][0] });
        const row = rows.get(key);
        row.qty++;
        row.ids.push(f.id);
        if (!row.tops.includes(top)) row.tops.push(top);
      };
      this.bodies().forEach((f) => add(f, f.id));
      return [...rows.values()].map((row, i) => ({ ...row, n: i + 1 }));
    },
    openBOM() {
      const masses = new Map();
      this.openTool("bom", {
        title: "Lista de materiais",
        html() {
          const rows = this.bomRows();
          if (!rows.length) return "<p>Não há peças à vista.</p>";
          const cell = (r, field, value, label) => `<td><input class="m3d-field" data-k="${field}${r.n}" data-row="${r.n - 1}" data-field-name="${field}" value="${esc(value)}" aria-label="${label} do item ${r.n}"></td>`;
          return `<table class="m3d-bom"><tr><th>Nº</th><th>Peça</th><th>Código</th><th>Qtd.</th><th>Material</th><th>Massa</th><th>Observação</th></tr>
            ${rows.map((r) => `<tr><td><button type="button" class="m3d-btn" data-p="pick" data-row="${r.n - 1}" title="Escolher na cena">${r.n}</button></td>${cell(r, "desc", r.name, "Nome")}${cell(r, "code", r.code, "Código")}<td>${r.qty}</td><td>${esc(r.material)}</td><td data-mass="${r.n - 1}">…</td>${cell(r, "note", r.note, "Observação")}</tr>`).join("")}
            <tr><td></td><td><b>Total</b></td><td></td><td><b>${rows.reduce((s, r) => s + r.qty, 0)}</b></td><td></td><td data-mass="total">…</td><td></td></tr></table>
            <div class="m3d-configs-actions"><label><input type="checkbox" data-open${this.model.bom?.open ? " checked" : ""}> Abrir os componentes</label>${button("csv", "Baixar planilha (CSV)")}</div>`;
        },
        click(action, b) {
          const rows = this.bomRows();
          if (action === "pick") { this.selection = rows[b.dataset.row].tops; return this.refresh(); }
          if (action === "csv") {
            const quote = (v) => `"${String(v).replace(/"/g, '""')}"`;
            const lines = [["Nº", "Peça", "Código", "Quantidade", "Material", "Massa unitária (g)", "Massa total (g)", "Observação"], ...rows.map((r) => { const m = masses.get(r.n - 1); return [r.n, r.name, r.code, r.qty, r.material, m === undefined ? "" : text(m, 2), m === undefined ? "" : text(m * r.qty, 2), r.note]; })];
            this.download(new Blob([`\ufeff${lines.map((l) => l.map(quote).join(";")).join("\r\n")}`], { type: "text/csv" }), `${this.model.name} - lista de materiais.csv`);
          }
        },
        change(t) {
          if (t.dataset.open !== undefined) { this.model.bom = { ...this.model.bom, open: t.checked }; this.save(); return this.renderTool(); }
          const row = this.bomRows()[t.dataset.row], field = t.dataset.fieldName, value = t.value.trim();
          if (!row) return;
          const ids = new Set(row.ids);
          this.noted("Lista de materiais", "size", (list) => { const walk = (items) => items.forEach((f) => { if (ids.has(f.id)) { if (value) f[field] = value; else delete f[field]; } if (f.children) walk(f.children); }); walk(list); });
        },
        async after(el) {
          const rows = this.bomRows(), short = (g) => (g >= 1000 ? `${text(g / 1000, 3)} kg` : `${text(g, 2)} g`);
          let total = 0;
          await Promise.all(rows.map(async (r, i) => {
            const mass = await this.massOf({ ...r.feature, position: [0, 0, 0], rotation: [0, 0, 0] }).then((m) => (m.volume / 1000) * this.densityOf(r.feature), () => NaN);
            masses.set(i, mass);
            total += mass * r.qty;
            const place = el.querySelector(`[data-mass="${i}"]`);
            if (place) place.textContent = Number.isFinite(mass) ? short(mass) : "—";
          }));
          const place = el.querySelector('[data-mass="total"]');
          if (place) place.innerHTML = `<b>${Number.isFinite(total) ? short(total) : "—"}</b>`;
        },
      });
    },
    download(blob, name) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name.replace(/[\\/:*?"<>|]/g, "-");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },
  });

  /* ---------------- vista explodida ---------------- */
  const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], "-x": [-1, 0, 0], "-y": [0, -1, 0], "-z": [0, 0, -1] };
  Object.assign(studio, {
    // Quanto cada peça se afasta com a vista aberta por inteiro: id → [x, y, z]
    // As caixas são as das peças no lugar delas, e não as já afastadas
    explodeBoxes: null,
    explodeOffsets() {
      const parts = this.bodies(), boxes = new Map(parts.map((f) => [f.id, this.explodeBoxes?.get(f.id) || this.view.bounds(f.id)]).filter(([, b]) => b)), own = this.model.explode?.parts || {};
      if (!boxes.size) return new Map();
      const all = [...boxes.values()], low = [0, 1, 2].map((k) => Math.min(...all.map((b) => b.min[k]))), high = [0, 1, 2].map((k) => Math.max(...all.map((b) => b.max[k])));
      const size = Math.hypot(...high.map((v, k) => v - low[k]));
      const joints = this.realJoints(), offsets = new Map(), middle = (b) => b.min.map((v, k) => (v + b.max[k]) / 2);
      // Peças no mesmo eixo se afastam ao longo dele, na ordem em que estão
      const biggest = [...boxes].sort(([, a], [, b]) => Math.hypot(...b.max.map((v, k) => v - b.min[k])) - Math.hypot(...a.max.map((v, k) => v - a.min[k])))[0][0];
      // Cada peça sai pelo lado em que já está solta da maior; um pino enfiado nela, ao longo do próprio comprimento
      const away = new Map(), main = boxes.get(biggest), rows = new Map();
      for (const [id, box] of boxes) {
        const gaps = [0, 1, 2].flatMap((k) => [[k, 1, box.min[k] - main.max[k]], [k, -1, main.min[k] - box.max[k]]]).sort((a, b) => b[2] - a[2]);
        const long = [0, 1, 2].map((k) => box.max[k] - box.min[k]), longest = long.indexOf(Math.max(...long.map((v, k) => v + (k === 2 ? 1e-6 : 0))));
        const [axis, sign] = gaps[0][2] > -size * 0.01 ? gaps[0] : [longest < 0 ? 2 : longest, middle(box)[longest < 0 ? 2 : longest] >= middle(main)[longest < 0 ? 2 : longest] ? 1 : -1];
        const way = [0, 0, 0];
        way[axis] = sign;
        const row = { id, way, start: sign > 0 ? box.min[axis] : -box.max[axis], long: long[axis] }, key = way.join();
        rows.set(key, [...(rows.get(key) || []), row]);
        away.set(id, row);
      }
      // No mesmo lado, quem está mais longe vai mais longe; quem está na mesma altura anda junto
      for (const list of rows.values()) {
        list.sort((a, b) => a.start - b.start);
        let reach = 0, last = null;
        for (const row of list.filter((r) => r.id !== biggest)) {
          if (last === null || row.start - last > size * 0.01) { reach += size * 0.16 + row.long * 0.5; last = row.start; }
          row.reach = reach;
        }
      }
      const place = (f, path = new Set()) => {
        if (offsets.has(f.id)) return offsets.get(f.id);
        const box = boxes.get(f.id), joint = joints.find((j) => j.child === f.id && boxes.has(j.parent)), set = own[f.id] || {};
        path.add(f.id);
        let base = [0, 0, 0], way = [0, 0, 1], reach = 0;
        if (joint && !path.has(joint.parent)) {
          const parent = this.model.features.find((i) => i.id === joint.parent);
          base = place(parent, path);
          way = this.jointWay(joint, parent);
          reach = [0, 1, 2].reduce((s, k) => s + Math.abs(way[k]) * (box.max[k] - box.min[k]), 0) * 0.6 + size * 0.18;
        } else if (f.id !== biggest) {
          way = away.get(f.id).way;
          reach = away.get(f.id).reach;
        }
        if (AXES[set.axis]) { way = AXES[set.axis]; reach ||= size * 0.4; }
        if (Number.isFinite(set.distance)) reach = set.distance;
        const out = base.map((v, k) => v + way[k] * reach);
        offsets.set(f.id, out);
        out.own = { reach, way };
        return out;
      };
      parts.filter((f) => boxes.has(f.id)).forEach((f) => place(f));
      return offsets;
    },
    explodedFeatures(features, amount = 1) {
      const offsets = this.explodeOffsets();
      return features.map((f) => (offsets.has(f.id) ? { ...f, position: f.position.map((v, k) => round(v + offsets.get(f.id)[k] * amount)) } : f));
    },
    showExploded(amount) {
      this.exploded = amount;
      const parts = this.explodedFeatures(this.model.features, amount), offsets = this.explodeOffsets();
      for (const f of parts) if (offsets.has(f.id)) this.view.place({ ...f, visible: this.isShown(f) }, this.selection.includes(f.id));
      this.view.attach(null);
      this.view.setJointMarks([]);
      // Por onde cada peça passou
      this.view.setLines("explode", amount > 0.02 ? [...offsets].flatMap(([id, o]) => { const box = this.explodeBoxes?.get(id), from = box?.min.map((v, k) => (v + box.max[k]) / 2); return from && Math.hypot(...o) > 0.01 ? [from, from.map((v, k) => v + o[k] * amount)] : []; }) : null, 0xfb923c, true);
    },
    openExplode() {
      let timer = 0;
      const measure = () => { this.explodeBoxes = new Map(this.bodies().map((f) => [f.id, this.view.bounds(f.id)]).filter(([, b]) => b)); };
      if (!this.bodies().length) return showToast("Não há peças à vista.", "info");
      this.stopAnimation?.(true);
      measure();
      const run = (to) => {
        cancelAnimationFrame(timer);
        const from = this.exploded || 0, begin = performance.now();
        const step = (now) => {
          if (this.toolPanel?.key !== "explode") return;
          const t = Math.min(1, Math.max(0, (now - begin) / 1200)), k = t * t * (3 - 2 * t);
          this.showExploded(from + (to - from) * k);
          const slider = this.toolPanel.el.querySelector("[data-amount]");
          if (slider) slider.value = Math.round(this.exploded * 100);
          if (t < 1) timer = requestAnimationFrame(step);
        };
        timer = requestAnimationFrame(step);
      };
      this.openTool("explode", {
        title: "Vista explodida",
        html() {
          const list = this.explodeOffsets(), own = this.model.explode?.parts || {};
          return `<label class="m3d-relation">Abrir <input type="range" min="0" max="100" data-amount value="${Math.round((this.exploded ?? 1) * 100)}"></label>
            <div class="m3d-configs-actions">${button("play", "▶ Abrir")}${button("fold", "◀ Montar")}${button("auto", "Voltar ao automático", Object.keys(own).length ? "" : "disabled")}</div>
            <table><tr><th>Peça</th><th>Direção</th><th>Distância (mm)</th></tr>${[...list].map(([id, o]) => `<tr class="${this.selection.includes(id) ? "on" : ""}"><td>${esc(this.nameOf(id))}</td><td><select class="m3d-field" data-id="${id}" data-e="axis" aria-label="Direção">${[["", "Automática"], ["x", "+X"], ["-x", "−X"], ["y", "+Y"], ["-y", "−Y"], ["z", "+Z"], ["-z", "−Z"]].map(([v, l]) => `<option value="${v}"${(own[id]?.axis || "") === v ? " selected" : ""}>${l}</option>`).join("")}</select></td><td><input class="m3d-field m3d-short" data-id="${id}" data-e="distance" value="${text(o.own.reach, 1)}" aria-label="Distância"></td></tr>`).join("")}</table>
            <p>Só na tela: as peças não saem do lugar no modelo. O Desenho 2D pode usar esta vista.</p>`;
        },
        click(action) {
          if (action === "auto") { delete this.model.explode; this.save(); this.showExploded(this.exploded); return this.renderTool(); }
          run(action === "play" ? 1 : 0);
        },
        input(t) { if (t.dataset.amount !== undefined) { cancelAnimationFrame(timer); this.showExploded(t.value / 100); } },
        change(t) {
          if (!t.dataset.e) return;
          const parts = ((this.model.explode ||= {}).parts ||= {}), set = (parts[t.dataset.id] ||= {});
          if (t.dataset.e === "axis") { if (t.value) set.axis = t.value; else delete set.axis; }
          else if (Number.isFinite(read(t.value))) set.distance = read(t.value);
          else delete set.distance;
          if (!Object.keys(set).length) delete parts[t.dataset.id];
          this.save();
          this.showExploded(this.exploded);
          this.renderTool();
        },
        refreshed: measure, // a atualização da cena pôs as peças de volta no lugar
        // … e aqui elas se afastam outra vez
        after() { if (this.exploded !== undefined) this.showExploded(this.exploded); },
        close(quiet) {
          cancelAnimationFrame(timer);
          this.exploded = undefined;
          this.explodeBoxes = null;
          this.view.setLines("explode", null);
          if (!quiet) { this.syncScene(); this.updateJointMarks(); }
        },
      });
      this.exploded = 0;
      run(1);
    },
  });

  /* ---------------- componente vinculado a outro modelo ---------------- */
  const visibleParts = (self, source) => source.features.filter((f) => !self.isFlat(f) && f.visible !== false);
  const stampOf = (self, source) => {
    const strip = (f) => [f.type, f.params, f.position, f.rotation, !!f.mirror, !!f.hole, f.material, f.color, f.name, f.visible !== false, (f.children || []).map(strip)];
    const s = JSON.stringify(visibleParts(self, source).map(strip));
    let hash = 2166136261;
    for (let i = 0; i < s.length; i++) hash = Math.imul(hash ^ s.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(36);
  };
  const holders = (list, out = []) => { for (const f of list) { if (f.source) out.push(f); if (f.children) holders(f.children, out); } return out; };
  // Rotação "XYZ" do three.js
  const turn = ([x, y, z], v) => {
    const [a, b, c] = [x * RAD, y * RAD, z * RAD];
    let [p, q, r] = v;
    [p, q] = [p * Math.cos(c) - q * Math.sin(c), p * Math.sin(c) + q * Math.cos(c)];
    [p, r] = [p * Math.cos(b) + r * Math.sin(b), -p * Math.sin(b) + r * Math.cos(b)];
    [q, r] = [q * Math.cos(a) - r * Math.sin(a), q * Math.sin(a) + r * Math.cos(a)];
    return [p, q, r];
  };
  Object.assign(studio, {
    // De onde o componente veio: o modelo, a versão dele e qual peça de lá virou qual daqui
    sourceMark(source, group) {
      return { model: source.model_id, name: source.name, stamp: stampOf(this, source), center: [...group.position], map: Object.fromEntries(visibleParts(this, source).map((f, i) => [f.id, group.children[i].id])) };
    },
    // `model` tem dentro dele, direta ou indiretamente, uma peça vinda de `id`
    containsModel(model, id, seen = new Set()) {
      if (seen.has(model)) return false;
      seen.add(model);
      return holders(model.features).some((f) => {
        if (f.source.model === id) return true;
        const next = this.models.find((m) => m.model_id === f.source.model);
        return !!next && this.containsModel(next, id, seen);
      });
    },
    // Pôr `source` dentro de `host` não pode fechar um círculo, nem pôr a montagem dentro da própria subpeça
    canInsert(source, host = this.model) {
      return source !== host && host.partOf !== source.model_id && !this.containsModel(source, host.model_id);
    },
    // `stamps`: o carimbo guardado serve para a tela, que é redesenhada a toda hora; quem atualiza calcula de novo
    sourceState(f, host = this.model, stamps) {
      const source = this.models.find((m) => m.model_id === f.source.model);
      if (!source || source === host) return "gone";
      if (!visibleParts(this, source).length) return "empty";
      let kept = stamps?.get(source);
      if (!kept || kept.at !== source.updated_at || kept.features !== source.features) {
        kept = { at: source.updated_at, features: source.features, stamp: stampOf(this, source), loops: new Map() };
        stamps?.set(source, kept);
      }
      if (kept.stamp === f.source.stamp) return "same";
      let loop = kept.loops.get(host.model_id);
      if (loop === undefined) kept.loops.set(host.model_id, (loop = this.containsModel(source, host.model_id)));
      return loop ? "loop" : "changed";
    },
    updateLinked(ids, quiet) {
      let done = 0;
      this.noted("Atualizar componente", "component", (list) => {
        for (const f of holders(list)) {
          if (ids && !ids.includes(f.id)) continue;
          if (this.sourceState(f) !== "changed") continue;
          const source = this.models.find((m) => m.model_id === f.source.model), fresh = this.componentOf(source, "component"), mark = this.sourceMark(source, fresh);
          if (source.meshes) this.model.meshes = { ...source.meshes, ...this.model.meshes };
          // A mesma peça de lá continua com o mesmo id aqui
          visibleParts(this, source).forEach((p, i) => { const id = f.source.map[p.id]; if (id) { fresh.children[i].id = id; mark.map[p.id] = id; } });
          // O centro muda quando entram e saem peças: a origem do arquivo fica no mesmo lugar
          const scale = ["sx", "sy", "sz"].map((key, k) => (f.params[key] ?? 1) * (f.params.k ?? 1) * (k === 0 && f.mirror ? -1 : 1));
          const shift = turn(f.rotation, mark.center.map((v, k) => (v - f.source.center[k]) * scale[k]));
          Object.assign(f, { children: fresh.children, source: mark, position: f.position.map((v, k) => round(v + shift[k])) });
          done++;
        }
      });
      if (!quiet) showToast(done ? `${done === 1 ? "Componente atualizado" : `${done} componentes atualizados`} com o modelo de origem.` : "Os componentes já estão iguais ao modelo de origem.", "info");
      return done;
    },
    sourceAction(id, action) {
      const f = holders(this.model.features).find((i) => i.id === id);
      if (!f) return;
      if (action === "update") this.updateLinked([id]);
      else if (action === "original") this.openModel(f.source.model);
      else this.noted("Desvincular componente", "component", (list) => { delete holders(list).find((i) => i.id === id).source; });
    },
    sourceHTML(f) {
      return holders([f]).map((c) => {
        const state = this.sourceState(c), b = (action, label) => `<button type="button" class="m3d-btn" data-relation="${c.id}" data-do="${action}">${label}</button>`;
        const note = { loop: "O original contém este modelo: não dá para atualizar.", gone: "O modelo de origem não existe mais.", empty: "O modelo de origem está sem peças à vista.", same: "Igual ao original.", changed: "<b>O original mudou.</b>" }[state];
        return `<h4>Componente vinculado</h4><p>Vem de “${esc(this.models.find((m) => m.model_id === c.source.model)?.name || c.source.name)}”. ${note}</p>
          <div class="m3d-actions">${state === "changed" ? b("update", "Atualizar") : ""}${state === "gone" ? "" : b("original", "Abrir original")}${b("unlink", "Desvincular")}</div>`;
      }).join("");
    },
    // Ao abrir um modelo com componentes desatualizados: um aviso só
    checkLinked() {
      // Atualização que esperava um esboço ou ferramenta terminar: só ela é tentada de novo, sem repetir os avisos
      if (this.linkedChecked === this.model.model_id) return this.partsPending ? this.updateParts?.() : undefined;
      this.linkedChecked = this.model.model_id;
      this.partsPending = false;
      // Numa montagem as subpeças se atualizam sozinhas (montagens.js); o que veio de outro modelo continua só avisando
      const own = new Set(this.model.assembly ? this.partsOf(this.model.model_id).map((m) => m.model_id) : []);
      if (own.size) this.updateParts();
      const old = holders(this.model.features).filter((f) => !own.has(f.source.model) && this.sourceState(f) === "changed");
      if (old.length) showToast(`${old.length === 1 ? `“${old[0].name}” mudou` : `${old.length} componentes mudaram`} no modelo de origem. Atualize pelas Propriedades da peça.`, "info");
    },
  });

  /* ---------------- peças padrão ---------------- */
  Object.assign(studio, {
    standardFeature(params) {
      const names = new Set(this.model.features.map((f) => f.name)), base = StandardParts.name(params);
      let name = base;
      for (let n = 2; names.has(name); n++) name = `${base} (${n})`;
      return { id: this.uid("f"), type: "standard", name, params, position: [0, 0, round(StandardParts.below(params))], rotation: [0, 0, 0], visible: true, material: params.kind === "bearing" || params.kind === "linear" ? "aco" : "inox" };
    },
    openStandard() {
      const { KINDS, row, lengths, shortest } = StandardParts;
      const draft = (this.standardDraft ||= { kind: "capscrew", size: "M3", length: 12, threaded: false, count: 1 });
      const fix = () => {
        const def = KINDS[draft.kind];
        if (!row(draft)) draft.size = (def.sizes.find((s) => s.d >= 3) || def.sizes[0]).size;
        if (def.length && !(draft.length >= shortest(draft.kind, draft.size))) draft.length = lengths(draft.kind, draft.size)[0];
      };
      const params = () => ({ kind: draft.kind, size: draft.size, ...(KINDS[draft.kind].length && { length: draft.length }), ...(KINDS[draft.kind].thread && draft.threaded && { threaded: true }) });
      const LABEL = { dk: "cabeça", k: "altura da cabeça", s: "chave", t: "encaixe", b: "rosca", m: "altura", d1: "furo", d2: "externo", h: "espessura", c: "chanfro", D: "externo", B: "largura", L: "comprimento" };
      let seen = 0;
      this.openTool("standard", {
        title: "Peças padrão",
        html() {
          fix();
          const def = KINDS[draft.kind], s = row(draft), groups = [...new Set(Object.values(KINDS).map((k) => k.group))];
          return `<div class="m3d-standard"><div class="m3d-standard-view" aria-hidden="true">Gerando prévia…</div><div>
            <label>Tipo <select class="m3d-field" data-k="kind">${groups.map((g) => `<optgroup label="${g}">${Object.entries(KINDS).filter(([, k]) => k.group === g).map(([id, k]) => `<option value="${id}"${id === draft.kind ? " selected" : ""}>${k.label}</option>`).join("")}</optgroup>`).join("")}</select></label>
            <label>Medida <select class="m3d-field" data-k="size">${def.sizes.map((i) => `<option${i.size === draft.size ? " selected" : ""}>${i.size}</option>`).join("")}</select></label>
            ${def.length ? `<label>Comprimento <input class="m3d-field m3d-short" data-k="length" list="m3d-lengths" value="${text(draft.length)}"> mm</label><datalist id="m3d-lengths">${lengths(draft.kind, draft.size).map((l) => `<option value="${l}">`).join("")}</datalist>` : ""}
            ${def.thread ? `<label title="Sem marcar, o corpo sai liso no diâmetro da rosca: mais leve e basta para montar"><input type="checkbox" data-k="threaded"${draft.threaded ? " checked" : ""}> Rosca modelada</label>` : ""}
            <label>Quantidade <input class="m3d-field m3d-short" data-k="count" value="${draft.count}"></label></div></div>
            <p>${def.norm} · Ø ${text(s.d)} · ${Object.entries(s).filter(([k]) => LABEL[k]).map(([k, v]) => `${LABEL[k]} ${text(v)}`).join(" · ")} mm</p>
            <div class="m3d-configs-actions">${button("add", "Inserir")}${this.selected()?.type === "standard" ? button("swap", "Trocar a escolhida") : ""}</div>`;
        },
        change(t) {
          const k = t.dataset.k;
          if (k === "threaded") draft.threaded = t.checked;
          else if (k === "count") draft.count = Math.min(50, Math.max(1, Math.round(read(t.value)) || 1));
          else if (k === "length") { if (read(t.value) > 0 && read(t.value) <= 1000) draft.length = read(t.value); }
          else draft[k] = t.value;
          this.renderTool();
        },
        click(action) {
          if (action === "swap") {
            const id = this.selectedId, next = this.standardFeature(params());
            return this.noted("Trocar peça padrão", "size", (list) => { const f = list.find((i) => i.id === id); Object.assign(f, { params: next.params, name: next.name }); });
          }
          const first = this.standardFeature(params()), right = Math.max(-Infinity, ...this.model.features.map((f) => this.view.bounds(f.id)?.max[0] ?? -Infinity));
          const s = row(draft), wide = Math.max(s.dk || 0, s.s ? s.s * 1.16 : 0, s.d2 || 0, s.D || 0, s.d), copies = [];
          for (let i = 0; i < draft.count; i++) copies.push({ ...clone(first), id: this.uid("f"), name: i ? `${first.name} (${i + 1})` : first.name, position: [round((Number.isFinite(right) ? right + wide : 0) + (i % 10) * wide * 1.5), round(Math.floor(i / 10) * wide * 1.5), first.position[2]] });
          this.selection = copies.map((f) => f.id);
          this.change((list) => list.push(...copies));
          this.refresh();
        },
        async after(el) {
          const turnNow = ++seen, view = el.querySelector(".m3d-standard-view"), feature = { ...this.standardFeature({ ...params(), threaded: undefined }), position: [0, 0, 0] };
          try {
            const data = await this.call("mesh", { feature, meshes: {} });
            if (turnNow === seen && view.isConnected) view.innerHTML = `<img alt="" draggable="false" src="${this.drawSolid(data, [0, 0, 0], false, 200)}">`;
          } catch { if (view.isConnected) view.textContent = "Sem prévia"; }
        },
      });
    },
  });
})();
